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

$TsxBackup = "$TsxPath.before-favicon-lint-fix"
$CssBackup = "$CssPath.before-favicon-lint-fix"
if ((Test-Path -LiteralPath $TsxBackup) -or (Test-Path -LiteralPath $CssBackup)) {
    throw "A backup from an earlier run already exists. Review or rename these files before retrying:`n$TsxBackup`n$CssBackup"
}

function Replace-Once([string]$Text, [string]$Old, [string]$New, [string]$Label) {
    $first = $Text.IndexOf($Old, [System.StringComparison]::Ordinal)
    if ($first -lt 0) { throw "Expected source snippet not found: $Label" }
    $last = $Text.LastIndexOf($Old, [System.StringComparison]::Ordinal)
    if ($first -ne $last) { throw "Expected exactly one occurrence of '$Label'; found multiple." }
    return $Text.Substring(0, $first) + $New + $Text.Substring($first + $Old.Length)
}

$Utf8NoBom = New-Object System.Text.UTF8Encoding -ArgumentList $false
$TsxOriginal = [System.IO.File]::ReadAllText($TsxPath, [System.Text.Encoding]::UTF8)
$CssOriginal = [System.IO.File]::ReadAllText($CssPath, [System.Text.Encoding]::UTF8)
$NewLine = if ($TsxOriginal.Contains("`r`n")) { "`r`n" } else { "`n" }

# Normalize line endings while applying exact source checks, then restore the
# repository's original newline convention before writing.
$Tsx = $TsxOriginal.Replace("`r`n", "`n")
$Css = $CssOriginal.Replace("`r`n", "`n")

$Anchor = 'type BrowserSettingsSection = "general" | "appearance" | "tabs";' + "`n`n"
$Helper = @'
type BrowserSettingsSection = "general" | "appearance" | "tabs";

function markBrowserFaviconFailed(event: React.SyntheticEvent<HTMLImageElement>): void {
  event.currentTarget.parentElement?.classList.add("is-favicon-failed");
}

'@
$Helper = $Helper.TrimStart("`r", "`n")
$Tsx = Replace-Once $Tsx $Anchor $Helper "shared favicon handler insertion point"

$Old = '<span>{faviconUrl ? <img className="tw-browser-bookmark-favicon" src={faviconUrl} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }}/ > : "↗"}</span>'.Replace('/ >','/>')
$New = '<span className="tw-browser-bookmark-favicon-wrap">{faviconUrl ? <img className="tw-browser-bookmark-favicon" src={faviconUrl} alt="" onError={markBrowserFaviconFailed}/> : "↗"}</span>'
$Tsx = Replace-Once $Tsx $Old $New "bookmark favicon handler"

$Old = '<span className="tw-browser-tab-icon" data-favicon-failed="false">{browserTabIcons["web:" + tab.id] || (tab.faviconUrl && <img className="tw-browser-web-favicon" src={tab.faviconUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>)}</span>'
$New = '<span className="tw-browser-tab-icon">{browserTabIcons["web:" + tab.id] || (tab.faviconUrl && <img className="tw-browser-web-favicon" src={tab.faviconUrl} alt="" loading="lazy" onError={markBrowserFaviconFailed}/>)}</span>'
$Tsx = Replace-Once $Tsx $Old $New "web-tab favicon handler"

$Old = '<span className="tw-browser-web-meta-favicon" data-favicon-failed="false">{selectedWebTab.faviconUrl && <img src={selectedWebTab.faviconUrl} alt="" onError={(event) => { event.currentTarget.style.display = "none"; event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>}</span>'
$New = '<span className="tw-browser-web-meta-favicon">{selectedWebTab.faviconUrl && <img src={selectedWebTab.faviconUrl} alt="" onError={markBrowserFaviconFailed}/>}</span>'
$Tsx = Replace-Once $Tsx $Old $New "web-view favicon handler"

$Old = '<span className="tw-browser-history-favicon" data-favicon-failed="false">{entry.faviconUrl && <img src={entry.faviconUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>}</span>'
$New = '<span className="tw-browser-history-favicon">{entry.faviconUrl && <img src={entry.faviconUrl} alt="" loading="lazy" onError={markBrowserFaviconFailed}/>}</span>'
$Tsx = Replace-Once $Tsx $Old $New "history favicon handler"

$Old = '.tw-browser-bookmark-favicon { width: 16px; height: 16px; object-fit: contain; }'
$New = @'
.tw-browser-bookmark-favicon-wrap { width: 16px; height: 16px; display: grid; place-items: center; }
.tw-browser-bookmark-favicon { width: 16px; height: 16px; object-fit: contain; }
.tw-browser-bookmark-favicon-wrap.is-favicon-failed::after { content: "↗"; color: var(--tw-text-dim); font-size: 11px; }
'@
$New = $New.TrimStart("`r", "`n").TrimEnd("`r", "`n")
$Css = Replace-Once $Css $Old $New "bookmark favicon CSS"
$Css = Replace-Once $Css '.tw-browser-tab-icon[data-favicon-failed="true"]::after' '.tw-browser-tab-icon.is-favicon-failed::after' "tab favicon fallback selector"
$Css = Replace-Once $Css '.tw-browser-web-meta-favicon[data-favicon-failed="true"]::after' '.tw-browser-web-meta-favicon.is-favicon-failed::after' "web-view favicon fallback selector"
$Css = Replace-Once $Css '.tw-browser-history-favicon[data-favicon-failed="true"]::after' '.tw-browser-history-favicon.is-favicon-failed::after' "history favicon fallback selector"

$Old = '.tw-browser-history-favicon.is-favicon-failed::after { content: "◎"; font-size: 12px; }'
$New = @'
.tw-browser-history-favicon.is-favicon-failed::after { content: "◎"; font-size: 12px; }
.tw-browser-bookmark-favicon-wrap.is-favicon-failed img,
.tw-browser-tab-icon.is-favicon-failed img,
.tw-browser-web-meta-favicon.is-favicon-failed img,
.tw-browser-history-favicon.is-favicon-failed img { display: none; }
'@
$New = $New.TrimStart("`r", "`n").TrimEnd("`r", "`n")
$Css = Replace-Once $Css $Old $New "failed-favicon image hiding CSS"

if ($NewLine -eq "`r`n") {
    $Tsx = $Tsx.Replace("`n", "`r`n")
    $Css = $Css.Replace("`n", "`r`n")
}

# Only write after all exact-match checks have passed.
[System.IO.File]::Copy($TsxPath, $TsxBackup)
[System.IO.File]::Copy($CssPath, $CssBackup)
[System.IO.File]::WriteAllText($TsxPath, $Tsx, $Utf8NoBom)
[System.IO.File]::WriteAllText($CssPath, $Css, $Utf8NoBom)

Write-Host "Applied successfully:" -ForegroundColor Green
Write-Host " - $TsxPath"
Write-Host " - $CssPath"
Write-Host "Backups created:" -ForegroundColor Cyan
Write-Host " - $TsxBackup"
Write-Host " - $CssBackup"
Write-Host "Next: run npm test and npm run build, then verify the favicon fallback states in Obsidian."
