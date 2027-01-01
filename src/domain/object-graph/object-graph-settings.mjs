export const DEFAULT_OBJECT_GRAPH_SETTINGS = Object.freeze({
  enabled: false,
  includeArchived: false,
  visibleNodeLimit: 180,
  layoutMode: "cluster",
  vaultEnabled: false,
  vaultScope: "none",
  vaultFolders: []
});

export function normalizeObjectGraphSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const requestedLimit = Number(source.visibleNodeLimit);
  const visibleNodeLimit = Number.isFinite(requestedLimit)
    ? Math.max(60, Math.min(300, Math.round(requestedLimit / 20) * 20))
    : DEFAULT_OBJECT_GRAPH_SETTINGS.visibleNodeLimit;
  const layoutMode = source.layoutMode === "classic" ? "classic" : "cluster";
  const requestedScope = source.vaultScope;
  const vaultScope = requestedScope === "folders" || requestedScope === "vault" ? requestedScope : "none";
  const vaultFolders = Array.isArray(source.vaultFolders)
    ? [...new Set(source.vaultFolders.filter((folder) => typeof folder === "string" && folder.trim()).map((folder) => folder.trim()))]
    : [];
  const vaultEnabled = source.enabled === true && source.vaultEnabled === true
    && vaultScope !== "none"
    && (vaultScope !== "folders" || vaultFolders.length > 0);

  return {
    enabled: source.enabled === true,
    includeArchived: source.includeArchived === true,
    visibleNodeLimit,
    layoutMode,
    vaultEnabled,
    vaultScope,
    vaultFolders
  };
}
