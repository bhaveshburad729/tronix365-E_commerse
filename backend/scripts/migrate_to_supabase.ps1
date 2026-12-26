<#
.SYNOPSIS
    Non-destructive PostgreSQL migration from SOURCE_DATABASE_URL (NeonDB) to
    TARGET_DATABASE_URL (Supabase).

.DESCRIPTION
    1. Reads SOURCE_DATABASE_URL and TARGET_DATABASE_URL from environment variables.
       Never hardcodes credentials and never prints passwords or raw URLs.
    2. Verifies target != source (parsed host/port/db and live server identity).
    3. Dumps source with pg_dump -Fc into an untracked backups/ directory.
    4. Writes and re-reads SHA-256 checksum manifest and validates TOC via pg_restore --list.
    5. Restores into target using pg_restore --no-owner --no-acl (non-destructive; no destructive flags).
    6. Runs ANALYZE on target via psql.
    7. Invokes verify_migration.py to confirm schema, row counts, sequences, FKs, and indexes.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$OutputDir = "",

    [Parameter(Mandatory = $false)]
    [string]$Schema = "public",

    [Parameter(Mandatory = $false)]
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Resolve-RepoRoot {
    # Script lives at <repo_root>/backend/scripts/migrate_to_supabase.ps1
    $scriptDir = Split-Path -Parent $PSCommandPath
    $backendDir = Split-Path -Parent $scriptDir
    return (Split-Path -Parent $backendDir)
}

function Parse-PostgresUrl {
    param([Parameter(Mandatory = $true)][string]$RawUrl)

    $normalized = $RawUrl.Trim()
    if ($normalized -match '^postgres://') {
        $normalized = 'postgresql://' + $normalized.Substring('postgres://'.Length)
    }
    if ($normalized -notmatch '^postgresql://') {
        throw "Database URL must start with postgresql:// or postgres://"
    }

    try {
        $uri = [System.Uri]$normalized
    }
    catch {
        throw "Invalid PostgreSQL connection URI format."
    }

    $dbHost = $uri.Host
    $port = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
    $dbName = $uri.AbsolutePath.TrimStart('/')

    $userInfo = $uri.UserInfo
    $colonIdx = $userInfo.IndexOf(':')
    if ($colonIdx -lt 0) {
        $user = [System.Uri]::UnescapeDataString($userInfo)
        $password = ""
    }
    else {
        $user = [System.Uri]::UnescapeDataString($userInfo.Substring(0, $colonIdx))
        $password = [System.Uri]::UnescapeDataString($userInfo.Substring($colonIdx + 1))
    }

    $sslMode = ""
    if ($uri.Query -and $uri.Query.Length -gt 1) {
        foreach ($pair in $uri.Query.TrimStart('?').Split('&')) {
            $kv = $pair.Split('=', 2)
            if ($kv.Length -eq 2 -and $kv[0] -eq 'sslmode') {
                $sslMode = [System.Uri]::UnescapeDataString($kv[1])
            }
        }
    }

    if ([string]::IsNullOrWhiteSpace($dbHost) -or [string]::IsNullOrWhiteSpace($user) -or [string]::IsNullOrWhiteSpace($dbName)) {
        throw "Parsed connection details are incomplete (host, user, or database name is missing)."
    }

    return [PSCustomObject]@{
        Host     = $dbHost
        Port     = [string]$port
        User     = $user
        Password = $password
        DbName   = $dbName
        SslMode  = $sslMode
    }
}

function Invoke-WithPgEnv {
    param(
        [Parameter(Mandatory = $true)][pscustomobject]$Conn,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )

    $prevPgPassword = $env:PGPASSWORD
    $prevPgSslMode = $env:PGSSLMODE
    try {
        if (-not [string]::IsNullOrEmpty($Conn.Password)) {
            $env:PGPASSWORD = $Conn.Password
        }
        else {
            Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
        }

        if (-not [string]::IsNullOrEmpty($Conn.SslMode)) {
            $env:PGSSLMODE = $Conn.SslMode
        }
        else {
            Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
        }

        & $Action
    }
    finally {
        if ($null -eq $prevPgPassword) {
            Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
        }
        else {
            $env:PGPASSWORD = $prevPgPassword
        }

        if ($null -eq $prevPgSslMode) {
            Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
        }
        else {
            $env:PGSSLMODE = $prevPgSslMode
        }
    }
}

if ([string]::IsNullOrWhiteSpace($env:SOURCE_DATABASE_URL)) {
    Write-Error "SOURCE_DATABASE_URL environment variable is required."
    exit 1
}
if ([string]::IsNullOrWhiteSpace($env:TARGET_DATABASE_URL)) {
    Write-Error "TARGET_DATABASE_URL environment variable is required."
    exit 1
}

$src = Parse-PostgresUrl -RawUrl $env:SOURCE_DATABASE_URL
$tgt = Parse-PostgresUrl -RawUrl $env:TARGET_DATABASE_URL

if (
    $src.Host.ToLowerInvariant() -eq $tgt.Host.ToLowerInvariant() -and
    $src.Port -eq $tgt.Port -and
    $src.DbName -eq $tgt.DbName
) {
    Write-Error "TARGET_DATABASE_URL must be distinct from SOURCE_DATABASE_URL (same host, port, and database)."
    exit 1
}

$scriptDir = Split-Path -Parent $PSCommandPath
$repoRoot = Resolve-RepoRoot
if ([string]::IsNullOrWhiteSpace($OutputDir)) {
    $OutputDir = Join-Path $repoRoot "backups"
}

$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$dumpFileName = "migration_${timestamp}.dump"
$dumpPath = Join-Path $OutputDir $dumpFileName
$shaPath = "${dumpPath}.sha256"
$verifyScript = Join-Path $scriptDir "verify_migration.py"

Write-Host "Source (redacted): host=$($src.Host) port=$($src.Port) db=$($src.DbName) user=$($src.User) sslmode=$($src.SslMode)"
Write-Host "Target (redacted): host=$($tgt.Host) port=$($tgt.Port) db=$($tgt.DbName) user=$($tgt.User) sslmode=$($tgt.SslMode)"
Write-Host "Backup artifact:   $dumpPath"

if ($DryRun) {
    Write-Host "[DRY-RUN] Verified SOURCE_DATABASE_URL != TARGET_DATABASE_URL."
    Write-Host "[DRY-RUN] Would run: pg_dump -h $($src.Host) -p $($src.Port) -U $($src.User) -d $($src.DbName) -Fc -f $dumpPath"
    Write-Host "[DRY-RUN] Would verify SHA-256 checksum ($shaPath) and pg_restore --list $dumpPath"
    Write-Host "[DRY-RUN] Would run: pg_restore --no-owner --no-acl -h $($tgt.Host) -p $($tgt.Port) -U $($tgt.User) -d $($tgt.DbName) $dumpPath"
    Write-Host "[DRY-RUN] Would run: psql ... -c 'ANALYZE;'"
    Write-Host "[DRY-RUN] Would run: python $verifyScript --schema $Schema"
    exit 0
}

foreach ($tool in @("pg_dump", "pg_restore", "psql", "python")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Error "Required tool '$tool' not found on PATH."
        exit 1
    }
}

if (-not (Test-Path $verifyScript)) {
    Write-Error "Verification script not found: $verifyScript"
    exit 1
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

# Pre-flight live identity check on source and target
$srcIdentity = Invoke-WithPgEnv -Conn $src -Action {
    $out = & psql -h $src.Host -p $src.Port -U $src.User -d $src.DbName -Atc "SELECT current_database() || '|' || current_setting('port') || '|' || pg_is_in_recovery();"
    $rc = $LASTEXITCODE
    if ($rc -ne 0) {
        throw "Source pre-flight psql identity check failed with exit code $rc."
    }
    return ($out | Out-String).Trim()
}

$tgtIdentity = Invoke-WithPgEnv -Conn $tgt -Action {
    $out = & psql -h $tgt.Host -p $tgt.Port -U $tgt.User -d $tgt.DbName -Atc "SELECT current_database() || '|' || current_setting('port') || '|' || pg_is_in_recovery();"
    $rc = $LASTEXITCODE
    if ($rc -ne 0) {
        throw "Target pre-flight psql identity check failed with exit code $rc."
    }
    return ($out | Out-String).Trim()
}

Write-Host "Source server identity: $srcIdentity"
Write-Host "Target server identity: $tgtIdentity"

if ($tgtIdentity -match '\|t$') {
    throw "Target database is in recovery (read-only replica); aborting restore."
}
if ($src.Host.ToLowerInvariant() -eq $tgt.Host.ToLowerInvariant() -and $srcIdentity -eq $tgtIdentity) {
    throw "Source and target resolved to the same live database instance; aborting."
}

# Step 1: Dump source with pg_dump -Fc
Write-Host "Step 1/5: Dumping source database..."
Invoke-WithPgEnv -Conn $src -Action {
    & pg_dump -h $src.Host -p $src.Port -U $src.User -d $src.DbName -Fc -f $dumpPath
    $rc = $LASTEXITCODE
    if ($rc -ne 0) {
        throw "pg_dump failed with exit code $rc."
    }
}

if (-not (Test-Path $dumpPath)) {
    throw "Expected dump file was not created: $dumpPath"
}
$dumpInfo = Get-Item $dumpPath
if ($dumpInfo.Length -le 0) {
    throw "Dump file is empty (0 bytes): $dumpPath"
}
Write-Host "Dump created: $($dumpInfo.Length) bytes"

# Step 2: SHA-256 checksum + pg_restore --list verification
Write-Host "Step 2/5: Verifying dump checksum and archive TOC..."
$hashObj = Get-FileHash -Path $dumpPath -Algorithm SHA256
$expectedHash = $hashObj.Hash.ToLowerInvariant()
"$expectedHash  $dumpFileName" | Set-Content -Path $shaPath -Encoding Ascii -NoNewline
Add-Content -Path $shaPath -Value "`n" -NoNewline

if (Get-Command "sha256sum" -ErrorAction SilentlyContinue) {
    Push-Location $OutputDir
    try {
        & sha256sum -c (Split-Path -Leaf $shaPath)
        $shaExit = $LASTEXITCODE
        if ($shaExit -ne 0) {
            throw "sha256sum -c verification failed with exit code $shaExit."
        }
    }
    finally {
        Pop-Location
    }
}
else {
    $reReadHash = (Get-FileHash -Path $dumpPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $manifestLine = (Get-Content -Path $shaPath -TotalCount 1).Trim()
    $recordedHash = ($manifestLine -split '\s+')[0].ToLowerInvariant()
    if ($reReadHash -ne $recordedHash) {
        throw "Get-FileHash re-read verification failed: expected $recordedHash, got $reReadHash"
    }
    Write-Host "SHA-256 re-read verified via Get-FileHash: $reReadHash"
}

$tocOutput = & pg_restore --list $dumpPath
$restoreListExit = $LASTEXITCODE
if ($restoreListExit -ne 0) {
    throw "pg_restore --list failed with exit code $restoreListExit."
}
$tableDataCount = @($tocOutput | Where-Object { $_ -match 'TABLE DATA' }).Count
Write-Host "pg_restore --list OK (TABLE DATA entries: $tableDataCount)"

# Step 3: Non-destructive restore into target
Write-Host "Step 3/5: Restoring into target database (--no-owner --no-acl)..."
Invoke-WithPgEnv -Conn $tgt -Action {
    & pg_restore --no-owner --no-acl -h $tgt.Host -p $tgt.Port -U $tgt.User -d $tgt.DbName $dumpPath
    $rc = $LASTEXITCODE
    if ($rc -ne 0) {
        throw "pg_restore failed with exit code $rc."
    }
}

# Step 4: Run ANALYZE on target
Write-Host "Step 4/5: Running ANALYZE on target database..."
Invoke-WithPgEnv -Conn $tgt -Action {
    & psql -h $tgt.Host -p $tgt.Port -U $tgt.User -d $tgt.DbName -v ON_ERROR_STOP=1 -c "ANALYZE;"
    $rc = $LASTEXITCODE
    if ($rc -ne 0) {
        throw "ANALYZE failed with exit code $rc."
    }
}

# Step 5: Verify migration parity
Write-Host "Step 5/5: Running verify_migration.py..."
& python $verifyScript --schema $Schema
$verifyExit = $LASTEXITCODE
if ($verifyExit -ne 0) {
    throw "verify_migration.py failed with exit code $verifyExit."
}

Write-Host "[SUCCESS] Migration to Supabase completed and verified."
