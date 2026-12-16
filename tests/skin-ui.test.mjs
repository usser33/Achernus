import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
const view = await readFile(new URL("../src/app/AppearanceView.tsx", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
const host = await readFile(new URL("../src/platform/obsidian/TaskWorkspaceView.tsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/styles/skins/emerald-citadel.css", import.meta.url), "utf8");
const selectorCss = await readFile(new URL("../src/styles/skin-selector.css", import.meta.url), "utf8");
const build = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");

test("appearance save callback is destructured before its async save handler uses it", () => {
  assert.match(app, /export function TaskWorkspaceApp\(\{[\s\S]*?onSaveAppearanceSettings[\s\S]*?\}: Props\)/);
  assert.match(app, /const saveAppearance = async \(settings: AppearanceSettings\) => \{\s*await onSaveAppearanceSettings\(settings\);/);
});

test("new installs receive Emerald while existing workspaces and saved preferences are preserved", () => {
  assert.match(main, /const isFirstInstall = !savedPluginData \|\| Object\.keys\(savedPluginData\)\.length === 0/);
  assert.match(main, /getInitialWorkspaceSkin\(savedPluginData\?\.workspaceSkin, isFirstInstall\)/);
  assert.match(main, /if \(savedPluginData\?\.workspaceSkin !== workspaceSkin\) \{\s*await savePluginDataPatch\(\{ workspaceSkin \}\);/);
  assert.match(main, /savePluginDataPatch\(\{ workspaceSkin: normalized \}\)/);
  assert.match(host, /workspaceSkin=\{this\.workspaceSkin\}/);
  assert.match(host, /this\.workspaceSkin = skinId/);
  assert.match(main, /await savePluginDataPatch\(\{ workspaceSkin \}\)/);
});

test("the active skin is applied as a root data attribute and the atmosphere layer is non-interactive", () => {
  assert.match(app, /data-skin=\{workspaceSkin\}/);
  assert.match(app, /workspaceSkin === "emerald-citadel" && <div className="tw-skin-atmosphere" aria-hidden="true" \/>/);
  assert.match(css, /\.tw-skin-atmosphere\s*\{[^}]*pointer-events:\s*none/s);
  assert.match(css, /data-skin="emerald-citadel"/);
});

test("Global Appearance identifies Emerald Citadel as the default skin and preserves selection", () => {
  assert.match(view, /WORKSPACE_SKINS\.map/);
  assert.match(view, /onSelectSkin\(skinId\)/);
  assert.match(view, /DEFAULT SKIN ACTIVE/);
  assert.match(view, /Visual skins/);
  assert.doesNotMatch(view, /EXPERIMENTAL SKIN ACTIVE/);
});

test("Emerald Citadel CSS stays scoped and respects reduced-motion preferences", () => {
  const unscoped = css.split("\n").filter((line) => line.trim().startsWith(".tw-root") && !line.includes('[data-skin="emerald-citadel"]'));
  assert.deepEqual(unscoped, []);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /var\(--ec-panorama-image, none\)/);
  assert.match(css, /--tw-accent:\s*#68e77b !important/);
  assert.match(css, /--tw-bg:\s*#050a07 !important/);
});

test("the standalone stylesheet builder includes the Emerald Citadel skin", () => {
  assert.match(build, /src\/styles\/skin-selector\.css/);
  assert.match(build, /src\/styles\/skins\/emerald-citadel\.css/);
  assert.match(selectorCss, /\.tw-appearance-skins-grid/);
});
