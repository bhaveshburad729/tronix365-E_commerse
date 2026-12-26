<#
.SYNOPSIS
    Safely dumps a NeonDB PostgreSQL database to an untracked backups/ directory
    and verifies the backup artifact with SHA-256 and pg_restore --list.

.DESCRIPTION
    Follows postgres-backup-restore invariants:
    1. Explicit connection parsing (-h, -p, -U, -d) — never relies on ambient PGHOST/PGPORT.
    2. Never logs passwords or raw connection URLs.
    3. Isolates $LASTEXITCODE immediately after every external command.
    4. Writes SHA-256 checksum and re-reads the file to verify integrity (sha256sum / Get-FileHash).
    5. Validates archive Table of Contents via pg_restore --list.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$DatabaseUrl = "",

    [Parameter(Mandatory = $false)]
    [string]$OutputDir = "",

    [Parameter(Mandatory = $false)]
    [string]$Label = "pre-migration",

    [Parameter(Mandatory = $false)]
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Resolve-RepoRoot {
    # Script lives at <repo_root>/backend/scripts/backup_neondb.ps1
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

if ([string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    if (-not [string]::IsNullOrWhiteSpace($env:SOURCE_DATABASE_URL)) {
        $DatabaseUrl = $env:SOURCE_DATABASE_URL
    }
    elseif (-not [string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
        $DatabaseUrl = $env:DATABASE_URL
    }
    else {
        Write-Error "Provide -DatabaseUrl or set SOURCE_DATABASE_URL / DATABASE_URL."
        exit 1
    }
}

$conn = Parse-PostgresUrl -RawUrl $DatabaseUrl

$repoRoot = Resolve-RepoRoot
if ([string]::IsNullOrWhiteSpace($OutputDir)) {
    $OutputDir = Join-Path $repoRoot "backups"
}

$safeLabel = ($Label -replace '[^a-zA-Z0-9_-]', '-')
$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$dumpFileName = "neondb_${timestamp}_${safeLabel}.dump"
$dumpPath = Join-Path $OutputDir $dumpFileName
$shaPath = "${dumpPath}.sha256"

Write-Host "Target (redacted): host=$($conn.Host) port=$($conn.Port) db=$($conn.DbName) user=$($conn.User) sslmode=$($conn.SslMode)"
Write-Host "Backup artifact:   $dumpPath"

if ($DryRun) {
    Write-Host "[DRY-RUN] Connection parsed and validated. Exiting without running pg_dump."
    exit 0
}

# Verify required PostgreSQL client tools exist
foreach ($tool in @("pg_dump", "pg_restore")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Error "Required tool '$tool' not found on PATH. Install PostgreSQL client tools (pg_dump, pg_restore)."
        exit 1
    }
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$prevPgPassword = $env:PGPASSWORD
$prevPgSslMode = $env:PGSSLMODE

try {
    if (-not [string]::IsNullOrEmpty($conn.Password)) {
        $env:PGPASSWORD = $conn.Password
    }
    if (-not [string]::IsNullOrEmpty($conn.SslMode)) {
        $env:PGSSLMODE = $conn.SslMode
    }

    # Optional pre-flight identity check if psql is available
    if (Get-Command "psql" -ErrorAction SilentlyContinue) {
        $identity = & psql -h $conn.Host -p $conn.Port -U $conn.User -d $conn.DbName -Atc "SELECT current_database() || '|' || current_setting('port') || '|' || pg_is_in_recovery();"
        $psqlExit = $LASTEXITCODE
        if ($psqlExit -ne 0) {
            throw "Pre-flight psql identity check failed with exit code $psqlExit."
        }
        Write-Host "Verified server identity: $identity"
    }

    # Run pg_dump with explicit connection flags (-h, -p, -U, -d) and custom format (-Fc)
    Write-Host "Running pg_dump..."
    & pg_dump -h $conn.Host -p $conn.Port -U $conn.User -d $conn.DbName -Fc -f $dumpPath
    $pgDumpExit = $LASTEXITCODE
    if ($pgDumpExit -ne 0) {
        throw "pg_dump failed with exit code $pgDumpExit."
    }

    if (-not (Test-Path $dumpPath)) {
        throw "Expected dump file was not created: $dumpPath"
    }

    $dumpInfo = Get-Item $dumpPath
    if ($dumpInfo.Length -le 0) {
        throw "Dump file is empty (0 bytes): $dumpPath"
    }
    Write-Host "Dump created: $($dumpInfo.Length) bytes"

    # Compute SHA-256 checksum and write manifest
    $hashObj = Get-FileHash -Path $dumpPath -Algorithm SHA256
    $expectedHash = $hashObj.Hash.ToLowerInvariant()
    "$expectedHash  $dumpFileName" | Set-Content -Path $shaPath -Encoding Ascii -NoNewline
    Add-Content -Path $shaPath -Value "`n" -NoNewline
    Write-Host "Wrote checksum manifest: $shaPath"

    # Re-read artifact to verify checksum (never trust write-time hash alone)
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

    # Verify archive Table of Contents with pg_restore --list
    $tocOutput = & pg_restore --list $dumpPath
    $restoreListExit = $LASTEXITCODE
    if ($restoreListExit -ne 0) {
        throw "pg_restore --list failed with exit code $restoreListExit."
    }

    $tableDataCount = @($tocOutput | Where-Object { $_ -match 'TABLE DATA' }).Count
    Write-Host "pg_restore --list OK (TABLE DATA entries: $tableDataCount)"
    Write-Host "[SUCCESS] Backup and verification complete: $dumpPath"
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
