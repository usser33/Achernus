import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WORKSPACE_SKIN, WORKSPACE_SKINS, getWorkspaceSkin, normalizeWorkspaceSkin } from "../src/domain/skins/skin-registry.mjs";

test("Achernus remains the default visual identity for existing workspaces", () => {
  assert.equal(DEFAULT_WORKSPACE_SKIN, "achernus");
  assert.equal(normalizeWorkspaceSkin(undefined), "achernus");
  assert.equal(normalizeWorkspaceSkin(null), "achernus");
  assert.equal(normalizeWorkspaceSkin("unknown-skin"), "achernus");
});

test("the skin registry exposes the standard identity and the isolated Emerald Citadel experiment", () => {
  assert.deepEqual(WORKSPACE_SKINS.map((skin) => skin.id), ["achernus", "emerald-citadel"]);
  assert.equal(getWorkspaceSkin("emerald-citadel").experimental, true);
  assert.equal(getWorkspaceSkin("achernus").experimental, false);
  assert.equal(normalizeWorkspaceSkin("emerald-citadel"), "emerald-citadel");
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
