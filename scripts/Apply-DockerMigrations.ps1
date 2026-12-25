#requires -Version 5.1
<#
.SYNOPSIS
    Applies the existing EF Core migrations to the local Docker SQL Server.

.DESCRIPTION
    Phase 6.1 keeps database initialisation explicit: the API never migrates on
    startup. The host's default "dotnet ef" connection string points at LocalDB,
    so running "dotnet ef database update" without overriding
    ConnectionStrings__DefaultConnection migrates LocalDB and leaves the Docker
    database missing. Database-backed endpoints then return HTTP 500 with SQL
    Server error 4060 / 18456 state 38 ("Cannot open database").

    This script makes the Docker migration repeatable and safe:
      * reads MSSQL_SA_PASSWORD and SQLSERVER_HOST_PORT from .env (never prints them),
      * supports the Docker Compose .env subset: comments, export prefix,
        single/double quoted values, inline comments and CRLF files,
      * rejects malformed or unsupported values with secret-safe errors,
      * builds the SQL Server connection string with a connection string
        builder, so passwords containing ; = " ' { } spaces or # are escaped,
      * checks that the SQL Server container is healthy,
      * points "dotnet ef database update" at the container over localhost,
      * verifies that the migrations were recorded inside the container.

    The password is passed only through a process-scoped environment variable.
    It never appears in console output, command arguments or logs.

    Dot-sourcing this file loads the functions only and runs no migration
    (used by scripts/tests/Apply-DockerMigrations.Tests.ps1).

.EXAMPLE
    ./scripts/Apply-DockerMigrations.ps1

.EXAMPLE
    ./scripts/Apply-DockerMigrations.ps1 -EnvFile .env.local
#>
[CmdletBinding()]
param(
    [string]$EnvFile
)

$ErrorActionPreference = 'Stop'

# Dot-sourced? Then this file is a library of functions (tests) and the
# migration must not run.
$script:IsDotSourced = $MyInvocation.InvocationName -eq '.'

# ---------------------------------------------------------------------------
# .env parsing (supported Docker Compose subset)
#
# Supported:
#   KEY=VALUE
#   export KEY=VALUE
#   KEY='literal value'          (no interpolation, \' escapes a quote)
#   KEY="escaped value"          (only \n \r \t \" \\ \$ escapes, no $ vars)
#   KEY=value # inline comment   (comment needs whitespace before #)
#   blank lines, full-line comments, CRLF files, duplicate keys (last wins)
#
# Rejected with a secret-safe error (line number + variable name only):
#   lines without '=', invalid names, unterminated quotes, text after a
#   closing quote, "$" in unquoted/double-quoted values (Compose would
#   interpolate it), unknown escapes, quotes inside unquoted values.
#
# The parser never includes a variable value in an error message.
# ---------------------------------------------------------------------------

function Assert-DotEnvTrailing {
    [CmdletBinding()]
    param(
        [AllowEmptyString()][string]$Rest,
        [string]$Key,
        [int]$LineNumber
    )

    $trimmed = $Rest.Trim()
    if ($trimmed -eq '') { return }
    if ($trimmed.StartsWith('#')) { return }

    throw "Invalid .env line $LineNumber (variable '$Key'): unexpected text after the closing quote."
}

function ConvertFrom-DotEnvValue {
    [CmdletBinding()]
    param(
        [AllowEmptyString()][string]$RawValue,
        [string]$Key,
        [int]$LineNumber
    )

    $value = $RawValue
    $length = $value.Length

    $start = 0
    while ($start -lt $length -and ($value[$start] -eq ' ' -or $value[$start] -eq [char]9)) {
        $start++
    }

    if ($start -ge $length) { return '' }

    $quote = $value[$start]

    if ($quote -eq [char]39) {
        # Single quotes: literal value. Only \' is an escape sequence.
        $builder = New-Object System.Text.StringBuilder
        $index = $start + 1
        $closed = $false

        while ($index -lt $length) {
            $character = $value[$index]

            if ($character -eq [char]92 -and $index + 1 -lt $length -and $value[$index + 1] -eq [char]39) {
                [void]$builder.Append([char]39)
                $index += 2
                continue
            }

            if ($character -eq [char]39) {
                $closed = $true
                $index++
                break
            }

            [void]$builder.Append($character)
            $index++
        }

        if (-not $closed) {
            throw "Invalid .env line $LineNumber (variable '$Key'): unterminated single-quoted value."
        }

        Assert-DotEnvTrailing -Rest $value.Substring($index) -Key $Key -LineNumber $LineNumber
        return $builder.ToString()
    }

    if ($quote -eq [char]34) {
        # Double quotes: standard escapes, but variable interpolation is
        # intentionally not implemented and therefore rejected.
        $builder = New-Object System.Text.StringBuilder
        $index = $start + 1
        $closed = $false

        while ($index -lt $length) {
            $character = $value[$index]

            if ($character -eq [char]36) {
                throw "Invalid .env line $LineNumber (variable '$Key'): Docker Compose interpolates variables in double-quoted values. Use single quotes for a literal value."
            }

            if ($character -eq [char]92) {
                if ($index + 1 -ge $length) {
                    throw "Invalid .env line $LineNumber (variable '$Key'): a double-quoted value must not end with a lone backslash."
                }

                switch -CaseSensitive ([string]$value[$index + 1]) {
                    'n' { [void]$builder.Append([char]10) }
                    'r' { [void]$builder.Append([char]13) }
                    't' { [void]$builder.Append([char]9) }
                    '"' { [void]$builder.Append([char]34) }
                    '\' { [void]$builder.Append([char]92) }
                    '$' { [void]$builder.Append([char]36) }
                    default {
                        throw "Invalid .env line $LineNumber (variable '$Key'): unsupported escape sequence. Only \n, \r, \t, \`", \\ and \`$ are supported."
                    }
                }

                $index += 2
                continue
            }

            if ($character -eq [char]34) {
                $closed = $true
                $index++
                break
            }

            [void]$builder.Append($character)
            $index++
        }

        if (-not $closed) {
            throw "Invalid .env line $LineNumber (variable '$Key'): unterminated double-quoted value."
        }

        Assert-DotEnvTrailing -Rest $value.Substring($index) -Key $Key -LineNumber $LineNumber
        return $builder.ToString()
    }

    # Unquoted value. An inline comment starts at '#' preceded by whitespace,
    # matching Docker Compose: "value#notacomment" stays literal.
    $commentIndex = -1
    for ($index = 0; $index -lt $length; $index++) {
        if ($value[$index] -eq [char]35 -and $index -gt 0 -and
            ($value[$index - 1] -eq ' ' -or $value[$index - 1] -eq [char]9)) {
            $commentIndex = $index
            break
        }
    }

    if ($commentIndex -ge 0) {
        $value = $value.Substring(0, $commentIndex)
    }

    $value = $value.Trim()

    if ($value.Contains('$')) {
        throw "Invalid .env line $LineNumber (variable '$Key'): Docker Compose interpolates variables in unquoted values. Use single quotes for a literal value."
    }

    if ($value.Contains("'") -or $value.Contains('"')) {
        throw "Invalid .env line $LineNumber (variable '$Key'): a quote character must wrap the whole value. Use single quotes for a literal value."
    }

    return $value
}

function Read-DotEnv {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Path
    )

    if (-not (Test-Path -LiteralPath $Path)) {
        throw "Environment file not found: $Path"
    }

    $values = [ordered]@{}
    $lineNumber = 0

    foreach ($rawLine in Get-Content -LiteralPath $Path) {
        $lineNumber++
        $line = [string]$rawLine

        # Strip a UTF-8 BOM if Get-Content did not.
        if ($lineNumber -eq 1 -and $line.Length -gt 0 -and $line[0] -eq [char]0xFEFF) {
            $line = $line.Substring(1)
        }

        # Defensive: some readers keep the carriage return.
        $line = $line.TrimEnd([char]13)

        $trimmed = $line.Trim()
        if ($trimmed -eq '') { continue }
        if ($trimmed.StartsWith('#')) { continue }

        # Docker Compose accepts an optional lowercase "export " prefix.
        if ($trimmed -cmatch '^export\s+(.+)$') {
            $trimmed = $Matches[1].Trim()
        }

        $separator = $trimmed.IndexOf('=')
        if ($separator -lt 1) {
            throw "Invalid .env line ${lineNumber}: expected KEY=VALUE."
        }

        $key = $trimmed.Substring(0, $separator).Trim()
        if ($key -cnotmatch '^[A-Za-z_][A-Za-z0-9_]*$') {
            throw "Invalid .env line ${lineNumber}: '$key' is not a valid variable name."
        }

        $values[$key] = ConvertFrom-DotEnvValue -RawValue $trimmed.Substring($separator + 1) -Key $key -LineNumber $lineNumber
    }

    return $values
}

function Get-DotEnvSetting {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][System.Collections.IDictionary]$Settings,
        [Parameter(Mandatory)][string]$Name,
        [switch]$Required
    )

    if (-not $Settings.Contains($Name)) {
        if ($Required) {
            throw "Required variable '$Name' is missing from .env."
        }
        return $null
    }

    $value = [string]$Settings[$Name]
    if ($Required -and [string]::IsNullOrWhiteSpace($value)) {
        throw "Required variable '$Name' is missing or empty in .env."
    }

    return $value
}

function Get-DotEnvPort {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][System.Collections.IDictionary]$Settings,
        [Parameter(Mandatory)][string]$Name,
        [int]$Default = 1433
    )

    if (-not $Settings.Contains($Name) -or [string]::IsNullOrWhiteSpace([string]$Settings[$Name])) {
        return $Default
    }

    $text = ([string]$Settings[$Name]).Trim()
    $parsed = 0
    if (-not [int]::TryParse($text, [ref]$parsed)) {
        throw "Variable '$Name' in .env must be a whole number."
    }
    if ($parsed -lt 1 -or $parsed -gt 65535) {
        throw "Variable '$Name' in .env must be between 1 and 65535."
    }

    return $parsed
}

# ---------------------------------------------------------------------------
# SQL Server connection string
#
# Built with SqlConnectionStringBuilder so values containing ; = " ' { }
# spaces or # are escaped by the framework instead of being concatenated by
# hand. The result is only ever held in a variable / environment variable; it
# is never written to the console, a log or a native command line.
# ---------------------------------------------------------------------------

function New-SqlServerConnectionString {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$Server,
        [int]$Port = 1433,
        [Parameter(Mandatory)][string]$Password,
        [string]$Database = 'CommerceCore',
        [string]$User = 'sa',
        [int]$ConnectTimeoutSeconds = 60
    )

    if ([string]::IsNullOrEmpty($Password)) {
        throw 'The SQL Server password must not be empty.'
    }
    if ($Port -lt 1 -or $Port -gt 65535) {
        throw 'The SQL Server port must be between 1 and 65535.'
    }

    Add-Type -AssemblyName System.Data -ErrorAction Stop

    # Note: use the canonical keyword indexer. PowerShell's dictionary adapter
    # exposes connection-string keywords rather than the CLR property names.
    $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
    $builder['Data Source'] = "${Server},${Port}"
    $builder['Initial Catalog'] = $Database
    $builder['User ID'] = $User
    $builder['Password'] = $Password
    $builder['Encrypt'] = $true
    $builder['TrustServerCertificate'] = $true
    $builder['Connect Timeout'] = $ConnectTimeoutSeconds

    return $builder.ConnectionString
}

function Invoke-WithProcessConnectionString {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$ConnectionString,
        [Parameter(Mandatory)][scriptblock]$Action
    )

    $variableName = 'ConnectionStrings__DefaultConnection'
    $previous = [Environment]::GetEnvironmentVariable($variableName, [EnvironmentVariableTarget]::Process)

    try {
        [Environment]::SetEnvironmentVariable($variableName, $ConnectionString, [EnvironmentVariableTarget]::Process)
        & $Action
    }
    finally {
        # Passing $null removes the variable, restoring the "was not set" state.
        [Environment]::SetEnvironmentVariable($variableName, $previous, [EnvironmentVariableTarget]::Process)
    }
}

# ---------------------------------------------------------------------------
# Migration run
# ---------------------------------------------------------------------------

function Invoke-DockerMigrations {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$RepoRoot,
        [Parameter(Mandatory)][string]$EnvFile
    )

    $settings = Read-DotEnv -Path $EnvFile
    $saPassword = Get-DotEnvSetting -Settings $settings -Name 'MSSQL_SA_PASSWORD' -Required
    $hostPort = Get-DotEnvPort -Settings $settings -Name 'SQLSERVER_HOST_PORT' -Default 1433

    $connectionString = New-SqlServerConnectionString -Server 'localhost' -Port $hostPort -Password $saPassword

    Write-Host 'Checking the SQL Server container...'

    Push-Location $RepoRoot
    try {
        $health = & docker compose --profile core ps --format '{{.Health}}' sqlserver 2>$null
        if ($LASTEXITCODE -ne 0 -or -not $health) {
            throw 'The SQL Server container is not running. Start it with: docker compose --profile core up -d sqlserver'
        }
        if ($health.Trim() -ne 'healthy') {
            throw "The SQL Server container is not healthy yet (status: $($health.Trim())). Wait and retry."
        }

        & dotnet ef --version *> $null
        if ($LASTEXITCODE -ne 0) {
            throw 'The dotnet-ef tool is not installed. Run: dotnet tool install --global dotnet-ef'
        }

        Write-Host "Applying migrations to the container database 'CommerceCore' on localhost:$hostPort ..."

        $project = Join-Path $RepoRoot 'src/CommerceCore.Api'
        Invoke-WithProcessConnectionString -ConnectionString $connectionString -Action {
            & dotnet ef database update --context AppDbContext --project $project --startup-project $project
            if ($LASTEXITCODE -ne 0) {
                throw "dotnet ef database update failed with exit code $LASTEXITCODE."
            }
        }

        Write-Host 'Verifying that the migrations were recorded inside the container...'

        $verifyQuery = 'SET NOCOUNT ON; SELECT COUNT(*) FROM CommerceCore.dbo.__EFMigrationsHistory;'
        $applied = $verifyQuery | & docker compose --profile core exec -T sqlserver bash -c '/opt/mssql-tools18/bin/sqlcmd -S tcp:127.0.0.1,1433 -U sa -P "$MSSQL_SA_PASSWORD" -C -b -h -1 -W -i /dev/stdin'
        if ($LASTEXITCODE -ne 0) {
            throw 'Could not verify the migrations inside the container.'
        }

        # Compare the recorded migration count with the migration files on disk.
        # A mismatch means the database has pending migrations (or the history
        # contains a migration that no longer exists), so fail instead of
        # reporting a partly migrated database as success.
        $migrationDirectory = Join-Path $project 'Data/Migrations'
        $expectedMigrations = @(Get-ChildItem -Path $migrationDirectory -Filter '*.cs' |
            Where-Object { $_.Name -notlike '*.Designer.cs' -and $_.Name -notlike '*ModelSnapshot.cs' }).Count

        $appliedCount = 0
        $numericLine = @($applied | Where-Object { $_ -match '^\s*\d+\s*$' } | Select-Object -Last 1)
        if ($numericLine.Count -eq 1) {
            $appliedCount = [int]$numericLine[0].Trim()
        }

        if ($appliedCount -ne $expectedMigrations) {
            throw "Migration verification failed: $appliedCount migration(s) recorded in the database, $expectedMigrations migration file(s) on disk. The database may have pending migrations."
        }

        Write-Host "Migrations recorded in the container database: $appliedCount (matches $expectedMigrations migration file(s))."
    }
    finally {
        Pop-Location
    }
}

if (-not $script:IsDotSourced) {
    $repoRoot = Split-Path -Parent $PSScriptRoot
    if (-not $EnvFile) {
        $EnvFile = Join-Path $repoRoot '.env'
    }
    Invoke-DockerMigrations -RepoRoot $repoRoot -EnvFile $EnvFile
}
