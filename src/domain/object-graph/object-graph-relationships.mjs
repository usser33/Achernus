const list = (value) => Array.isArray(value) ? value : [];
const text = (value, fallback = "") => typeof value === "string" && value.trim() ? value.trim() : fallback;

const CATEGORY_LABELS = Object.freeze({
  structure: "Structure",
  dependency: "Dependencies",
  support: "Goals & progress",
  "vault-links": "Vault links",
  association: "Associations"
});

const ORIGIN_LABELS = Object.freeze({
  native: "Achernus native",
  vault: "Vault link",
  explicit: "Explicit Vault link",
  unknown: "Other"
});

export function getObjectGraphRelationshipCategory(edge) {
  const relation = text(typeof edge === "string" ? edge : edge?.relation).toLowerCase();
  const origin = typeof edge === "object" && edge ? text(edge.type).toLowerCase() : "";
  if (origin === "vault" || relation === "links-to") return "vault-links";
  if (relation.startsWith("depends")) return "dependency";
  if (relation.startsWith("supports") || relation.startsWith("contributes") || relation.startsWith("tracks")) return "support";
  if (relation.startsWith("belongs") || relation === "subtask-of" || relation.startsWith("filters-")) return "structure";
  return "association";
}

export function getObjectGraphRelationshipCategoryLabel(category) {
  return CATEGORY_LABELS[category] ?? "Associations";
}

export function getObjectGraphRelationshipOriginLabel(origin) {
  return ORIGIN_LABELS[origin] ?? "Other";
}

export function getObjectGraphRelationshipLabel(relation) {
  const value = text(relation, "related");
  return value.split("-").map((part) => part ? part[0].toUpperCase() + part.slice(1) : "").join(" ");
}

/** Build stable option sets from the exact edge metadata in the current projection. */
export function getObjectGraphRelationshipFilterOptions(edges) {
  const safeEdges = list(edges);
  const uniqueSorted = (values) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
  return {
    categories: uniqueSorted(safeEdges.map((edge) => getObjectGraphRelationshipCategory(edge))),
    origins: uniqueSorted(safeEdges.map((edge) => text(edge?.type, "unknown"))),
    relations: uniqueSorted(safeEdges.map((edge) => text(edge?.relation, "related")))
  };
}

/**
 * Filter only relationships. Direction is relative to selectedNodeId; without a
 * selected object it intentionally has no effect, so nodes are never removed.
 */
export function filterObjectGraphEdges(edges, filters = {}) {
  const options = filters && typeof filters === "object" ? filters : {};
  const category = text(options.category, "all");
  const origin = text(options.origin, "all");
  const relation = text(options.relation, "all");
  const direction = text(options.direction, "both");
  const selectedNodeId = text(options.selectedNodeId);

  return list(edges).filter((edge) => {
    if (category !== "all" && getObjectGraphRelationshipCategory(edge) !== category) return false;
    if (origin !== "all" && text(edge?.type, "unknown") !== origin) return false;
    if (relation !== "all" && text(edge?.relation, "related") !== relation) return false;
    if (selectedNodeId && direction === "incoming" && edge?.target !== selectedNodeId) return false;
    if (selectedNodeId && direction === "outgoing" && edge?.source !== selectedNodeId) return false;
    return true;
  });
}
