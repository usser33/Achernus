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


export const OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH = 3;

/**
 * Return the induced subgraph around a selected node. The direction setting
 * controls the first expansion from the root; subsequent hops can traverse
 * either endpoint so multi-hop neighborhoods remain connected and useful.
 * The input arrays and source records are never mutated.
 */
export function getObjectGraphNeighborhood(nodes, edges, rootNodeId, depth = 1, direction = "both") {
  const safeNodes = list(nodes);
  const safeEdges = list(edges);
  const nodesById = new Map(safeNodes.filter((node) => typeof node?.id === "string").map((node) => [node.id, node]));
  if (typeof rootNodeId !== "string" || !nodesById.has(rootNodeId)) {
    return { nodes: [], edges: [] };
  }

  const requestedDepth = Number(depth);
  const maxDepth = Number.isFinite(requestedDepth)
    ? Math.max(1, Math.min(OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH, Math.floor(requestedDepth)))
    : 1;
  const rootDirection = direction === "incoming" || direction === "outgoing" ? direction : "both";
  const distanceById = new Map([[rootNodeId, 0]]);
  const queue = [rootNodeId];

  for (let cursor = 0; cursor < queue.length; cursor++) {
    const currentId = queue[cursor];
    const currentDepth = distanceById.get(currentId) ?? maxDepth;
    if (currentDepth >= maxDepth) continue;

    for (const edge of safeEdges) {
      const source = edge?.source;
      const target = edge?.target;
      if (!nodesById.has(source) || !nodesById.has(target) || source === target) continue;
      let neighborId = null;
      if (source === currentId) neighborId = target;
      else if (target === currentId) neighborId = source;
      if (!neighborId || distanceById.has(neighborId)) continue;

      if (currentDepth === 0 && rootDirection === "incoming" && target !== rootNodeId) continue;
      if (currentDepth === 0 && rootDirection === "outgoing" && source !== rootNodeId) continue;

      distanceById.set(neighborId, currentDepth + 1);
      queue.push(neighborId);
    }
  }

  const includedIds = new Set(distanceById.keys());
  return {
    nodes: safeNodes.filter((node) => includedIds.has(node.id)),
    edges: safeEdges.filter((edge) => includedIds.has(edge?.source) && includedIds.has(edge?.target))
  };
}
