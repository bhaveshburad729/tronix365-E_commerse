"""
Tests for Supabase migration preparation kit:
1. backend/scripts/backup_neondb.ps1 safety & invariant checks
2. backend/scripts/verify_migration.py secret redaction, query safety, and comparison logic
3. .gitignore exclusions (.env, backups/, backups/*.dump, *.sql.gz)
4. SQLAlchemy models registration and FastAPI /health endpoint
"""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
SCRIPTS_DIR = BACKEND_DIR / "scripts"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import verify_migration  # noqa: E402
from database import Base  # noqa: E402
import models  # noqa: E402, F401
from main import app  # noqa: E402


def test_backup_script_safety_and_invariants():
    ps1_path = SCRIPTS_DIR / "backup_neondb.ps1"
    assert ps1_path.exists(), "backend/scripts/backup_neondb.ps1 must exist"
    content = ps1_path.read_text(encoding="utf-8")

    # Explicit connection parsing & flags (never ambient PGHOST/PGPORT)
    assert "pg_dump" in content
    assert "-h $conn.Host" in content
    assert "-p $conn.Port" in content
    assert "-U $conn.User" in content
    assert "-d $conn.DbName" in content

    # SHA-256 generation and re-read verification
    assert "Get-FileHash" in content
    assert "sha256sum" in content
    assert "-c" in content

    # Archive TOC verification and isolated exit codes
    assert "pg_restore --list" in content
    assert "$LASTEXITCODE" in content

    # Saves to backups/ and cleans up PGPASSWORD in finally block
    assert '"backups"' in content or "'backups'" in content
    assert "finally" in content
    assert "Remove-Item Env:PGPASSWORD" in content

    # Must not contain hardcoded Neon/Supabase credentials
    assert "neondb_owner:" not in content
    assert "supabase.co" not in content


def test_verify_migration_redacts_secrets_and_fails_on_missing_env(monkeypatch, capsys):
    secret_src = "postgresql://neondb_owner:SuperSecretPass99@ep-cool-123.aws.neon.tech:5432/neondb?sslmode=require"
    redacted = verify_migration.redact_url(secret_src)
    assert "SuperSecretPass99" not in redacted
    assert "ep-cool-123.aws.neon.tech" in redacted
    assert "***" in redacted

    monkeypatch.delenv("SOURCE_DATABASE_URL", raising=False)
    monkeypatch.delenv("TARGET_DATABASE_URL", raising=False)
    rc = verify_migration.main([])
    captured = capsys.readouterr()
    assert rc == 1
    assert "SOURCE_DATABASE_URL" in captured.out
    assert "SuperSecretPass99" not in captured.out


def test_verify_migration_rejects_identical_urls():
    url = "postgresql://user:Secret123@host.example.com:5432/mydb"
    report = verify_migration.verify_migration(source_url=url, target_url=url)
    assert report.passed is False
    assert "Secret123" not in report.source_redacted
    assert "Secret123" not in report.target_redacted
    assert any("distinct" in err.lower() for err in report.errors)


def test_verify_migration_uses_exact_counts_and_pg_tables():
    import inspect

    src = inspect.getsource(verify_migration.collect_snapshot)
    code_lines = [
        line for line in src.splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    code_only = "\n".join(code_lines)
    assert "pg_tables" in code_only
    assert "to_regclass" in code_only
    assert "SELECT count(*)" in code_only
    assert "pg_sequences" in code_only
    assert "pg_constraint" in code_only
    assert "pg_indexes" in code_only
    # Ensure SQL queries do not rely on stale planner estimates or privilege-filtered table lists
    assert "reltuples" not in code_only
    assert "information_schema.tables" not in code_only


def test_compare_snapshots_detects_parity_and_mismatches():
    base_snap = verify_migration.DatabaseSnapshot(
        identity=("neondb", "5432", False),
        tables=["products", "users"],
        row_counts={"products": 250, "users": 40},
        sequences={"products_id_seq": 250, "users_id_seq": 40},
        foreign_keys={("orders", "orders_user_id_fkey"): "FOREIGN KEY (user_id) REFERENCES users(id)"},
        indexes={("products", "products_pkey"): "CREATE UNIQUE INDEX products_pkey ON public.products USING btree (id)"},
    )

    matching_target = verify_migration.DatabaseSnapshot(
        identity=("postgres", "5432", False),
        tables=["products", "users"],
        row_counts={"products": 250, "users": 40},
        sequences={"products_id_seq": 250, "users_id_seq": 40},
        foreign_keys={("orders", "orders_user_id_fkey"): "FOREIGN KEY (user_id) REFERENCES users(id)"},
        indexes={("products", "products_pkey"): "CREATE UNIQUE INDEX products_pkey ON public.products USING btree (id)"},
    )
    ok_report = verify_migration.compare_snapshots(base_snap, matching_target)
    assert ok_report.passed is True

    broken_target = verify_migration.DatabaseSnapshot(
        identity=("postgres", "5432", False),
        tables=["products"],  # missing users
        row_counts={"products": 249},  # row count mismatch
        sequences={"products_id_seq": 100},  # lagging sequence & missing users_id_seq
        foreign_keys={},  # missing FK
        indexes={},  # missing index
    )
    fail_report = verify_migration.compare_snapshots(base_snap, broken_target)
    assert fail_report.passed is False
    assert fail_report.missing_tables == ["users"]
    assert fail_report.row_count_mismatches == {"products": (250, 249)}
    assert "products_id_seq" in fail_report.sequence_mismatches
    assert "users_id_seq" in fail_report.sequence_mismatches
    assert fail_report.fk_mismatches["missing"] == ["orders.orders_user_id_fkey"]
    assert fail_report.index_mismatches["missing"] == ["products.products_pkey"]


def test_gitignore_excludes_env_and_backups():
    gitignore_path = REPO_ROOT / ".gitignore"
    assert gitignore_path.exists()
    lines = [
        line.strip()
        for line in gitignore_path.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]
    assert ".env" in lines
    assert "backups/" in lines
    assert "*.dump" in lines
    assert "*.sql.gz" in lines


def test_sqlalchemy_models_and_health_endpoint():
    expected_tables = {
        "products",
        "users",
        "orders",
        "order_items",
        "categories",
        "cart_items",
        "addresses",
        "blog_posts",
    }
    registered_tables = set(Base.metadata.tables.keys())
    missing = expected_tables - registered_tables
    assert not missing, f"Missing expected SQLAlchemy tables: {missing}"

    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}
