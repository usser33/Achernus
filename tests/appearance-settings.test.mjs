import test from "node:test";
import assert from "node:assert/strict";
import {
  APPEARANCE_PRESETS,
  DEFAULT_APPEARANCE_SETTINGS,
  appearanceSettingsEqual,
  appearanceToCssVariables,
  normalizeAppearanceSettings
} from "../src/domain/appearance/appearance-settings.mjs";

test("new installations and the Achernus preset use the silver brand accent", () => {
  assert.equal(DEFAULT_APPEARANCE_SETTINGS.accent, "#bfc4cc");
  const achernusPreset = APPEARANCE_PRESETS.find((preset) => preset.id === "achernus");
  assert.ok(achernusPreset);
  assert.equal(achernusPreset.settings.accent, "#bfc4cc");
  assert.equal(normalizeAppearanceSettings({}).accent, "#bfc4cc");
  // Existing explicitly saved accent choices remain user-owned during upgrades.
  assert.equal(normalizeAppearanceSettings({ accent: "#827aff" }).accent, "#827aff");
});

test("appearance settings normalize invalid, missing and legacy values safely", () => {
  const normalized = normalizeAppearanceSettings({ accent: "#12abEF", background: "red", surface: 42 });
  assert.equal(normalized.accent, "#12abef");
  assert.equal(normalized.background, DEFAULT_APPEARANCE_SETTINGS.background);
  assert.equal(normalized.surface, DEFAULT_APPEARANCE_SETTINGS.surface);
  assert.deepEqual(Object.keys(normalized).sort(), Object.keys(DEFAULT_APPEARANCE_SETTINGS).sort());
});

test("all built-in presets expose complete valid palettes", () => {
  assert.equal(APPEARANCE_PRESETS.length, 5);
  for (const preset of APPEARANCE_PRESETS) {
    const normalized = normalizeAppearanceSettings(preset.settings);
    assert.deepEqual(normalized, preset.settings);
  }
});

test("appearance equality ignores unknown properties and compares normalized colors", () => {
  assert.equal(appearanceSettingsEqual(DEFAULT_APPEARANCE_SETTINGS, { ...DEFAULT_APPEARANCE_SETTINGS, unused: true }), true);
  assert.equal(appearanceSettingsEqual(DEFAULT_APPEARANCE_SETTINGS, { ...DEFAULT_APPEARANCE_SETTINGS, accent: "#000000" }), false);
});

test("CSS variables are validly derived from every customizable color role", () => {
  const custom = { ...DEFAULT_APPEARANCE_SETTINGS, accent: "#45b9e8", border: "#6b9bad" };
  const vars = appearanceToCssVariables(custom);
  assert.equal(vars["--tw-accent"], "#45b9e8");
  assert.equal(vars["--tw-accent-contrast"], "#17121f");
  assert.equal(vars["--tw-accent-rgb"], "69, 185, 232");
  assert.equal(vars["--tw-border"], "rgba(107, 155, 173, 0.14)");
  assert.match(vars["--tw-surface-hover"], /^#[0-9a-f]{6}$/);
  assert.match(vars["--tw-accent-soft"], /^rgba\(69, 185, 232, 0.14\)$/);
});

test("custom background paths are restricted to the Achernus assets namespace", () => {
  const valid = normalizeAppearanceSettings({ customBackgroundPath: "assets/workspace-background-abc123.png" });
  assert.equal(valid.customBackgroundPath, "assets/workspace-background-abc123.png");
  assert.equal(normalizeAppearanceSettings({ customBackgroundPath: "../../private.png" }).customBackgroundPath, null);
  assert.equal(normalizeAppearanceSettings({ customBackgroundPath: "assets/sanctuary-background.png" }).customBackgroundPath, null);
});

test("background opacity is clamped to the supported range and preserved in equality", () => {
  assert.equal(normalizeAppearanceSettings({ backgroundImageOpacity: -5 }).backgroundImageOpacity, 0);
  assert.equal(normalizeAppearanceSettings({ backgroundImageOpacity: 135 }).backgroundImageOpacity, 100);
  assert.equal(normalizeAppearanceSettings({ backgroundImageOpacity: "invalid" }).backgroundImageOpacity, 24);
  assert.equal(appearanceSettingsEqual(DEFAULT_APPEARANCE_SETTINGS, { ...DEFAULT_APPEARANCE_SETTINGS, backgroundImageOpacity: 30 }), false);
});
