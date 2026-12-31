export const DEFAULT_OBJECT_GRAPH_SETTINGS = Object.freeze({
  enabled: false,
  includeArchived: false,
  visibleNodeLimit: 180
});

export function normalizeObjectGraphSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const requestedLimit = Number(source.visibleNodeLimit);
  const visibleNodeLimit = Number.isFinite(requestedLimit)
    ? Math.max(60, Math.min(300, Math.round(requestedLimit / 20) * 20))
    : DEFAULT_OBJECT_GRAPH_SETTINGS.visibleNodeLimit;
  return {
    enabled: source.enabled === true,
    includeArchived: source.includeArchived === true,
    visibleNodeLimit
  };
}
