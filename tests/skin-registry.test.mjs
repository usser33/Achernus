import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WORKSPACE_SKIN, LEGACY_DEFAULT_WORKSPACE_SKIN, WORKSPACE_SKINS, SKIN_SELECTOR_ENTRIES, getInitialWorkspaceSkin, getWorkspaceSkin, normalizeWorkspaceSkin } from "../src/domain/skins/skin-registry.mjs";

test("new installs default to Emerald Citadel", () => {
  assert.equal(DEFAULT_WORKSPACE_SKIN, "emerald-citadel");
  assert.equal(getInitialWorkspaceSkin(undefined, true), "emerald-citadel");
  assert.equal(getInitialWorkspaceSkin(null, true), "emerald-citadel");
  assert.equal(normalizeWorkspaceSkin(undefined), "emerald-citadel");
  assert.equal(normalizeWorkspaceSkin(null), "emerald-citadel");
});

test("existing installs without a saved preference keep the former standard skin", () => {
  assert.equal(LEGACY_DEFAULT_WORKSPACE_SKIN, "achernus");
  assert.equal(getInitialWorkspaceSkin(undefined, false), "achernus");
  assert.equal(getInitialWorkspaceSkin(null, false), "achernus");
});

test("saved skin preferences are preserved and Emerald is no longer experimental", () => {
  assert.equal(getInitialWorkspaceSkin("achernus", true), "achernus");
  assert.equal(getInitialWorkspaceSkin("emerald-citadel", false), "emerald-citadel");
  assert.equal(getInitialWorkspaceSkin("removed-skin", true), "emerald-citadel");
  assert.deepEqual(WORKSPACE_SKINS.map((skin) => skin.id), ["emerald-citadel", "achernus"]);
  assert.equal(getWorkspaceSkin("emerald-citadel").experimental, false);
  assert.equal(getWorkspaceSkin("achernus").experimental, false);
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
