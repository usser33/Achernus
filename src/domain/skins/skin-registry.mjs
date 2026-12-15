export const DEFAULT_WORKSPACE_SKIN = "achernus";

export const WORKSPACE_SKINS = Object.freeze([
  Object.freeze({
    id: "achernus",
    name: "Achernus",
    edition: "STANDARD",
    description: "The original silver-black Achernus identity.",
    preview: Object.freeze(["#080b10", "#151c27", "#bfc4cc", "#667184"]),
    experimental: false
  }),
  Object.freeze({
    id: "emerald-citadel",
    name: "Emerald Citadel",
    edition: "EXPERIMENTAL",
    description: "Gothic fortress atmosphere, aged bronze frames and spectral emerald illumination.",
    preview: Object.freeze(["#050a07", "#152117", "#9f9257", "#69ed7d"]),
    experimental: true
  })
]);

const VALID_SKINS = new Set(WORKSPACE_SKINS.map((skin) => skin.id));

export function normalizeWorkspaceSkin(value) {
  return typeof value === "string" && VALID_SKINS.has(value)
    ? value
    : DEFAULT_WORKSPACE_SKIN;
}

export function getWorkspaceSkin(value) {
  const id = normalizeWorkspaceSkin(value);
  return WORKSPACE_SKINS.find((skin) => skin.id === id) ?? WORKSPACE_SKINS[0];
}
