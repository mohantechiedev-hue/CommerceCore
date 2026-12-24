#requires -Version 5.1
<#
.SYNOPSIS
    Dependency-free tests for scripts/Apply-DockerMigrations.ps1.

.DESCRIPTION
    Dot-sources the migration script (which only loads its functions when
    dot-sourced) and exercises:
      * .env parsing (quoted, unquoted, comments, export, CRLF, malformed),
      * secret-safe error messages,
      * connection string construction with special-character passwords,
      * process environment-variable restoration after success and failure.

    No value from a .env file or connection string is printed. Only test names
    and PASS/FAIL are written to the console.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\tests\Apply-DockerMigrations.Tests.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot '..\Apply-DockerMigrations.ps1')

$script:Passed = 0
$script:Failed = 0
$script:FailedNames = New-Object System.Collections.Generic.List[string]
$script:TempFiles = New-Object System.Collections.Generic.List[string]

function Assert-True {
    param(
        [bool]$Condition,
        [string]$Name
    )

    if ($Condition) {
        $script:Passed++
        Write-Host "PASS  $Name"
    }
    else {
        $script:Failed++
        [void]$script:FailedNames.Add($Name)
        Write-Host "FAIL  $Name"
    }
}

function Assert-Throws {
    param(
        [scriptblock]$Action,
        [string]$Name
    )

    $threw = $false
    try {
        & $Action
    }
    catch {
        # The exception text is deliberately not printed: it must remain
        # secret-safe, and these tests only care that a failure occurred.
        $threw = $true
    }

    Assert-True -Condition $threw -Name $Name
}

function New-TestEnvFile {
    param(
        [string[]]$Lines,
        [switch]$UseCrlf
    )

    $path = Join-Path $env:TEMP ('cc-env-test-' + [guid]::NewGuid().ToString('N') + '.env')
    $newLine = "`n"
    if ($UseCrlf) { $newLine = "`r`n" }

    $text = ($Lines -join $newLine)
    [System.IO.File]::WriteAllText($path, $text, (New-Object System.Text.UTF8Encoding($false)))
    [void]$script:TempFiles.Add($path)
    return $path
}

function Get-ErrorMessage {
    param([scriptblock]$Action)

    try {
        & $Action
        return ''
    }
    catch {
        return $_.Exception.Message
    }
}

$originalConnectionVariable = [Environment]::GetEnvironmentVariable('ConnectionStrings__DefaultConnection', [EnvironmentVariableTarget]::Process)

try {
    # -----------------------------------------------------------------------
    # 1. .env parsing: supported syntax
    # -----------------------------------------------------------------------

    $file = New-TestEnvFile @('A=hello')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['A'] -ceq 'hello') -Name 'unquoted value'

    $file = New-TestEnvFile @('A=hello # trailing comment')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['A'] -ceq 'hello') -Name 'unquoted value with inline comment'

    $file = New-TestEnvFile @('A=ab#cd')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['A'] -ceq 'ab#cd') -Name 'hash without preceding whitespace stays literal'

    $file = New-TestEnvFile @("P='a;b#c `$d e'")
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['P'] -ceq 'a;b#c $d e') -Name 'single quotes keep special characters literal'

    $file = New-TestEnvFile @("P='it\'s ok'")
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['P'] -ceq "it's ok") -Name 'single quotes support escaped quote'

    $file = New-TestEnvFile @("P='  keep spaces  '")
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['P'] -ceq '  keep spaces  ') -Name 'single quotes preserve leading and trailing spaces'

    $file = New-TestEnvFile @('P="a\tb\"c\\d"')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['P'] -ceq "a`tb`"c\d") -Name 'double quotes support escapes'

    $file = New-TestEnvFile @('export A=1')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['A'] -ceq '1') -Name 'export prefix is accepted'

    $file = New-TestEnvFile @('A=')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['A'] -ceq '') -Name 'empty value is accepted'

    $file = New-TestEnvFile @('A=first', 'A=second')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['A'] -ceq 'second') -Name 'duplicate key: last value wins'

    $file = New-TestEnvFile @('# comment', '', 'A=one # note', 'B=two') -UseCrlf
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed.Count -eq 2 -and $parsed['A'] -ceq 'one' -and $parsed['B'] -ceq 'two') -Name 'CRLF, comments and blank lines'

    $file = New-TestEnvFile @('A = spaced ')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ($parsed['A'] -ceq 'spaced') -Name 'whitespace around key and value is trimmed'

    # -----------------------------------------------------------------------
    # 2. .env parsing: malformed input and secret-safe errors
    # -----------------------------------------------------------------------

    $file = New-TestEnvFile @('JUSTAKEY')
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'line without = is rejected'

    $file = New-TestEnvFile @('1BAD=1')
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'invalid variable name is rejected'

    $file = New-TestEnvFile @("A='unterminated")
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'unterminated single quote is rejected'

    $file = New-TestEnvFile @('A="unterminated')
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'unterminated double quote is rejected'

    $file = New-TestEnvFile @('A="x" junk')
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'text after closing quote is rejected'

    $file = New-TestEnvFile @('A=ab$cd')
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'dollar in unquoted value is rejected'

    $file = New-TestEnvFile @('A="ab$cd"')
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'dollar in double-quoted value is rejected'

    $file = New-TestEnvFile @('A="bad\q"')
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'unknown escape sequence is rejected'

    $file = New-TestEnvFile @('A=a"b"')
    Assert-Throws -Action { Read-DotEnv -Path $file } -Name 'quotes inside unquoted value are rejected'

    Assert-Throws -Action { Read-DotEnv -Path (Join-Path $env:TEMP 'cc-definitely-missing.env') } -Name 'missing .env file is rejected'

    $marker = 'NeverPrintMe_9f3a'
    $file = New-TestEnvFile @("P='$marker")
    $message = Get-ErrorMessage -Action { Read-DotEnv -Path $file }
    Assert-True -Condition ($message -ne '' -and $message -notlike "*$marker*") -Name 'parse error does not include the value'

    $marker = 'NeverPrintMe_7c1b'
    $file = New-TestEnvFile @("P=$marker" + '$')
    $message = Get-ErrorMessage -Action { Read-DotEnv -Path $file }
    Assert-True -Condition ($message -ne '' -and $message -notlike "*$marker*") -Name 'interpolation error does not include the value'

    # -----------------------------------------------------------------------
    # 3. Settings helpers
    # -----------------------------------------------------------------------

    $file = New-TestEnvFile @('SQLSERVER_HOST_PORT=14330')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ((Get-DotEnvPort -Settings $parsed -Name 'SQLSERVER_HOST_PORT') -eq 14330) -Name 'numeric port is accepted'

    $file = New-TestEnvFile @("SQLSERVER_HOST_PORT='14331'")
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ((Get-DotEnvPort -Settings $parsed -Name 'SQLSERVER_HOST_PORT') -eq 14331) -Name 'quoted numeric port is accepted'

    $file = New-TestEnvFile @('A=1')
    $parsed = Read-DotEnv -Path $file
    Assert-True -Condition ((Get-DotEnvPort -Settings $parsed -Name 'MISSING' -Default 1433) -eq 1433) -Name 'missing port falls back to the default'

    $file = New-TestEnvFile @('SQLSERVER_HOST_PORT=abc')
    $parsed = Read-DotEnv -Path $file
    Assert-Throws -Action { Get-DotEnvPort -Settings $parsed -Name 'SQLSERVER_HOST_PORT' } -Name 'non-numeric port is rejected'

    $file = New-TestEnvFile @('SQLSERVER_HOST_PORT=70000')
    $parsed = Read-DotEnv -Path $file
    Assert-Throws -Action { Get-DotEnvPort -Settings $parsed -Name 'SQLSERVER_HOST_PORT' } -Name 'out-of-range port is rejected'

    $file = New-TestEnvFile @('OTHER=1')
    $parsed = Read-DotEnv -Path $file
    Assert-Throws -Action { Get-DotEnvSetting -Settings $parsed -Name 'MSSQL_SA_PASSWORD' -Required } -Name 'missing required setting is rejected'

    $file = New-TestEnvFile @('MSSQL_SA_PASSWORD=')
    $parsed = Read-DotEnv -Path $file
    Assert-Throws -Action { Get-DotEnvSetting -Settings $parsed -Name 'MSSQL_SA_PASSWORD' -Required } -Name 'empty required setting is rejected'

    # -----------------------------------------------------------------------
    # 4. Connection string construction
    # -----------------------------------------------------------------------

    function Test-ConnectionString {
        param(
            [string]$Password,
            [string]$Name
        )

        $connectionString = New-SqlServerConnectionString -Server 'localhost' -Port 1455 -Password $Password
        $reparsed = New-Object System.Data.SqlClient.SqlConnectionStringBuilder $connectionString

        $ok = ($reparsed['Password'] -ceq $Password) -and
              ($reparsed['Data Source'] -ceq 'localhost,1455') -and
              ($reparsed['Initial Catalog'] -ceq 'CommerceCore') -and
              ($reparsed['User ID'] -ceq 'sa') -and
              ([string]$reparsed['Encrypt'] -eq 'True') -and
              ([string]$reparsed['TrustServerCertificate'] -eq 'True') -and
              ([int]$reparsed['Connect Timeout'] -eq 60)

        Assert-True -Condition $ok -Name $Name
    }

    Test-ConnectionString -Password 'simple-password' -Name 'connection string: simple password round-trips'
    Test-ConnectionString -Password 'p;w=d' -Name 'connection string: semicolon and equals round-trip'
    Test-ConnectionString -Password 'a"b''c' -Name 'connection string: quotes round-trip'
    Test-ConnectionString -Password '{brace} space #hash = eq; semi' -Name 'connection string: braces, spaces, hash and semicolon round-trip'
    Test-ConnectionString -Password 'semi;colon;everywhere;' -Name 'connection string: trailing separators round-trip'

    Assert-Throws -Action { New-SqlServerConnectionString -Server 'localhost' -Port 0 -Password 'x' } -Name 'connection string: port 0 is rejected'
    Assert-Throws -Action { New-SqlServerConnectionString -Server 'localhost' -Port 70000 -Password 'x' } -Name 'connection string: port 70000 is rejected'

    $message = Get-ErrorMessage -Action { New-SqlServerConnectionString -Server 'localhost' -Password 'NeverPrintMe_a1b2' -Port 0 }
    Assert-True -Condition ($message -ne '' -and $message -notlike '*NeverPrintMe_a1b2*') -Name 'connection string error does not include the password'

    # -----------------------------------------------------------------------
    # 5. Environment-variable restoration
    # -----------------------------------------------------------------------

    $variableName = 'ConnectionStrings__DefaultConnection'

    [Environment]::SetEnvironmentVariable($variableName, 'previous-value', [EnvironmentVariableTarget]::Process)
    $script:observedDuringAction = $null
    Invoke-WithProcessConnectionString -ConnectionString 'temporary-value' -Action {
        $script:observedDuringAction = $env:ConnectionStrings__DefaultConnection
    }
    Assert-True -Condition ($script:observedDuringAction -ceq 'temporary-value') -Name 'temporary value is visible inside the action'
    Assert-True -Condition (([Environment]::GetEnvironmentVariable($variableName, [EnvironmentVariableTarget]::Process)) -ceq 'previous-value') -Name 'previous value restored after success'

    [Environment]::SetEnvironmentVariable($variableName, $null, [EnvironmentVariableTarget]::Process)
    Invoke-WithProcessConnectionString -ConnectionString 'temporary-value' -Action { }
    Assert-True -Condition ($null -eq [Environment]::GetEnvironmentVariable($variableName, [EnvironmentVariableTarget]::Process)) -Name 'variable stays absent after success when it did not exist'

    [Environment]::SetEnvironmentVariable($variableName, 'previous-value', [EnvironmentVariableTarget]::Process)
    Assert-Throws -Action {
        Invoke-WithProcessConnectionString -ConnectionString 'temporary-value' -Action { throw 'simulated failure' }
    } -Name 'action failure propagates'
    Assert-True -Condition (([Environment]::GetEnvironmentVariable($variableName, [EnvironmentVariableTarget]::Process)) -ceq 'previous-value') -Name 'previous value restored after failure'

    [Environment]::SetEnvironmentVariable($variableName, $null, [EnvironmentVariableTarget]::Process)
    Assert-Throws -Action {
        Invoke-WithProcessConnectionString -ConnectionString 'temporary-value' -Action { throw 'simulated failure' }
    } -Name 'action failure propagates when no previous value existed'
    Assert-True -Condition ($null -eq [Environment]::GetEnvironmentVariable($variableName, [EnvironmentVariableTarget]::Process)) -Name 'variable stays absent after failure when it did not exist'
}
finally {
    [Environment]::SetEnvironmentVariable('ConnectionStrings__DefaultConnection', $originalConnectionVariable, [EnvironmentVariableTarget]::Process)

    foreach ($path in $script:TempFiles) {
        Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    }
}

Write-Host ''
Write-Host ("Passed: {0}  Failed: {1}" -f $script:Passed, $script:Failed)

if ($script:Failed -gt 0) {
    Write-Host 'Failed tests:'
    foreach ($name in $script:FailedNames) {
        Write-Host "  - $name"
    }
    exit 1
}

exit 0
