export const DEFAULT_WORKSPACE_SKIN = "emerald-citadel";
export const LEGACY_DEFAULT_WORKSPACE_SKIN = "achernus";

export const WORKSPACE_SKINS = Object.freeze([
  Object.freeze({
    id: "emerald-citadel",
    name: "Emerald Citadel",
    edition: "DEFAULT",
    description: "Gothic fortress atmosphere, aged bronze frames and spectral emerald illumination.",
    preview: Object.freeze(["#050a07", "#152117", "#9f9257", "#69ed7d"]),
    experimental: false
  }),
  Object.freeze({
    id: "achernus",
    name: "Achernus",
    edition: "STANDARD",
    description: "The original silver-black Achernus identity.",
    preview: Object.freeze(["#080b10", "#151c27", "#bfc4cc", "#667184"]),
    experimental: false
  })
]);

const VALID_SKINS = new Set(WORKSPACE_SKINS.map((skin) => skin.id));

export function normalizeWorkspaceSkin(value) {
  return typeof value === "string" && VALID_SKINS.has(value)
    ? value
    : DEFAULT_WORKSPACE_SKIN;
}

/**
 * Select the initial skin without changing the appearance of existing installs
 * that predate persisted skin preferences. New installs start with Emerald;
 * existing installs retain the former silver-black default unless they saved
 * an explicit skin selection.
 */
export function getInitialWorkspaceSkin(value, isFirstInstall) {
  if (typeof value === "string") return normalizeWorkspaceSkin(value);
  return isFirstInstall ? DEFAULT_WORKSPACE_SKIN : LEGACY_DEFAULT_WORKSPACE_SKIN;
}

export function getWorkspaceSkin(value) {
  const id = normalizeWorkspaceSkin(value);
  return WORKSPACE_SKINS.find((skin) => skin.id === id) ?? WORKSPACE_SKINS[0];
}
