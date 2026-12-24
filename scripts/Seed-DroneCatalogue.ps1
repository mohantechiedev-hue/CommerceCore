<#
.SYNOPSIS
    Idempotent seeding script for the CommerceCore Drone & Electronics catalogue.
    Reads catalogue/drone-electronics-catalogue.json and creates categories/products via the Admin API.
    Skips existing categories (by name) and products (by SKU). Only uploads images when licensing permits.

.PARAMETER BaseUrl
    Base URL of the CommerceCore API (default: https://localhost).

.PARAMETER AdminEmail
    Admin email for authentication (reads from .env ADMIN_BOOTSTRAP_EMAIL if not provided).

.PARAMETER AdminPassword
    Admin password for authentication (reads from .env ADMIN_BOOTSTRAP_PASSWORD if not provided).

.PARAMETER ManifestPath
    Path to the catalogue manifest JSON (default: ./catalogue/drone-electronics-catalogue.json).

.PARAMETER DryRun
    If set, prints actions without making API calls.

.EXAMPLE
    .\scripts\Seed-DroneCatalogue.ps1

.EXAMPLE
    .\scripts\Seed-DroneCatalogue.ps1 -BaseUrl "https://api.example.com" -DryRun
#>

[CmdletBinding()]
param(
    [Parameter()]
    [string]$BaseUrl = "https://localhost",

    [Parameter()]
    [string]$AdminEmail,

    [Parameter()]
    [string]$AdminPassword,

    [Parameter()]
    [string]$ManifestPath = "catalogue/drone-electronics-catalogue.json",

    [Parameter()]
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

# Bypass SSL certificate validation for self-signed certs (localhost/Caddy)
add-type @"
    using System.Net;
    using System.Security.Cryptography.X509Certificates;
    public class TrustAllCerts : ICertificatePolicy {
        public bool CheckValidationResult(ServicePoint srvPoint, X509Certificate certificate, WebRequest request, int certificateProblem) {
            return true;
        }
    }
"@
[System.Net.ServicePointManager]::CertificatePolicy = New-Object TrustAllCerts
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

# --- Helpers ---------------------------------------------------------------

function Write-Log {
    param([string]$Message, [string]$Level = "INFO")
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Write-Host "[$timestamp] [$Level] $Message"
}

function Read-EnvFile {
    param([string]$Path = ".env")
    $envVars = @{}
    if (Test-Path $Path) {
        Get-Content $Path | ForEach-Object {
            if ($_ -match '^\s*([^#=]+)\s*=\s*(.*)$') {
                $key = $matches[1].Trim()
                $value = $matches[2].Trim()
                # Remove surrounding quotes if present
                if ($value -match '^"(.*)"$' -or $value -match "^'(.*)'$") {
                    $value = $matches[1]
                }
                $envVars[$key] = $value
            }
        }
    }
    return $envVars
}

function Get-AuthToken {
    param([string]$BaseUrl, [string]$Email, [string]$Password)
    $body = @{ email = $Email; password = $Password } | ConvertTo-Json -Depth 3
    try {
        $response = Invoke-RestMethod -Method Post -Uri "$BaseUrl/api/v1/auth/login" `
            -ContentType "application/json" -Body $body
        return $response.accessToken
    } catch {
        Write-Log "Authentication failed: $($_.Exception.Message)" "ERROR"
        if ($_.Exception.Response) {
            $stream = $_.Exception.Response.GetResponseStream()
            $reader = New-Object System.IO.StreamReader($stream)
            $errBody = $reader.ReadToEnd()
            Write-Log "Response: $errBody" "ERROR"
        }
        throw
    }
}

function Api-Get {
    param([string]$Url, [string]$Token)
    $headers = @{ Authorization = "Bearer $Token" }
    try {
        return Invoke-RestMethod -Method Get -Uri $Url -Headers $headers
    } catch {
        Write-Log "GET $Url failed: $($_.Exception.Message)" "ERROR"
        throw
    }
}

function Api-Post {
    param([string]$Url, [string]$Token, [object]$Body, [switch]$Form)
    $headers = @{ Authorization = "Bearer $Token" }
    try {
        if ($Form) {
            return Invoke-RestMethod -Method Post -Uri $Url -Headers $headers -Form $Body
        } else {
            # Use JavaScriptSerializer (available in .NET Framework) for proper JSON escaping
            add-type -AssemblyName System.Web.Extensions
            $serializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
            $serializer.MaxJsonLength = 2147483647
            $json = $serializer.Serialize($Body)
            return Invoke-RestMethod -Method Post -Uri $Url -Headers $headers `
                -ContentType "application/json" -Body $json
        }
    } catch {
        Write-Log "POST $Url failed: $($_.Exception.Message)" "ERROR"
        if ($_.Exception.Response) {
            $stream = $_.Exception.Response.GetResponseStream()
            $reader = New-Object System.IO.StreamReader($stream)
            $errBody = $reader.ReadToEnd()
            Write-Log "Response: $errBody" "ERROR"
        }
        throw
    }
}

function Api-Post-Raw {
    param([string]$Url, [string]$Token, [string]$Json)
    $headers = @{ Authorization = "Bearer $Token" }
    try {
        return Invoke-RestMethod -Method Post -Uri $Url -Headers $headers `
            -ContentType "application/json" -Body $Json
    } catch {
        Write-Log "POST $Url failed: $($_.Exception.Message)" "ERROR"
        if ($_.Exception.Response) {
            $stream = $_.Exception.Response.GetResponseStream()
            $reader = New-Object System.IO.StreamReader($stream)
            $errBody = $reader.ReadToEnd()
            Write-Log "Response: $errBody" "ERROR"
        }
        throw
    }
}

function Api-Put {
    param([string]$Url, [string]$Token, [object]$Body)
    $headers = @{ Authorization = "Bearer $Token" }
    try {
        $json = $Body | ConvertTo-Json -Depth 5
        return Invoke-RestMethod -Method Put -Uri $Url -Headers $headers `
            -ContentType "application/json" -Body $json
    } catch {
        Write-Log "PUT $Url failed: $($_.Exception.Message)" "ERROR"
        throw
    }
}

# --- Main ------------------------------------------------------------------

Write-Log "=== CommerceCore Drone Catalogue Seeding Started ==="
Write-Log "Base URL: $BaseUrl"
Write-Log "Manifest: $ManifestPath"
if ($DryRun) { Write-Log "DRY RUN MODE - no changes will be made" "WARN" }

# Load .env for credentials
$envVars = Read-EnvFile ".env"
$email = if ($AdminEmail) { $AdminEmail } else { $envVars["ADMIN_BOOTSTRAP_EMAIL"] }
$password = if ($AdminPassword) { $AdminPassword } else { $envVars["ADMIN_BOOTSTRAP_PASSWORD"] }

if (-not $email -or -not $password) {
    Write-Log "Admin credentials not found. Set ADMIN_BOOTSTRAP_EMAIL/PASSWORD in .env or pass -AdminEmail/-AdminPassword." "ERROR"
    exit 1
}

Write-Log "Authenticating as $email..."
$token = Get-AuthToken -BaseUrl $BaseUrl -Email $email -Password $password
Write-Log "Authentication successful."

# Load manifest
if (-not (Test-Path $ManifestPath)) {
    Write-Log "Manifest not found at $ManifestPath" "ERROR"
    exit 1
}
$manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
$totalProducts = 0
foreach ($c in $manifest.categories) { $totalProducts += $c.products.Count }
Write-Log "Manifest loaded: $($manifest.categories.Count) categories, $totalProducts total products"

# Fetch existing categories (public endpoint returns active only)
Write-Log "Fetching existing categories..."
$existingCats = Api-Get -Url "$BaseUrl/api/v1/categories" -Token $token
$catNameToId = @{}
foreach ($c in $existingCats) {
    $catNameToId[$c.name.ToLower()] = $c.id
}
Write-Log "Found $($existingCats.Count) existing categories."

# Fetch existing products (admin endpoint) to check SKUs - handles pagination
Write-Log "Fetching existing products..."
$existingSkus = @{}
$page = 1
$pageSize = 500
do {
    Write-Log "Fetching existing products (page $page)..."
    $existingProds = Api-Get -Url "$BaseUrl/api/v1/products/admin?pageSize=$pageSize&page=$page&isActive=" -Token $token
    foreach ($p in $existingProds.Items) {
        $existingSkus[$p.sku.ToUpper()] = $p.id
    }
    $page++
} while ($page -le $existingProds.TotalPages)
Write-Log "Found $($existingSkus.Count) existing products (total: $($existingProds.TotalCount))."

# Stats
$catsCreated = 0
$catsSkipped = 0
$prodsCreated = 0
$prodsSkipped = 0
$imagesUploaded = 0

# Process each category
foreach ($catData in $manifest.categories) {
    $catName = $catData.name
    $catKey = $catName.ToLower()

    # Create or get category
    $categoryId = $null
    if ($catNameToId.ContainsKey($catKey)) {
        $categoryId = $catNameToId[$catKey]
        Write-Log "Category '$catName' exists (ID: $categoryId) -- skipping creation."
        $catsSkipped++
    } else {
        if ($DryRun) {
            Write-Log "[DRY RUN] Would create category: $catName"
            $categoryId = -1
        } else {
            Write-Log "Creating category: $catName"
            $catBody = @{
                name = $catName
                description = $catData.description
            }
            $created = Api-Post -Url "$BaseUrl/api/v1/categories" -Token $token -Body $catBody
            $categoryId = $created.id
            $catNameToId[$catKey] = $categoryId
            Write-Log "Created category '$catName' with ID $categoryId"
            $catsCreated++
        }
    }

    # Process products in this category
    foreach ($prodData in $catData.products) {
        $skuUpper = $prodData.sku.ToUpper()
        if ($existingSkus.ContainsKey($skuUpper)) {
            Write-Log "Product SKU '$skuUpper' exists (ID: $($existingSkus[$skuUpper])) -- skipping."
            $prodsSkipped++
            continue
        }

        # Build description with embedded metadata (newlines will be JSON-escaped by serializer)
        $descLines = @()
        if ($prodData.brand) { $descLines += "Brand: $($prodData.brand)" }
        if ($prodData.model) { $descLines += "Model: $($prodData.model)" }
        if ($prodData.subcategory) { $descLines += "Subcategory: $($prodData.subcategory)" }
        if ($prodData.summary) { $descLines += "Summary: $($prodData.summary)" }
        if ($prodData.specs) {
            $specStr = ($prodData.specs | ForEach-Object { "$($_.label): $($_.value)" }) -join " | "
            $descLines += "Specs: $specStr"
        }
        if ($prodData.sourceUrl) { $descLines += "Source: $($prodData.sourceUrl)" }
        $descLines += "Stock note: Demo stock quantity (not live inventory)."
        $fullDescription = $descLines -join "`n"

        # Use ConvertTo-Json with -Compress for proper escaping
        $prodBody = @{
            name        = $prodData.name
            description = $fullDescription
            sku         = $prodData.sku
            price       = $prodData.price
            stockQuantity = $prodData.stockQuantity
            categoryId  = $categoryId
        }

        if ($DryRun) {
            Write-Log "[DRY RUN] Would create product: $($prodData.name) (SKU: $($prodData.sku)) in category $categoryId"
            $prodsCreated++
        } else {
            Write-Log "Creating product: $($prodData.name) (SKU: $($prodData.sku))"
            $jsonBody = $prodBody | ConvertTo-Json -Compress -Depth 5
            $createdProd = Api-Post-Raw -Url "$BaseUrl/api/v1/products" -Token $token -Json $jsonBody
            $prodId = $createdProd.id
            $existingSkus[$skuUpper] = $prodId
            Write-Log "Created product ID $prodId"

            # Note: Image upload skipped in this version because licensing is mostly unconfirmed.
            # When licensing is confirmed, download image locally and use:
            # $imagePath = "path/to/local/image.jpg"
            # $form = @{ file = Get-Item $imagePath }
            # Api-Post -Url "$BaseUrl/api/v1/products/$prodId/image" -Token $token -Body $form -Form
            # $imagesUploaded++

            $prodsCreated++
        }
    }
}

# Summary
Write-Log "=== Seeding Complete ==="
Write-Log "Categories: $catsCreated created, $catsSkipped skipped"
Write-Log "Products:   $prodsCreated created, $prodsSkipped skipped"
Write-Log "Images:     $imagesUploaded uploaded (licensing-gated)"
if ($DryRun) { Write-Log "DRY RUN - no actual changes made." "WARN" }