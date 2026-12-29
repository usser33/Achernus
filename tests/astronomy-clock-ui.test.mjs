import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFile(path.join(root, file), "utf8");

test("Astronomy Clock is placed at the bottom of Overview after all content panels", async () => {
  const overview = await read("src/app/OverviewView.tsx");
  const metrics = overview.indexOf('<section className="tw-prime-stat-grid">');
  const projects = overview.indexOf('<div className="tw-prime-overview-grid">');
  const bottomRow = overview.indexOf('<div className="tw-overview-bottom-row">');
  const clock = overview.indexOf("<AstronomyClock");
  const mainColumnEnd = overview.indexOf('      <AuraSidebar');
  assert.ok(metrics >= 0 && projects > metrics && bottomRow > projects);
  assert.ok(clock > bottomRow && mainColumnEnd > clock);
});

test("astronomy location persists through plugin settings and reaches Overview", async () => {
  const main = await read("src/main.ts");
  const view = await read("src/platform/obsidian/TaskWorkspaceView.tsx");
  const app = await read("src/app/TaskWorkspaceApp.tsx");
  assert.match(main, /normalizeAstronomyLocation\(savedPluginData\?\.astronomyLocation\)/);
  assert.match(main, /savePluginDataPatch\(\{ astronomyLocation: normalized \}\)/);
  assert.match(view, /astronomyLocation=\{this\.astronomyLocation\} onSaveAstronomyLocation=\{async \(location\) => \{ await this\.onSaveAstronomyLocation\(location\); this\.astronomyLocation = location; \}\}/);
  assert.match(app, /const \[astronomyLocation, setAstronomyLocation\] = useState<AstronomyLocation \| null>\(initialAstronomyLocation\)/);
  assert.match(app, /await onSaveAstronomyLocation\(location\);\s*setAstronomyLocation\(location\)/);
  assert.match(app, /astronomyLocation=\{astronomyLocation\} onSaveAstronomyLocation=\{persistAstronomyLocation\}/);
  assert.match(view, /this\.astronomyLocation = location/);
});

test("standalone stylesheet build includes Astronomy Clock styles", async () => {
  const build = await read("scripts/build-css.mjs");
  const css = await read("src/styles/astronomy-clock.css");
  assert.match(build, /src\/styles\/astronomy-clock\.css/);
  assert.match(css, /\.tw-astronomy-clock/);
  assert.match(css, /@media \(max-width: 640px\)/);
});

test("location detection is user initiated and not requested automatically", async () => {
  const component = await read("src/app/AstronomyClock.tsx");
  assert.match(component, /onClick=\{locateDevice\}/);
  assert.match(component, /navigator\.geolocation\.getCurrentPosition/);
  assert.doesNotMatch(component, /useEffect\(\(\) => \{\s*navigator\.geolocation/);
});
