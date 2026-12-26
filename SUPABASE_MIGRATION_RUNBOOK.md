# Supabase Migration Runbook (NeonDB -> Supabase PostgreSQL)

## 1. Recovery Objectives (RPO / RTO) & Write-Freeze Arithmetic

| Metric | Target | Notes |
|---|---|---|
| **RPO (Recovery Point Objective)** | **0 data loss during planned cutover** (with write freeze) | `pg_dump` captures a consistent snapshot as of `T0` (dump start). Any writes after `T0` are not in the dump unless the app is in read-only / maintenance mode. |
| **RTO (Recovery Time Objective)** | **< 15 minutes** | Cutover is reversible in seconds by reverting `DATABASE_URL` on Render back to NeonDB. |

### Write-Freeze Window
```
T0          pg_dump starts on NeonDB   <- snapshot frozen here
T0 + A      pg_dump completes + SHA-256 & pg_restore --list verified
T0 + A + B  pg_restore completes on Supabase + ANALYZE + verify_migration.py PASS
T0 + A + B + C  Render DATABASE_URL updated to Supabase Session Pooler + /health verified
```
Freeze application writes (or enable maintenance mode) before `T0` so no orders, payments, or user registrations occur between `T0` and cutover completion.

---

## 2. Pre-Flight Checks

1. Ensure PostgreSQL client tools (`pg_dump`, `pg_restore`, `psql`) are installed and on `PATH`.
2. Confirm `.gitignore` excludes `.env`, `backups/`, `*.dump`, and `*.sql.gz` (never commit dumps or credentials).
3. Export connection strings in your local shell only (never commit to `.env` or git):
   ```powershell
   $env:SOURCE_DATABASE_URL = "postgresql://<neon_user>:<neon_pass>@<neon_host>:5432/<neon_db>?sslmode=require"
   $env:TARGET_DATABASE_URL = "postgresql://postgres.<project_ref>:<sb_pass>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
   ```

---

## 3. Backup & Restore Drill Steps

### Step 1: Take & Verify NeonDB Backup
Run the PowerShell backup script (uses explicit `-h`, `-p`, `-U`, `-d` flags, writes to untracked `backups/`, verifies SHA-256 via `sha256sum`/`Get-FileHash`, and checks TOC via `pg_restore --list`):
```powershell
pwsh -File backend/scripts/backup_neondb.ps1 -Label "pre-migration"
```
Verify:
- Output shows redacted target (`host`, `port`, `db`, `user`) matching NeonDB.
- `<dump>.sha256` verification passes.
- `pg_restore --list` succeeds with expected `TABLE DATA` count.

### Step 2: Restore into Supabase
Restore using `pg_restore` with `--no-owner --no-privileges` (because NeonDB's `neondb_owner` role does not exist in Supabase):
```powershell
$env:PGPASSWORD = "<supabase_db_password>"
$env:PGSSLMODE = "require"
pg_restore -h <supabase_direct_or_session_host> -p 5432 -U <supabase_user> -d postgres --no-owner --no-privileges --clean --if-exists backups/neondb_<timestamp>_pre-migration.dump
$restoreExit = $LASTEXITCODE
Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
if ($restoreExit -ne 0) { throw "pg_restore failed with exit code $restoreExit" }
```

### Step 3: Rebuild Planner Statistics (`ANALYZE`)
Logical `pg_dump` / `pg_restore` does not restore planner statistics. Run `ANALYZE` before serving traffic so PostgreSQL chooses index scans instead of sequential scans:
```powershell
psql -h <supabase_host> -p 5432 -U <supabase_user> -d postgres -c "ANALYZE;"
```

### Step 4: Verify Migration Parity
Run `verify_migration.py` to compare exact `count(*)` row counts, `pg_tables`, `pg_sequences`, foreign keys (`pg_constraint`), and indexes (`pg_indexes`) between NeonDB and Supabase:
```powershell
python backend/scripts/verify_migration.py
```
Confirm `Result: PASS` (exit code `0`) before switching traffic.

### Step 5: Application Smoke Test
Run `/health` and read/write smoke checks against a staging instance pointing to Supabase before updating production Render.

---

## 4. Render Session Pooler Setup

In `backend/database.py`, SQLAlchemy uses a persistent `QueuePool` (`pool_size=10`, `max_overflow=20`, `pool_pre_ping=True`, `pool_recycle=300`).

- **Use Supabase Session Pooler (port `5432`)**, NOT Transaction Pooler (port `6543`):
  - **IPv4 compatibility**: Render services require IPv4-reachable endpoints; Supabase's Session Pooler (`aws-0-<region>.pooler.supabase.com:5432`) is IPv4-compatible, whereas direct DB connections (`db.<ref>.supabase.co`) are IPv6-only unless the IPv4 add-on is enabled.
  - **Prepared statement & session safety**: SQLAlchemy `QueuePool` and `psycopg`/`psycopg2` use session-level features and prepared statements that are fully supported on Session Pooler (`5432`) and fail or require disabling on Transaction Pooler (`6543`).
- **Connection string format for Render `DATABASE_URL`**:
  ```
  postgresql://postgres.<project_ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
  ```
- **SSL**: Always include `?sslmode=require`.

---

## 5. NeonDB Rollback Steps

Keep NeonDB intact and unmutated during the cutover validation window (do not delete or truncate NeonDB).

If any error, latency spike, or data issue is observed after cutover:
1. **Revert `DATABASE_URL` in Render Dashboard** -> Environment -> restore the previous NeonDB connection string (`postgresql://...neon.tech/...?sslmode=require`).
2. **Trigger a manual deploy / restart** of the Render Web Service so all SQLAlchemy pool connections reconnect to NeonDB.
3. **Verify `/health`**:
   ```powershell
   curl https://tronix365-e-commerse-lk8l.onrender.com/health
   ```
   Confirm HTTP `200 OK` with `{"status": "ok"}`.
4. **Reconcile delta writes (if any)**: If writes occurred on Supabase before rollback, export only the delta rows from Supabase and replay them into NeonDB before resuming normal traffic.
