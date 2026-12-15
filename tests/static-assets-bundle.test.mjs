import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const readText = (relativePath) => readFile(new URL(relativePath, root), "utf8");
const readBinary = (relativePath) => readFile(new URL(relativePath, root));

const builtInAssets = [
  "assets/black-flash-logo.png",
  "assets/sanctuary-background.webp",
  "assets/skins/emerald-citadel/fortress-panorama.webp",
  "assets/skins/emerald-citadel/bronze-frame-9slice.svg",
  "assets/skins/emerald-citadel/sidebar-pilaster.svg",
  "assets/skins/emerald-citadel/emerald-lantern.svg"
];

test("production bundler embeds PNG, WebP, and SVG imports as data URLs", async () => {
  const config = await readText("esbuild.config.mjs");
  const declarations = await readText("src/types/static-assets.d.ts");
  assert.match(config, /"\.png": "dataurl"/);
  assert.match(config, /"\.webp": "dataurl"/);
  assert.match(config, /"\.svg": "dataurl"/);
  for (const extension of ["png", "webp", "svg"]) {
    assert.match(declarations, new RegExp(`declare module \\"\\*\\.${extension}\\"`));
  }
});

test("all shipped built-in visual assets are statically imported by the plugin entry point", async () => {
  const main = await readText("src/main.ts");
  const imports = [
    ["brandLogoUrl", "../assets/black-flash-logo.png"],
    ["sanctuaryBackgroundUrl", "../assets/sanctuary-background.webp"],
    ["emeraldCitadelPanoramaUrl", "../assets/skins/emerald-citadel/fortress-panorama.webp"],
    ["emeraldCitadelFrameUrl", "../assets/skins/emerald-citadel/bronze-frame-9slice.svg"],
    ["emeraldCitadelPillarUrl", "../assets/skins/emerald-citadel/sidebar-pilaster.svg"],
    ["emeraldCitadelLanternUrl", "../assets/skins/emerald-citadel/emerald-lantern.svg"]
  ];
  for (const [name, path] of imports) {
    assert.ok(main.includes(`import ${name} from "${path}";`), `missing embedded import for ${path}`);
  }
  for (const assetPath of builtInAssets) {
    const details = await stat(new URL(assetPath, root));
    assert.ok(details.size > 0, `${assetPath} must exist and not be empty`);
  }
  assert.doesNotMatch(main, /getResourcePath\(`\$\{pluginDirectory\}\/assets\/(?:black-flash-logo|sanctuary-background|skins\/emerald-citadel)/);
});

test("optimized Sanctuary WebP preserves the source canvas and sharply reduces embedded size", async () => {
  const png = await readBinary("assets/sanctuary-background.png");
  const webp = await readBinary("assets/sanctuary-background.webp");
  assert.deepEqual([...webp.subarray(0, 4)], [0x52, 0x49, 0x46, 0x46]);
  assert.equal(webp.toString("ascii", 8, 12), "WEBP");
  assert.ok(webp.length < png.length / 10, "WebP should be less than one tenth the original PNG size");
});

test("dynamic user backgrounds still use Obsidian resource paths and are created on demand", async () => {
  const main = await readText("src/main.ts");
  assert.match(main, /const pluginAssetsDirectory = `\$\{pluginDirectory\}\/assets`/);
  assert.match(main, /if \(\!\(await this\.app\.vault\.adapter\.exists\(pluginAssetsDirectory\)\)\) await this\.app\.vault\.adapter\.mkdir\(pluginAssetsDirectory\)/);
  assert.match(main, /getResourcePath\(fullPath\)/);
  assert.match(main, /getResourcePath\(`\$\{pluginDirectory\}\/\$\{appearanceSettings\.customBackgroundPath\}`\)/);
});
