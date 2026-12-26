"""
Verify PostgreSQL migration parity between SOURCE_DATABASE_URL (NeonDB)
and TARGET_DATABASE_URL (Supabase).

Compares:
1. Target identity (ensures source and target are distinct)
2. User tables in public schema (via pg_tables / to_regclass, never information_schema.tables)
3. Exact row counts per table (via SELECT count(*), never pg_class.reltuples)
4. Sequences (presence and last_value >= source)
5. Foreign keys (pg_constraint contype = 'f')
6. Indexes (pg_indexes in public schema)

Never prints raw connection strings, passwords, or secrets.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import urlparse


def redact_url(url: str) -> str:
    """Return a connection string with any password masked as '***'."""
    if not url:
        return "<unset>"
    try:
        parsed = urlparse(url)
        if not parsed.scheme or not parsed.netloc:
            return re.sub(r"://([^:@/]+):([^@/]+)@", r"://\1:***@", url)
        username = parsed.username or ""
        hostname = parsed.hostname or ""
        port = f":{parsed.port}" if parsed.port else ""
        if username:
            auth = f"{username}:***@" if parsed.password is not None else f"{username}@"
        else:
            auth = ""
        path = parsed.path or ""
        return f"{parsed.scheme}://{auth}{hostname}{port}{path}"
    except Exception:
        return "<redacted-url>"


def _quote_ident(ident: str) -> str:
    """Safely quote a PostgreSQL identifier."""
    return '"' + ident.replace('"', '""') + '"'


def _connect(db_url: str):
    """Connect to PostgreSQL using psycopg (v3) or psycopg2."""
    normalized = db_url.strip()
    if normalized.startswith("postgres://"):
        normalized = "postgresql://" + normalized[len("postgres://") :]

    try:
        import psycopg  # type: ignore

        return psycopg.connect(normalized)
    except ImportError:
        pass

    try:
        import psycopg2  # type: ignore

        return psycopg2.connect(normalized)
    except ImportError as exc:
        raise RuntimeError(
            "Neither psycopg nor psycopg2 is installed."
        ) from exc


@dataclass
class DatabaseSnapshot:
    identity: Tuple[str, str, bool]
    tables: List[str]
    row_counts: Dict[str, Optional[int]]
    sequences: Dict[str, Optional[int]]
    foreign_keys: Dict[Tuple[str, str], str]
    indexes: Dict[Tuple[str, str], str]


@dataclass
class VerificationReport:
    passed: bool
    source_redacted: str
    target_redacted: str
    missing_tables: List[str] = field(default_factory=list)
    extra_tables: List[str] = field(default_factory=list)
    row_count_mismatches: Dict[str, Tuple[Optional[int], Optional[int]]] = field(
        default_factory=dict
    )
    sequence_mismatches: Dict[str, Tuple[Optional[int], Optional[int]]] = field(
        default_factory=dict
    )
    fk_mismatches: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    index_mismatches: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    errors: List[str] = field(default_factory=list)


def collect_snapshot(conn: Any, schema: str = "public") -> DatabaseSnapshot:
    """Collect schema and exact row-count metadata from a live PostgreSQL connection."""
    with conn.cursor() as cur:
        cur.execute(
            "SELECT current_database(), current_setting('port'), pg_is_in_recovery();"
        )
        id_row = cur.fetchone()
        identity = (str(id_row[0]), str(id_row[1]), bool(id_row[2]))

        # Enumerate tables from pg_tables (not information_schema.tables)
        cur.execute(
            """
            SELECT tablename
            FROM pg_tables
            WHERE schemaname = %s
            ORDER BY tablename;
            """,
            (schema,),
        )
        tables = [row[0] for row in cur.fetchall()]

        # Exact row counts via SELECT count(*) (never pg_class.reltuples)
        row_counts: Dict[str, Optional[int]] = {}
        for tbl in tables:
            cur.execute("SELECT to_regclass(%s);", (f"{schema}.{tbl}",))
            reg = cur.fetchone()[0]
            if reg is None:
                row_counts[tbl] = None
                continue
            cur.execute(
                f"SELECT count(*) FROM {_quote_ident(schema)}.{_quote_ident(tbl)};"
            )
            row_counts[tbl] = int(cur.fetchone()[0])

        # Sequences
        cur.execute(
            """
            SELECT sequencename, last_value
            FROM pg_sequences
            WHERE schemaname = %s
            ORDER BY sequencename;
            """,
            (schema,),
        )
        sequences = {
            row[0]: (int(row[1]) if row[1] is not None else None)
            for row in cur.fetchall()
        }

        # Foreign keys
        cur.execute(
            """
            SELECT cls.relname AS table_name,
                   con.conname AS constraint_name,
                   pg_get_constraintdef(con.oid) AS definition
            FROM pg_constraint con
            JOIN pg_class cls ON cls.oid = con.conrelid
            JOIN pg_namespace nsp ON nsp.oid = cls.relnamespace
            WHERE nsp.nspname = %s
              AND con.contype = 'f'
            ORDER BY cls.relname, con.conname;
            """,
            (schema,),
        )
        foreign_keys = {(row[0], row[1]): row[2] for row in cur.fetchall()}

        # Indexes
        cur.execute(
            """
            SELECT tablename, indexname, indexdef
            FROM pg_indexes
            WHERE schemaname = %s
            ORDER BY tablename, indexname;
            """,
            (schema,),
        )
        indexes = {(row[0], row[1]): row[2] for row in cur.fetchall()}

    return DatabaseSnapshot(
        identity=identity,
        tables=tables,
        row_counts=row_counts,
        sequences=sequences,
        foreign_keys=foreign_keys,
        indexes=indexes,
    )


def compare_snapshots(
    source: DatabaseSnapshot,
    target: DatabaseSnapshot,
    source_redacted: str = "<source>",
    target_redacted: str = "<target>",
) -> VerificationReport:
    """Compare source and target DatabaseSnapshot objects and return a VerificationReport."""
    src_tables = set(source.tables)
    tgt_tables = set(target.tables)

    missing_tables = sorted(src_tables - tgt_tables)
    extra_tables = sorted(tgt_tables - src_tables)

    row_count_mismatches: Dict[str, Tuple[Optional[int], Optional[int]]] = {}
    for tbl in sorted(src_tables & tgt_tables):
        s_cnt = source.row_counts.get(tbl)
        t_cnt = target.row_counts.get(tbl)
        if s_cnt != t_cnt:
            row_count_mismatches[tbl] = (s_cnt, t_cnt)

    sequence_mismatches: Dict[str, Tuple[Optional[int], Optional[int]]] = {}
    for seq, s_val in source.sequences.items():
        if seq not in target.sequences:
            sequence_mismatches[seq] = (s_val, None)
        else:
            t_val = target.sequences[seq]
            if s_val is not None and (t_val is None or t_val < s_val):
                sequence_mismatches[seq] = (s_val, t_val)

    src_fk_keys = set(source.foreign_keys.keys())
    tgt_fk_keys = set(target.foreign_keys.keys())
    fk_mismatches: Dict[str, Dict[str, Any]] = {}
    missing_fks = sorted(src_fk_keys - tgt_fk_keys)
    extra_fks = sorted(tgt_fk_keys - src_fk_keys)
    diff_fks = [
        k
        for k in sorted(src_fk_keys & tgt_fk_keys)
        if source.foreign_keys[k] != target.foreign_keys[k]
    ]
    if missing_fks or extra_fks or diff_fks:
        fk_mismatches = {
            "missing": [f"{t}.{c}" for t, c in missing_fks],
            "extra": [f"{t}.{c}" for t, c in extra_fks],
            "different": [f"{t}.{c}" for t, c in diff_fks],
        }

    src_idx_keys = set(source.indexes.keys())
    tgt_idx_keys = set(target.indexes.keys())
    index_mismatches: Dict[str, Dict[str, Any]] = {}
    missing_idx = sorted(src_idx_keys - tgt_idx_keys)
    extra_idx = sorted(tgt_idx_keys - src_idx_keys)
    diff_idx = [
        k
        for k in sorted(src_idx_keys & tgt_idx_keys)
        if source.indexes[k] != target.indexes[k]
    ]
    if missing_idx or extra_idx or diff_idx:
        index_mismatches = {
            "missing": [f"{t}.{i}" for t, i in missing_idx],
            "extra": [f"{t}.{i}" for t, i in extra_idx],
            "different": [f"{t}.{i}" for t, i in diff_idx],
        }

    passed = (
        not missing_tables
        and not row_count_mismatches
        and not sequence_mismatches
        and not fk_mismatches
        and not index_mismatches
    )

    return VerificationReport(
        passed=passed,
        source_redacted=source_redacted,
        target_redacted=target_redacted,
        missing_tables=missing_tables,
        extra_tables=extra_tables,
        row_count_mismatches=row_count_mismatches,
        sequence_mismatches=sequence_mismatches,
        fk_mismatches=fk_mismatches,
        index_mismatches=index_mismatches,
    )


def verify_migration(
    source_url: Optional[str] = None,
    target_url: Optional[str] = None,
    connect_fn: Callable[[str], Any] = _connect,
    schema: str = "public",
) -> VerificationReport:
    """Run full source vs target verification without leaking secrets."""
    src = source_url if source_url is not None else os.getenv("SOURCE_DATABASE_URL", "")
    tgt = target_url if target_url is not None else os.getenv("TARGET_DATABASE_URL", "")

    if not src or not tgt:
        return VerificationReport(
            passed=False,
            source_redacted=redact_url(src),
            target_redacted=redact_url(tgt),
            errors=["SOURCE_DATABASE_URL and TARGET_DATABASE_URL must both be set."],
        )

    if src.strip() == tgt.strip():
        return VerificationReport(
            passed=False,
            source_redacted=redact_url(src),
            target_redacted=redact_url(tgt),
            errors=["SOURCE_DATABASE_URL and TARGET_DATABASE_URL must point to distinct databases."],
        )

    src_redacted = redact_url(src)
    tgt_redacted = redact_url(tgt)

    src_conn = None
    tgt_conn = None
    try:
        src_conn = connect_fn(src)
        tgt_conn = connect_fn(tgt)
        src_snap = collect_snapshot(src_conn, schema=schema)
        tgt_snap = collect_snapshot(tgt_conn, schema=schema)
        return compare_snapshots(
            src_snap,
            tgt_snap,
            source_redacted=src_redacted,
            target_redacted=tgt_redacted,
        )
    except Exception as exc:
        # Never echo raw connection URLs in exception messages
        msg = str(exc)
        if src:
            msg = msg.replace(src, src_redacted)
        if tgt:
            msg = msg.replace(tgt, tgt_redacted)
        return VerificationReport(
            passed=False,
            source_redacted=src_redacted,
            target_redacted=tgt_redacted,
            errors=[f"Verification failed: {msg}"],
        )
    finally:
        for conn in (src_conn, tgt_conn):
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify PostgreSQL migration parity (SOURCE_DATABASE_URL vs TARGET_DATABASE_URL)."
    )
    parser.add_argument("--schema", default="public", help="Schema to verify (default: public)")
    parser.add_argument("--json", action="store_true", help="Output report as JSON")
    args = parser.parse_args(argv)

    report = verify_migration(schema=args.schema)

    if args.json:
        print(
            json.dumps(
                {
                    "passed": report.passed,
                    "source": report.source_redacted,
                    "target": report.target_redacted,
                    "missing_tables": report.missing_tables,
                    "extra_tables": report.extra_tables,
                    "row_count_mismatches": report.row_count_mismatches,
                    "sequence_mismatches": report.sequence_mismatches,
                    "fk_mismatches": report.fk_mismatches,
                    "index_mismatches": report.index_mismatches,
                    "errors": report.errors,
                },
                indent=2,
            )
        )
    else:
        print(f"Source: {report.source_redacted}")
        print(f"Target: {report.target_redacted}")
        if report.errors:
            for err in report.errors:
                print(f"[ERROR] {err}")
        if report.missing_tables:
            print(f"[FAIL] Missing tables in target: {report.missing_tables}")
        if report.extra_tables:
            print(f"[INFO] Extra tables in target: {report.extra_tables}")
        if report.row_count_mismatches:
            print(f"[FAIL] Row count mismatches: {report.row_count_mismatches}")
        if report.sequence_mismatches:
            print(f"[FAIL] Sequence mismatches: {report.sequence_mismatches}")
        if report.fk_mismatches:
            print(f"[FAIL] Foreign key mismatches: {report.fk_mismatches}")
        if report.index_mismatches:
            print(f"[FAIL] Index mismatches: {report.index_mismatches}")
        print(f"Result: {'PASS' if report.passed else 'FAIL'}")

    return 0 if report.passed else 1


if __name__ == "__main__":
    sys.exit(main())
