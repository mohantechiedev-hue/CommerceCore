#requires -Version 5.1
<#
.SYNOPSIS
    Restores a CommerceCore .bak file into the Docker SQL Server container.

.DESCRIPTION
    Phase 6.4 restore procedure. Safe by default:
      * The default target is a throwaway database (CommerceCore_RestoreTest).
      * Restoring over the live 'CommerceCore' database is refused unless
        -Force is passed (planned recovery only).
      * An existing target database is never overwritten.
      * RESTORE uses WITH MOVE into /var/opt/mssql/data, then DBCC CHECKDB.
      * The migration history count is printed as a quick integrity signal.

    The script never reads or prints the SQL password. sqlcmd runs inside the
    container and uses the container's own MSSQL_SA_PASSWORD variable.

    This script never drops a database. Delete a restore-test database
    manually after the drill, for example:
      docker compose --profile core exec -T sqlserver bash -c
        '/opt/mssql-tools18/bin/sqlcmd -S tcp:127.0.0.1,1433 -U sa
         -P "$MSSQL_SA_PASSWORD" -C -Q "DROP DATABASE [CommerceCore_RestoreTest]"'

.EXAMPLE
    ./scripts/Restore-Database.ps1 -BackupFile ./backups/CommerceCore_20261214T101500Z.bak

.EXAMPLE
    ./scripts/Restore-Database.ps1 -BackupFile D:\db-backups\latest.bak -TargetDatabase CommerceCore_RestoreTest_2
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$BackupFile,
    [string]$TargetDatabase = 'CommerceCore_RestoreTest',
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

$target = $TargetDatabase.Trim()
if ($target -eq '' -or $target -match '[\[\]'';]') {
    throw 'Invalid target database name.'
}

if ($target -eq 'CommerceCore' -and -not $Force) {
    throw "Refusing to overwrite the live 'CommerceCore' database. Pass -Force only for a planned recovery."
}

$resolvedBackup = (Resolve-Path -LiteralPath $BackupFile).Path
$repoRoot = Split-Path -Parent $PSScriptRoot
$containerDirectory = '/var/opt/mssql/restore'
$containerFileName = Split-Path -Leaf $resolvedBackup
$containerPath = "$containerDirectory/$containerFileName"

function Invoke-SqlInContainer {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Sql)

    $Sql | & docker compose --profile core exec -T sqlserver bash -c '/opt/mssql-tools18/bin/sqlcmd -S tcp:127.0.0.1,1433 -U sa -P "$MSSQL_SA_PASSWORD" -C -b -h -1 -W -i /dev/stdin'

    if ($LASTEXITCODE -ne 0) {
        throw 'A SQL command inside the container failed. See the message above.'
    }
}

function Get-SqlScalar {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Sql)

    $lines = @(Invoke-SqlInContainer -Sql $Sql | Where-Object { $_ -match '^\s*-?\d+\s*$' })
    if ($lines.Count -eq 0) {
        return $null
    }

    return [int]$lines[-1].Trim()
}

Push-Location $repoRoot
try {
    $exists = Get-SqlScalar -Sql "SET NOCOUNT ON; SELECT COUNT(*) FROM sys.databases WHERE name = N'$target';"
    if ($exists -ne 0) {
        throw "Target database '$target' already exists. Choose another name; this script never overwrites a database."
    }

    & docker compose --profile core exec -T sqlserver bash -c "mkdir -p $containerDirectory" | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not prepare the restore directory inside the container.'
    }

    $containerId = (& docker compose --profile core ps -q sqlserver | Out-String).Trim()
    if (-not $containerId) {
        throw 'Could not resolve the SQL Server container id.'
    }

    Write-Host "Copying backup into the container..."
    & docker cp $resolvedBackup "${containerId}:$containerPath"
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not copy the backup file into the container.'
    }

    Write-Host "Restoring into database '$target'..."
    $restoreSql = @"
RESTORE DATABASE [$target]
FROM DISK = N'$containerPath'
WITH MOVE N'CommerceCore' TO N'/var/opt/mssql/data/$target.mdf',
     MOVE N'CommerceCore_log' TO N'/var/opt/mssql/data/${target}_log.ldf',
     RECOVERY, STATS = 10;

DBCC CHECKDB(N'$target') WITH NO_INFOMSGS;
SELECT COUNT(*) AS MigrationRows FROM [$target].dbo.__EFMigrationsHistory;
"@

    $output = Invoke-SqlInContainer -Sql $restoreSql
    $migrationRows = @($output | Where-Object { $_ -match '^\s*\d+\s*$' } | Select-Object -Last 1)
    if ($migrationRows.Count -eq 1) {
        $migrationRows = $migrationRows[0].Trim()
    }

    & docker exec $containerId rm -f $containerPath | Out-Null

    Write-Host "Restore completed and DBCC CHECKDB passed."
    Write-Host "Target database : $target"
    Write-Host "Migration rows  : $migrationRows"
    if ($target -ne 'CommerceCore') {
        Write-Host "Remember to drop the throwaway database '$target' after the drill."
    }
}
finally {
    Pop-Location
}
