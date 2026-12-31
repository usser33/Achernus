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
  assert.match(css, /\.tw-browser-pins button \{ width: 34px; height: 34px;/);
  assert.match(css, /\.tw-browser-tab-open \{[^}]*border: 0;/);
  assert.match(css, /\.tw-browser-tab\.is-active \{[^}]*box-shadow: inset 2px 0 0 var\(--tw-accent-light\);/);
  assert.match(css, /\.tw-browser-viewport\.is-empty \{ padding: 0; overflow: hidden; \}/);
});

test("Achernus Browser provides browser-only settings for themes and tab preferences", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(app, /browserPanel === "settings"/);
  assert.match(app, /BROWSER_THEMES\.map/);
  assert.match(app, /setBrowserTheme\(theme\.id\)/);
  assert.match(app, /setTabDensity\("comfortable"\)/);
  assert.match(app, /setShowTabCloseButtons/);
  assert.match(app, /achernus\.browser\.theme\.v1/);
  assert.match(css, /\.tw-browser-shell\[data-browser-theme="amethyst"\]/);
  assert.match(css, /\.tw-browser-shell\[data-browser-theme="tidal"\]/);
  assert.match(css, /\.tw-browser-shell\[data-browser-theme="ember"\]/);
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
  assert.match(app, /onChange=\{\(event\) => setAddressDraft\(event\.target\.value\)\}/);
  assert.match(app, /const isInternalRoute = \/\^achernus:|const isInternalRoute/);
  assert.match(app, /const looksLikeWebAddress = !isInternalRoute/);
  assert.match(app, /const internalAddress = isInternalRoute \? rawAddress/);
});
