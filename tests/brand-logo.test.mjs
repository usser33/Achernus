import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function read(relativePath) {
  return readFile(path.join(root, relativePath), "utf8");
}

test("sidebar brand uses the bundled Black Flash emblem rather than the letter tile", async () => {
  const app = await read("src/app/TaskWorkspaceApp.tsx");
  assert.match(app, /<img className="tw-brand-mark" src=\{brandLogoUrl\} alt="Black Flash emblem"/);
  assert.doesNotMatch(app, /<div className="tw-brand-mark">T<\/div>/);

  assert.match(app, /<span>\uFFFD{10}<\/span>/, "sidebar brand subtitle should contain exactly ten Unicode replacement characters");
});

test("logo is embedded in the production bundle rather than resolved from an installed assets directory", async () => {
  const main = await read("src/main.ts");
  const view = await read("src/platform/obsidian/TaskWorkspaceView.tsx");
  const build = await read("esbuild.config.mjs");
  assert.match(main, /import brandLogoUrl from "\.\.\/assets\/black-flash-logo\.png"/);
  assert.match(build, /"\.png": "dataurl"/);
  assert.doesNotMatch(main, /getResourcePath\(`\$\{pluginDirectory\}\/assets\/black-flash-logo\.png`\)/);
  assert.match(main, /workspaceLockService, brandLogoUrl, sanctuaryBackgroundUrl, emeraldCitadelPanoramaUrl, emeraldCitadelFrameUrl, emeraldCitadelPillarUrl, emeraldCitadelLanternUrl, customBackgroundUrl, uploadAppearanceBackground, deleteAppearanceBackground, objectGraphService, vaultGraphService, objectGraphSettings, saveObjectGraphSettings(?:, graphAnalyticsHistory, saveGraphAnalyticsHistory)?\)/);
  assert.match(view, /brandLogoUrl=\{this\.brandLogoUrl\}/);
  assert.match(view, /emeraldCitadelPanoramaUrl=\{this\.emeraldCitadelPanoramaUrl\}/);
  assert.match(view, /emeraldCitadelFrameUrl=\{this\.emeraldCitadelFrameUrl\}/);
  assert.match(view, /emeraldCitadelPillarUrl=\{this\.emeraldCitadelPillarUrl\}/);
  assert.match(view, /emeraldCitadelLanternUrl=\{this\.emeraldCitadelLanternUrl\}/);
});

test("brand CSS renders the image transparently without the former colored square", async () => {
  const css = await read("src/styles/layout.css");
  assert.match(css, /\.tw-brand-mark\s*\{[^}]*object-fit:\s*contain/);
  assert.match(css, /\.tw-brand-mark\s*\{[^}]*background:\s*transparent/);
  assert.match(css, /\.tw-brand-mark\s*\{[^}]*box-shadow:\s*0 0 11px rgba\(205, 213, 224, \.18\)/);
});

test("bundled logo is the approved double-lightning mark with transparency", async () => {
  const logoPath = path.join(root, "assets", "black-flash-logo.png");
  const [png, details] = await Promise.all([readFile(logoPath), stat(logoPath)]);
  assert.ok(details.size > 30_000, "silver double-lightning asset should not be empty or a placeholder");
  assert.equal(createHash("sha256").update(png).digest("hex"), "41c1359e1cc4543fe8b8b6a3fe51b286758d379c3703d9733d142580f84edb3e", "expected the optimized transparent crop of the user-supplied silver logo");
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 267, "expected the optimized 267px width");
  assert.equal(png.readUInt32BE(20), 320, "expected the optimized 320px height");
  assert.equal(png[25], 6, "PNG color type 6 means RGBA alpha channel");
});
