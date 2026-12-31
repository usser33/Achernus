export const DEFAULT_WORKSPACE_SKIN = "black-amoled";
export const LEGACY_DEFAULT_WORKSPACE_SKIN = "achernus";

export const WORKSPACE_SKINS = Object.freeze([
  Object.freeze({
    id: "emerald-citadel",
    name: "Emerald Citadel",
    edition: "STANDARD",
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
  }),
  Object.freeze({
    id: "black-amoled",
    name: "Black AMOLED",
    edition: "DEFAULT",
    description: "True-black surfaces with crisp silver contrast, optimized for AMOLED displays.",
    preview: Object.freeze(["#000000", "#050505", "#aeb4bd", "#f4f4f5"]),
    experimental: false
  }),
  Object.freeze({
    id: "white-amoled",
    name: "White AMOLED",
    edition: "STANDARD",
    description: "Bright white surfaces, porcelain layers and crisp graphite contrast.",
    preview: Object.freeze(["#ffffff", "#f5f5f6", "#62666e", "#17191e"]),
    experimental: false
  })
]);

// Display-only entries can appear in the selector without becoming valid
// persisted skin IDs or being accepted by normalizeWorkspaceSkin().
export const SKIN_SELECTOR_ENTRIES = Object.freeze([
  ...WORKSPACE_SKINS,
  Object.freeze({
    id: "amethyst",
    name: "Amethyst",
    edition: "COMING SOON",
    description: "A future violet identity planned for a later Achernus update.",
    preview: Object.freeze(["#0b0713", "#21142f", "#7853a8", "#c49af5"]),
    experimental: false,
    locked: true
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
 * that predate persisted skin preferences. New installs start with Black AMOLED;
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
