param(
    [string]$ProjectRoot = "."
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path -LiteralPath $ProjectRoot).Path
$encoding = New-Object System.Text.UTF8Encoding($false)

function Read-ProjectFile {
    param([string]$RelativePath)
    $path = Join-Path $root $RelativePath
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "Required file not found: $RelativePath"
    }
    return [System.IO.File]::ReadAllText($path)
}

function Write-ProjectFile {
    param(
        [string]$RelativePath,
        [string]$Value
    )
    $path = Join-Path $root $RelativePath
    [System.IO.File]::WriteAllText($path, $Value, $encoding)
}

# Read all inputs and validate them before creating backups or changing files.
$manifestText = Read-ProjectFile "manifest.json"
$packageText = Read-ProjectFile "package.json"
$lockText = Read-ProjectFile "package-lock.json"
$readmeText = Read-ProjectFile "README.md"
$testText = Read-ProjectFile "tests/public-release-metadata.test.mjs"

$manifest = $manifestText | ConvertFrom-Json
$package = $packageText | ConvertFrom-Json
$lock = $lockText | ConvertFrom-Json

if ($manifest.version -ne "2.0.0") {
    throw "manifest.json must be at version 2.0.0 before this patch is applied. No files have been written."
}
if ($package.version -ne "2.0.0") {
    throw "package.json must be at version 2.0.0 before this patch is applied. No files have been written."
}
if ($lock.version -ne "2.0.0") {
    throw "package-lock.json must be at version 2.0.0 before this patch is applied. No files have been written."
}

$rootPackageProperty = $lock.packages.PSObject.Properties[""]
if ($null -eq $rootPackageProperty) {
    throw "package-lock.json does not contain the root packages entry. No files have been written."
}
if ($rootPackageProperty.Value.version -ne "2.0.0") {
    throw "The root package entry in package-lock.json is not at version 2.0.0. No files have been written."
}

$oldReleasePattern = "(?m)^Prepared source version: \*\*2\.0\.0\*\*.*$"
if ([regex]::Matches($readmeText, $oldReleasePattern).Count -ne 1) {
    throw "README.md does not contain exactly one expected 2.0.0 release-status line. No files have been written."
}

$oldVersionAssertion = 'assert.equal(manifest.version, "2.0.0");'
$oldTestTitle = 'public README identifies the 2.0.0 release candidate and its major integrations'
$oldReleaseAssertion = '  assert.match(readme, /GitHub Release is not published yet/);'
$oldGalleryAssertion = '  assert.match(readme, /Achernus 2\.0 screenshot gallery will be added manually/);'

foreach ($expected in @($oldVersionAssertion, $oldTestTitle, $oldReleaseAssertion, $oldGalleryAssertion)) {
    if (-not $testText.Contains($expected)) {
        throw "The metadata test does not match the expected 2.0.0 source. Missing: $expected. No files have been written."
    }
}

# Update parsed JSON objects, preserving all dependency and plugin metadata.
$manifest.version = "2.0.1"
$package.version = "2.0.1"
$lock.version = "2.0.1"
$rootPackageProperty.Value.version = "2.0.1"

$manifestOut = ConvertTo-Json -InputObject $manifest -Depth 100
$packageOut = ConvertTo-Json -InputObject $package -Depth 100
$lockOut = ConvertTo-Json -InputObject $lock -Depth 100

$newReleaseStatus = "Prepared source version: **2.0.1** (release candidate). This patch release follows Achernus 2.0.0 and includes Obsidian compatibility and code-quality fixes. The GitHub Release has not been published. Complete the final production build and manual Obsidian validation before tagging. The public screenshot gallery is maintained under ``screenshots/``. Back up your vault and Achernus workspace before installing a development build or upgrading."
$readmeOut = [regex]::Replace($readmeText, $oldReleasePattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($match) $newReleaseStatus }, 1)

$releaseHeading = "**Achernus 2.0 — The Integrated Workspace Environment**"
if (-not $readmeOut.Contains($releaseHeading)) {
    $readmeOut = $readmeOut.Replace("# Achernus", "# Achernus`r`n`r`n$releaseHeading")
}

$testOut = $testText.Replace($oldVersionAssertion, 'assert.equal(manifest.version, "2.0.1");')
$testOut = $testOut.Replace($oldTestTitle, "public README identifies the Achernus 2.0 line and its major integrations")
$testOut = $testOut.Replace($oldReleaseAssertion, "")
$testOut = $testOut.Replace($oldGalleryAssertion, "  assert.match(readme, /!\[[^\]]*\]\(screenshots\/[^)]+\.(?:png|jpe?g|webp|gif)\)/i);")

# Ensure the prepared files are internally aligned before writing.
if (($manifestOut | ConvertFrom-Json).version -ne "2.0.1") { throw "Manifest version validation failed." }
if (($packageOut | ConvertFrom-Json).version -ne "2.0.1") { throw "Package version validation failed." }
$checkLock = $lockOut | ConvertFrom-Json
if ($checkLock.version -ne "2.0.1" -or $checkLock.packages.PSObject.Properties[""].Value.version -ne "2.0.1") {
    throw "Package-lock version validation failed."
}
if (-not $readmeOut.Contains($releaseHeading)) { throw "README identity validation failed." }
if ($testOut.Contains($oldVersionAssertion) -or $testOut.Contains($oldTestTitle) -or $testOut.Contains($oldReleaseAssertion) -or $testOut.Contains($oldGalleryAssertion)) {
    throw "Obsolete metadata-test expectations remain."
}

$updates = @{
    "manifest.json" = $manifestOut + "`r`n"
    "package.json" = $packageOut + "`r`n"
    "package-lock.json" = $lockOut + "`r`n"
    "README.md" = $readmeOut
    "tests/public-release-metadata.test.mjs" = $testOut
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
foreach ($relativePath in $updates.Keys) {
    $path = Join-Path $root $relativePath
    Copy-Item -LiteralPath $path -Destination "$path.before-2.0.1-prep-$timestamp"
}
foreach ($relativePath in $updates.Keys) {
    Write-ProjectFile $relativePath $updates[$relativePath]
}

Write-Host "Prepared Achernus 2.0.1 metadata successfully." -ForegroundColor Green
Write-Host "Updated: manifest.json, package.json, package-lock.json, README.md, tests/public-release-metadata.test.mjs"
Write-Host "Timestamped backups were created before writing."
Write-Host "Next: npm.cmd run build"
Write-Host "No Git commit, tag, or GitHub Release was created."
