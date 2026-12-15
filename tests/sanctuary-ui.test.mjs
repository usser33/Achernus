import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
const view = await readFile(new URL("../src/app/SanctuaryView.tsx", import.meta.url), "utf8");
const buildCss = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles/sanctuary.css", import.meta.url), "utf8");
const telemetryStyles = await readFile(new URL("../src/styles/workspace-telemetry.css", import.meta.url), "utf8");
const launcher = await readFile(new URL("../src/app/QuickLauncher.tsx", import.meta.url), "utf8");
const fs = await import("node:fs");

test("Sanctuary is registered as a first-class workspace sidebar view", () => {
  assert.match(app, /id: "sanctuary", label: "Sanctuary"/);
  assert.match(app, /activeModule === "sanctuary" && \(/);
  assert.match(app, /<SanctuaryView\b/);
  assert.match(app, /"overview", "sanctuary", "tasks"/);
  assert.match(launcher, /id: "sanctuary"/);
});

test("Sanctuary renders the requested weekly metrics and replaces app usage with next checkpoint", async () => {
  assert.match(view, /Tareas completadas/);
  assert.match(view, /Tareas pendientes/);
  assert.match(view, /Árboles crecidos/);
  assert.match(view, /Tiempo de uso/);
  assert.match(view, /tw-sanctuary-streak-icon/);
  assert.match(view, /snapshot\.focusStreakDays/);
  assert.match(styles, /\.tw-sanctuary-streak-icon/);
  assert.match(view, /PRÓXIMO HITO/);
  assert.match(view, /PRÓXIMA TAREA/);
  assert.match(view, /buildSanctuarySnapshot/);
  assert.match(view, /backgroundImage: `url\(\"\$\{sanctuaryBackgroundUrl\}\"\)`/);
  assert.match(styles, /\.tw-sanctuary-art \{[^}]*z-index: 0/s);
  assert.match(styles, /\.tw-sanctuary-vignette \{[^}]*z-index: 1/s);
  const main = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
  const viewModule = await readFile(new URL("../src/platform/obsidian/TaskWorkspaceView.tsx", import.meta.url), "utf8");
  assert.match(main, /getResourcePath\(\`\$\{pluginDirectory\}\/assets\/sanctuary-background\.png\`\)/);
  assert.match(viewModule, /sanctuaryBackgroundUrl=\{this\.sanctuaryBackgroundUrl\}/);
  assert.match(app, /sanctuaryBackgroundUrl=\{sanctuaryBackgroundUrl\}/);
  assert.ok(fs.existsSync(new URL("../assets/sanctuary-background.png", import.meta.url)));
  const sanctuaryPng = await readFile(new URL("../assets/sanctuary-background.png", import.meta.url));
  assert.equal(sanctuaryPng.readUInt32BE(16), 1672, "Sanctuary background width must preserve the reference canvas");
  assert.equal(sanctuaryPng.readUInt32BE(20), 941, "Sanctuary background height must preserve the reference canvas");
  assert.match(view, /onSelectProject/);
  assert.match(view, /onSelectTask/);
});

test("Sanctuary stylesheet is part of the production CSS bundle and telemetry fixes are preserved", () => {
  assert.match(buildCss, /src\/styles\/sanctuary\.css/);
  assert.match(styles, /tw-sanctuary/);
  assert.match(telemetryStyles, /background: transparent !important/);
  assert.match(telemetryStyles, /Focus telemetry chip: balanced compact size with readable labels and values/);
  assert.match(telemetryStyles, /min-height: 25px !important/);
});
