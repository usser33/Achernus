import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DEFAULT_WORKSPACE_SKIN, LEGACY_DEFAULT_WORKSPACE_SKIN, WORKSPACE_SKINS, SKIN_SELECTOR_ENTRIES, getInitialWorkspaceSkin, getWorkspaceSkin, normalizeWorkspaceSkin } from "../src/domain/skins/skin-registry.mjs";

test("new installs default to Black AMOLED", () => {
  assert.equal(DEFAULT_WORKSPACE_SKIN, "black-amoled");
  assert.equal(getInitialWorkspaceSkin(undefined, true), "black-amoled");
  assert.equal(getInitialWorkspaceSkin(null, true), "black-amoled");
  assert.equal(normalizeWorkspaceSkin(undefined), "black-amoled");
  assert.equal(normalizeWorkspaceSkin(null), "black-amoled");
});

test("existing installs without a saved preference keep the former standard skin", () => {
  assert.equal(LEGACY_DEFAULT_WORKSPACE_SKIN, "achernus");
  assert.equal(getInitialWorkspaceSkin(undefined, false), "achernus");
  assert.equal(getInitialWorkspaceSkin(null, false), "achernus");
});

test("saved skin preferences are preserved and Emerald is no longer experimental", () => {
  assert.equal(getInitialWorkspaceSkin("achernus", true), "achernus");
  assert.equal(getInitialWorkspaceSkin("emerald-citadel", false), "emerald-citadel");
  assert.equal(getInitialWorkspaceSkin("removed-skin", true), "black-amoled");
  assert.deepEqual(WORKSPACE_SKINS.map((skin) => skin.id), ["emerald-citadel", "achernus", "black-amoled", "white-amoled"]);
  assert.equal(getWorkspaceSkin("emerald-citadel").experimental, false);
  assert.equal(getWorkspaceSkin("emerald-citadel").edition, "STANDARD");
  assert.equal(getWorkspaceSkin("achernus").experimental, false);
  assert.equal(getWorkspaceSkin("black-amoled").experimental, false);
  assert.equal(getWorkspaceSkin("black-amoled").edition, "DEFAULT");
  assert.equal(getInitialWorkspaceSkin("black-amoled", false), "black-amoled");
});

test("skin definitions have unique ids and complete preview palettes", () => {
  const ids = WORKSPACE_SKINS.map((skin) => skin.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const skin of WORKSPACE_SKINS) {
    assert.ok(skin.name.length > 0);
    assert.equal(skin.preview.length, 4);
    assert.ok(skin.preview.every((color) => /^#[0-9a-f]{6}$/i.test(color)));
  }
});


test("first-run skin selection is persisted so namespace creation does not reset it", async () => {
  const { readFile } = await import("node:fs/promises");
  const main = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.match(main, /getInitialWorkspaceSkin\(savedPluginData\?\.workspaceSkin, isFirstInstall\)/);
  assert.match(main, /if \(savedPluginData\?\.workspaceSkin !== workspaceSkin\) \{\s*await savePluginDataPatch\(\{ workspaceSkin \}\);/);
});


test("Amethyst is advertised in the selector but cannot be selected or persisted", () => {
  const amethyst = SKIN_SELECTOR_ENTRIES.find((skin) => skin.id === "amethyst");
  assert.ok(amethyst, "Amethyst should appear in the skin selector");
  assert.equal(amethyst.locked, true);
  assert.equal(amethyst.edition, "COMING SOON");
  assert.equal(WORKSPACE_SKINS.some((skin) => skin.id === "amethyst"), false);
  assert.equal(normalizeWorkspaceSkin("amethyst"), DEFAULT_WORKSPACE_SKIN);
  assert.equal(getInitialWorkspaceSkin("amethyst", false), DEFAULT_WORKSPACE_SKIN);
});


test("Black AMOLED is selectable and uses a complete true-black preview palette", () => {
  const blackAmoled = SKIN_SELECTOR_ENTRIES.find((skin) => skin.id === "black-amoled");
  assert.ok(blackAmoled, "Black AMOLED should appear in the skin selector");
  assert.equal(blackAmoled.locked, undefined);
  assert.equal(blackAmoled.name, "Black AMOLED");
  assert.deepEqual(blackAmoled.preview, ["#000000", "#050505", "#aeb4bd", "#f4f4f5"]);
  assert.equal(normalizeWorkspaceSkin("black-amoled"), "black-amoled");
});


test("Black AMOLED owns a scoped true-black visual layer without changing module structure", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../src/styles/skins/black-amoled.css", import.meta.url), "utf8");
  const build = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");
  assert.match(css, /\.tw-root\[data-skin="black-amoled"\]/);
  assert.match(css, /--tw-bg:\s*#000000\s*!important/);
  assert.match(css, /\.tw-custom-background[\s\S]*display:\s*none\s*!important/);
  assert.match(build, /src\/styles\/skins\/black-amoled\.css/);
});


test("Black AMOLED styles the fullscreen Pomodoro portal outside the workspace root", async () => {
  const { readFile } = await import("node:fs/promises");
  const view = await readFile(new URL("../src/app/TimeManagementView.tsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/styles/time-management.css", import.meta.url), "utf8");
  assert.match(app, /<TimeManagementView[\s\S]*?workspaceSkin=\{workspaceSkin\}/);
  assert.match(view, /workspaceSkin: WorkspaceSkinId/);
  assert.match(view, /className="tw-pomodoro-fullscreen" data-skin=\{workspaceSkin\}/);
  assert.match(css, /\.tw-pomodoro-fullscreen\[data-skin="black-amoled"\] \{[\s\S]*?background: #000000 !important/);
  assert.match(css, /\.tw-pomodoro-fullscreen\[data-skin="black-amoled"\] \.tw-pomodoro-fullscreen-time-unit/);
});


test("White AMOLED is selectable, persisted, and exposes a complete light preview palette", () => {
  const whiteAmoled = SKIN_SELECTOR_ENTRIES.find((skin) => skin.id === "white-amoled");
  assert.ok(whiteAmoled, "White AMOLED should appear in the skin selector");
  assert.equal(whiteAmoled.locked, undefined);
  assert.equal(whiteAmoled.name, "White AMOLED");
  assert.equal(whiteAmoled.edition, "STANDARD");
  assert.deepEqual(whiteAmoled.preview, ["#ffffff", "#f5f5f6", "#62666e", "#17191e"]);
  assert.equal(normalizeWorkspaceSkin("white-amoled"), "white-amoled");
  assert.equal(getInitialWorkspaceSkin("white-amoled", false), "white-amoled");
  assert.equal(getWorkspaceSkin("white-amoled").id, "white-amoled");
  assert.equal(DEFAULT_WORKSPACE_SKIN, "black-amoled");
});


test("White AMOLED owns a scoped bright palette and is included in the standalone stylesheet build", async () => {
  const css = await readFile(new URL("../src/styles/skins/white-amoled.css", import.meta.url), "utf8");
  const selector = await readFile(new URL("../src/styles/skin-selector.css", import.meta.url), "utf8");
  const build = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");
  assert.match(css, /\.tw-root\[data-skin="white-amoled"\]/);
  assert.match(css, /--tw-bg:\s*#ffffff !important/);
  assert.match(css, /--tw-surface:\s*#f7f7f8 !important/);
  assert.match(css, /--tw-text:\s*#17191e !important/);
  assert.match(selector, /data-skin-preview="white-amoled"/);
  assert.match(build, /src\/styles\/skins\/white-amoled\.css/);
});
