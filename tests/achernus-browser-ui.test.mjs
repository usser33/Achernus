import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Achernus Browser keeps saved pages, pins, and open tabs as separate concepts", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.match(app, /const \[openTabIds, setOpenTabIds\] = useState<string\[]>\(\[\]\)/);
  assert.match(app, /achernus\.browser\.pins\.v1/);
  assert.match(app, /aria-label="Pinned pages"/);
  assert.match(app, /aria-label="Open tabs"/);
  assert.match(app, /aria-label="Saved pages"/);
  assert.match(app, /const openTabs = openTabIds\.map/);
  assert.match(app, /const togglePin = \(id: string\)/);
  assert.match(app, /const closeTab = \(id: string\)/);
});

test("Achernus Browser starts without selecting a saved page and leaves the canvas blank without an open tab", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.match(app, /browserMode \? "" : rows\[0\]\?\.id \?\? ""/);
  assert.match(app, /!browserPanel && !loading && selectedDashboard && <>/);
  assert.doesNotMatch(app, /No internal page selected/);
});

test("Achernus Browser uses an unboxed vertical tab list and square pin shortcuts", async () => {
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(css, /\.tw-browser-quick-apps button \{[\s\S]*height: 46px;/);
  assert.match(css, /\.tw-browser-tab-open \{[^}]*border: 0;/);
  assert.match(css, /\.tw-browser-tab\.is-active \{[^}]*box-shadow: inset 2px 0 0 var\(--tw-accent-light\);/);
  assert.match(css, /\.tw-browser-viewport\.is-empty \{ padding: 0; overflow: hidden; \}/);
});

test("Achernus Browser settings have a Zen-style sidebar with three available sections and locked future sections", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(app, /browserPanel === "settings"/);
  assert.match(app, /tw-browser-settings-shell/);
  assert.match(app, /tw-browser-settings-sidebar/);
  assert.match(app, /tw-browser-settings-search/);
  assert.match(app, /id: "general", label: "General", glyph: "⚙", locked: false/);
  assert.match(app, /id: "appearance", label: "Appearance", glyph: "◐", locked: false/);
  assert.match(app, /id: "tabs", label: "Tabs", glyph: "▣", locked: false/);
  for (const id of ["containers","links","search","language","shortcuts","integrations","advanced","privacy","passwords","permissions","accessibility"]) {
    assert.ok(app.includes('id: "' + id + '"'));
  }
  assert.match(app, /disabled=\\{item\\.locked\\}/);
  assert.match(app, /aria-label="Locked">🔒<\\/span>/);
  assert.match(app, /browserSettingsSection === "appearance"/);
  assert.match(app, /browserSettingsSection === "tabs"/);
  assert.match(css, /\\.tw-browser-settings-shell \\{[\\s\\S]*grid-template-columns: 218px minmax\\(0,1fr\\)/);
  assert.match(css, /\\.tw-browser-settings-nav > button:disabled/);
});

test("Achernus Browser theme buttons persist the selected preset and update shared shell surfaces", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(app, /const selectBrowserTheme = \\(theme: BrowserTheme\\) =>/);
  assert.match(app, /setBrowserTheme\\(theme\\)/);
  assert.match(app, /localStorage\\.setItem\\("achernus\\.browser\\.theme\\.v1", theme\\)/);
  assert.match(app, /onClick=\\{\\(\\) => selectBrowserTheme\\(theme\\.id\\)\\}/);
  assert.match(app, /data-browser-theme=\\{browserTheme\\}/);
  assert.match(css, /\\.tw-browser-shell \\.tw-browser-rail,[\\s\\S]*background:var\\(--tw-sidebar\\) !important/);
  assert.match(css, /\\.tw-browser-shell \\.tw-browser-toolbar[\\s\\S]*background:var\\(--tw-surface-deep\\) !important/);
  assert.match(css, /\\.tw-browser-shell \\.tw-browser-quick-apps button,[\\s\\S]*background:var\\(--tw-surface-raised\\)/);
});

test("Achernus Browser tabs settings still control density and close-button behavior", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.match(app, /setTabDensity\\("compact"\\)/);
  assert.match(app, /setTabDensity\\("comfortable"\\)/);
  assert.match(app, /setShowTabCloseButtons\\(\\(value\\) => !value\\)/);
  assert.match(app, /achernus\\.browser\\.theme\\.v1/);
});

test("Achernus Browser exposes fictional plugin concepts without pretending to install extensions", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.match(app, /BROWSER_PLUGIN_CONCEPTS/);
  assert.match(app, /browserPanel === "plugins"/);
  assert.match(app, /Not executable plugins/);
  assert.match(app, /do not install code or modify Achernus modules/);
  assert.match(app, /setEnabledBrowserPlugins/);
  assert.match(app, /Enable preview/);
});

test("Achernus Browser fullscreen uses the Fullscreen API and can be exited", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(app, /shell\.requestFullscreen\(\)/);
  assert.match(app, /document\.exitFullscreen\(\)/);
  assert.match(app, /fullscreenchange/);
  assert.match(app, /Ctrl\+Shift\+F/);
  assert.match(app, /aria-label=\{isFullscreen \? "Exit fullscreen" : "Open fullscreen"\}/);
  assert.match(css, /\.tw-browser-shell:fullscreen/);
});

test("Achernus Browser utility panels remain usable with no page tab open and have internal routes", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.match(app, /selectedDashboard \|\| browserPanel \? "tw-browser-viewport" : "tw-browser-viewport is-empty"/);
  assert.match(app, /achernus:\/\/browser\/settings/);
  assert.match(app, /achernus:\/\/browser\/plugins/);
  assert.match(app, /achernus:\/\/browser\/history/);
  assert.match(app, /browserPanel === "history"/);
  assert.ok(app.includes("setAddressDraft(event.target.value); setError(null);"));
  assert.ok(app.includes('placeholder="Search or enter a web address"'));
  assert.match(app, /const isInternalRoute = \/\^achernus:|const isInternalRoute/);
  assert.match(app, /if \(isBrowserWebAddress\(rawAddress\)\)/);
  assert.match(app, /const internalAddress = isInternalRoute \? rawAddress/);
});


test("Achernus Browser follows the compact black reference geometry and quick-access rail", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(app, /tw-browser-quick-apps/);
  assert.match(app, /name: "Gmail", url: "https:\/\/mail\.google\.com\//);
  assert.match(app, /name: "YouTube", url: "https:\/\/www\.youtube\.com\//);
  assert.match(app, /aria-label=\{"Open " \+ item\.name\}/);
  assert.match(app, /Collapse sidebar/);
  assert.match(css, /grid-template-columns: 200px minmax\(0,1fr\)/);
  assert.match(css, /height:38px;[\s\S]*flex:0 0 38px/);
  assert.match(css, /max-width:636px/);
  assert.match(css, /\.tw-browser-web-meta \{ display:none; \}/);
  assert.match(css, /\.tw-browser-web-footnote \{ display:none; \}/);
});

test("Achernus Browser keeps New Tab above the open tab list", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.ok(app.indexOf('className="tw-browser-new-tab"') < app.indexOf('aria-label="Open tabs"'));
  assert.match(app, /setSidebarCollapsed\(\(value\) => !value\)/);
});


test("Achernus Browser uses a full-width 38px toolbar row above the sidebar and web viewport", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const css = await read("../src/styles/workspace-studio.css");
  const shell = app.indexOf('className={sidebarCollapsed ? "tw-browser-shell');
  const toolbar = app.indexOf('className="tw-browser-toolbar"');
  const rail = app.indexOf('<aside className="tw-browser-rail">');
  const main = app.indexOf('<main className="tw-browser-main">');
  assert.ok(shell < toolbar && toolbar < rail && rail < main);
  assert.ok(app.includes('className="tw-browser-toolbar-tools"'));
  assert.ok(app.includes('aria-label="Browser menu"'));
  assert.ok(app.includes('value={getBrowserAddressDisplay(addressDraft)}'));
  assert.ok(css.includes('grid-template-rows: 38px minmax(0, 1fr)'));
  assert.ok(css.includes('.tw-browser-toolbar {'));
  assert.ok(css.includes('grid-column: 1 / -1;'));
  assert.ok(css.includes('grid-template-columns: 200px 80px 54px minmax(0, 1fr) 132px'));
  assert.ok(css.includes('.tw-browser-toolbar-tools'));
  assert.ok(css.includes('.tw-browser-menu-panel'));
});


test("Achernus shows a Search with Achernus suggestion for free text but not URLs or internal routes", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.ok(app.includes('className="tw-browser-search-suggestions"'));
  assert.ok(app.includes('Search with <b>Achernus</b>'));
  assert.ok(app.includes('const showSearchSuggestion = Boolean(addressFocused'));
  assert.ok(app.includes("!/^achernus:") && app.includes("!isBrowserWebAddress(addressDraft)"));
  assert.ok(app.includes('!isBrowserWebAddress(addressDraft)'));
  assert.ok(app.includes('onClick={() => openAchernusSearch(addressDraft.trim())}'));
});

test("Achernus Search routes free-text queries to a private local workspace results page", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.ok(app.includes('achernus://browser/search?q='));
  assert.ok(app.includes('searchAchernusWorkspace(browserSearchQuery, tasks, dashboards)'));
  assert.ok(app.includes('browserPanel === "search"'));
  assert.ok(app.includes('onSelectTask(result.id)'));
  assert.ok(app.includes('navigateToDashboard(result.id)'));
  assert.ok(app.includes('does not send this query to an external search provider'));
});


test("Achernus Browser tab rows stay transparent and pinned pages use large square shortcuts", async () => {
  const css = await read("../src/styles/workspace-studio.css");
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const finalTabs = css.slice(css.lastIndexOf("Zen-inspired sidebar tabs: transparent rows"));
  const finalPins = css.slice(css.lastIndexOf("Pinned pages use the same large square visual weight"));
  assert.match(finalTabs, /\.tw-browser-shell \.tw-browser-tabs \.tw-browser-tab\.is-active[\s\S]*?background: transparent !important/);
  assert.match(finalTabs, /\.tw-browser-tab\.is-active::before \{ opacity: 1; \}/);
  assert.ok(finalTabs.includes(".tw-browser-tab-open"));
  assert.ok(finalTabs.includes("background: transparent !important"));
  assert.match(finalPins, /grid-template-columns: repeat\(3, 48px\)/);
  assert.match(finalPins, /width: 48px;[\s\S]*height: 48px/);
  assert.match(app, /className="tw-browser-pins"/);
  assert.match(app, /pinnedIds\.includes\(dashboard\.id\)/);
  assert.match(app, /onClick=\{\(\) => navigateToDashboard\(dashboard\.id\)\}/);
});


test("Achernus Browser places the full sidebar stack slightly below the global toolbar", async () => {
  const css = await read("../src/styles/workspace-studio.css");
  const finalSpacing = css.slice(css.lastIndexOf("Give the entire sidebar stack a little breathing room"));
  assert.match(finalSpacing, /\.tw-browser-shell \.tw-browser-rail \{ padding-top: 7px; \}/);
  assert.match(finalSpacing, /\.tw-browser-shell\.is-sidebar-collapsed \.tw-browser-rail \{ padding-top: 7px; \}/);
});
