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
  assert.match(app, /!loading && selectedDashboard && <>/);
  assert.doesNotMatch(app, /No internal page selected/);
});

test("Achernus Browser uses an unboxed vertical tab list and square pin shortcuts", async () => {
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(css, /\.tw-browser-pins button \{ width: 34px; height: 34px;/);
  assert.match(css, /\.tw-browser-tab-open \{[^}]*border: 0;/);
  assert.match(css, /\.tw-browser-tab\.is-active \{[^}]*box-shadow: inset 2px 0 0 var\(--tw-accent-light\);/);
  assert.match(css, /\.tw-browser-viewport\.is-empty \{ padding: 0; overflow: hidden; \}/);
});
