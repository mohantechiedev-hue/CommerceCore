#requires -Version 5.1
<#
.SYNOPSIS
    Creates and verifies a backup of the CommerceCore database running in the
    local Docker SQL Server container.

.DESCRIPTION
    Phase 6.4 backup procedure:
      1. BACKUP DATABASE ... WITH CHECKSUM, COMPRESSION inside the container.
      2. RESTORE VERIFYONLY on the new file.
      3. Copy the .bak to the git-ignored host directory (default: backups/).
      4. Print only the host path, size and SHA-256 hash.

    The script never reads or prints the SQL password. sqlcmd runs inside the
    container and uses the container's own MSSQL_SA_PASSWORD variable.

    A backup contains customer data, password hashes and refresh-token hashes.
    Treat the .bak as sensitive: never commit it, restrict access, encrypt at
    rest, and keep an off-machine copy in production.

.EXAMPLE
    ./scripts/Backup-Database.ps1

.EXAMPLE
    ./scripts/Backup-Database.ps1 -BackupDirectory D:\db-backups
#>
[CmdletBinding()]
param(
    [string]$Database = 'CommerceCore',
    [string]$BackupDirectory,
    [switch]$KeepContainerCopy
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $BackupDirectory) {
    $BackupDirectory = Join-Path $repoRoot 'backups'
}

$databaseName = $Database.Trim()
if ($databaseName -eq '' -or $databaseName -match '[\[\]'';]') {
    throw 'Invalid database name.'
}

$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$containerDirectory = '/var/opt/mssql/backup'
$containerFileName = "$databaseName`_$stamp.bak"
$containerPath = "$containerDirectory/$containerFileName"

function Invoke-SqlInContainer {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Sql)

    # The password stays inside the container shell; it is never an argument
    # on the host and never appears in this script's output.
    $Sql | & docker compose --profile core exec -T sqlserver bash -c '/opt/mssql-tools18/bin/sqlcmd -S tcp:127.0.0.1,1433 -U sa -P "$MSSQL_SA_PASSWORD" -C -b -h -1 -W -i /dev/stdin'

    if ($LASTEXITCODE -ne 0) {
        throw 'A SQL command inside the container failed. See the message above.'
    }
}

Push-Location $repoRoot
try {
    New-Item -ItemType Directory -Force -Path $BackupDirectory | Out-Null

    & docker compose --profile core exec -T sqlserver bash -c "mkdir -p $containerDirectory" | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not prepare the backup directory inside the container.'
    }

    Write-Host "Creating backup of '$databaseName' (CHECKSUM + COMPRESSION)..."

    $sql = @"
BACKUP DATABASE [$databaseName] TO DISK = N'$containerPath' WITH CHECKSUM, COMPRESSION, INIT;
RESTORE VERIFYONLY FROM DISK = N'$containerPath' WITH CHECKSUM;
SELECT 'BACKUP_OK' AS Result;
"@

    $output = Invoke-SqlInContainer -Sql $sql
    if (-not ($output -match 'BACKUP_OK')) {
        throw 'The backup verification did not report success.'
    }

    $containerId = (& docker compose --profile core ps -q sqlserver | Out-String).Trim()
    if (-not $containerId) {
        throw 'Could not resolve the SQL Server container id.'
    }

    $hostFile = Join-Path $BackupDirectory $containerFileName
    & docker cp "${containerId}:$containerPath" $hostFile
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $hostFile)) {
        throw 'Could not copy the backup file out of the container.'
    }

    $hash = (Get-FileHash -LiteralPath $hostFile -Algorithm SHA256).Hash
    $size = (Get-Item -LiteralPath $hostFile).Length

    if (-not $KeepContainerCopy) {
        & docker exec $containerId rm -f $containerPath | Out-Null
    }

    Write-Host 'Backup created and verified.'
    Write-Host "File  : $hostFile"
    Write-Host "Size  : $size bytes"
    Write-Host "SHA256: $hash"
    Write-Host 'Store this file securely: it contains customer data and password hashes.'
}
finally {
    Pop-Location
}
