param(
    [Parameter(Position = 0)]
    [string]$Repository = "."
)

$ErrorActionPreference = "Stop"
$Root = (Resolve-Path -LiteralPath $Repository).Path
$TsxPath = Join-Path $Root "src\app\WorkspaceStudio.tsx"
$CssPath = Join-Path $Root "styles.css"

if (-not (Test-Path -LiteralPath $TsxPath -PathType Leaf) -or -not (Test-Path -LiteralPath $CssPath -PathType Leaf)) {
    throw "Could not find src\app\WorkspaceStudio.tsx and styles.css under $Root"
}

$Utf8NoBom = New-Object System.Text.UTF8Encoding -ArgumentList $false
$TsxOriginal = [System.IO.File]::ReadAllText($TsxPath, [System.Text.Encoding]::UTF8)
$CssOriginal = [System.IO.File]::ReadAllText($CssPath, [System.Text.Encoding]::UTF8)
$NewLine = if ($TsxOriginal.Contains("`r`n")) { "`r`n" } else { "`n" }

# Match only the direct style assignment used by the four favicon error handlers.
# This is intentionally independent of the surrounding JSX formatting.
$Pattern = 'event\.currentTarget\.style\.display\s*=\s*["'']none["''];'
$StyleMatches = [regex]::Matches($TsxOriginal, $Pattern)
$MatchCount = $StyleMatches.Count
if ($MatchCount -ne 4) {
    throw "Expected exactly 4 favicon style assignments in WorkspaceStudio.tsx, but found $MatchCount. No files were changed. Check that this is the Achernus 2.0.0 source tree."
}

$Tsx = [regex]::Replace(
    $TsxOriginal,
    $Pattern,
    'event.currentTarget.classList.add("is-favicon-hidden");'
)

$CssRule = 'img.is-favicon-hidden { display: none !important; }'
if ($CssOriginal -match '(?m)^\s*img\.is-favicon-hidden\s*\{') {
    throw "The favicon fix CSS rule already exists in styles.css. No files were changed."
}
$Css = $CssOriginal.TrimEnd("`r", "`n") + $NewLine + $CssRule + $NewLine

# Prepare both temporary files before touching the originals.
$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$TsxBackup = "$TsxPath.before-favicon-lint-fix-$Stamp"
$CssBackup = "$CssPath.before-favicon-lint-fix-$Stamp"
$TsxTemp = "$TsxPath.favicon-lint-fix.tmp"
$CssTemp = "$CssPath.favicon-lint-fix.tmp"

if ((Test-Path -LiteralPath $TsxBackup) -or (Test-Path -LiteralPath $CssBackup) -or
    (Test-Path -LiteralPath $TsxTemp) -or (Test-Path -LiteralPath $CssTemp)) {
    throw "A backup or temporary file with this name already exists. Review it before retrying. No files were changed."
}

try {
    [System.IO.File]::WriteAllText($TsxTemp, $Tsx, $Utf8NoBom)
    [System.IO.File]::WriteAllText($CssTemp, $Css, $Utf8NoBom)

    # Back up both originals before replacing either file.
    [System.IO.File]::Copy($TsxPath, $TsxBackup)
    [System.IO.File]::Copy($CssPath, $CssBackup)

    [System.IO.File]::Copy($TsxTemp, $TsxPath, $true)
    [System.IO.File]::Copy($CssTemp, $CssPath, $true)
}
finally {
    if (Test-Path -LiteralPath $TsxTemp) { Remove-Item -LiteralPath $TsxTemp -Force }
    if (Test-Path -LiteralPath $CssTemp) { Remove-Item -LiteralPath $CssTemp -Force }
}

Write-Host "Applied successfully: replaced $MatchCount direct favicon style assignments with CSS classes." -ForegroundColor Green
Write-Host "Updated files:" -ForegroundColor Cyan
Write-Host " - $TsxPath"
Write-Host " - $CssPath"
Write-Host "Backups created:" -ForegroundColor Cyan
Write-Host " - $TsxBackup"
Write-Host " - $CssBackup"
Write-Host "Next: run npm test and npm run build, then rerun the Obsidian plugin review." -ForegroundColor Yellow
