import { analyzeObjectGraphImpact } from "./object-graph-impact.mjs";

const list = (value) => Array.isArray(value) ? value : [];
const label = (node) => typeof node?.title === "string" ? node.title : node?.id ?? "";
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

/**
 * Build a bounded layered view of dependency propagation.
 * Each displayed object is connected to the first BFS predecessor that reached it.
 */
export function buildObjectGraphDependencyFlow(nodes, edges, rootNodeId, flow = "dependents", maxDepth = 4, options = {}) {
  const safeDepth = Math.max(1, Math.min(5, Math.floor(finite(maxDepth, 4))));
  const maxPerLevel = Math.max(1, Math.min(12, Math.floor(finite(options.maxPerLevel, 7))));
  const maxNodes = Math.max(2, Math.min(60, Math.floor(finite(options.maxNodes, 32))));
  const analysis = analyzeObjectGraphImpact(nodes, edges, rootNodeId, flow, safeDepth);
  if (!analysis.found) {
    return { found: false, root: null, flow: analysis.flow, maxDepth: safeDepth, levels: [], nodes: [], links: [], totalImpacts: 0, hiddenCount: 0, hasMore: false };
  }

  const levels = [{ depth: 0, nodes: [{ node: analysis.root, depth: 0, viaNodeId: null, edge: null }] }];
  const included = new Set([analysis.root.id]);
  const displayed = [levels[0].nodes[0]];
  for (let depth = 1; depth <= safeDepth && displayed.length < maxNodes; depth++) {
    const candidates = analysis.impacts
      .filter((item) => item.depth === depth && included.has(item.viaNodeId))
      .sort((a, b) => label(a.node).localeCompare(label(b.node)));
    const allowance = Math.min(maxPerLevel, maxNodes - displayed.length);
    const selected = candidates.slice(0, allowance);
    for (const item of selected) {
      if (included.has(item.node.id)) continue;
      included.add(item.node.id);
      displayed.push(item);
    }
    if (selected.length) levels.push({ depth, nodes: selected });
    if (displayed.length >= maxNodes) break;
  }
  const hiddenCount = Math.max(0, analysis.impacts.length - (displayed.length - 1));
  const links = displayed.filter((item) => item.depth > 0 && included.has(item.viaNodeId)).map((item) => ({
    source: item.viaNodeId,
    target: item.node.id,
    edge: item.edge,
    depth: item.depth
  }));
  return {
    found: true,
    root: analysis.root,
    flow: analysis.flow,
    maxDepth: safeDepth,
    levels,
    nodes: displayed,
    links,
    totalImpacts: analysis.impacts.length,
    hiddenCount,
    hasMore: analysis.hasMore || hiddenCount > 0
  };
}

const HEAT_SORT = (a, b) => b.score - a.score || label(a.node).localeCompare(label(b.node));

/**
 * Relative structural heat, not a task-risk or business-priority score.
 * Degree, component size and articulation status contribute to the normalized score.
 */
export function buildObjectGraphStructuralHeatmap(nodeMetrics, limit = 36) {
  const metrics = list(nodeMetrics).filter((item) => item?.node && typeof item.node.id === "string");
  const maximumDegree = Math.max(1, ...metrics.map((item) => Math.max(0, finite(item.degree, 0))));
  const maximumComponent = Math.max(1, ...metrics.map((item) => Math.max(1, finite(item.componentSize, 1))));
  const maximumRelationships = Math.max(1, ...metrics.map((item) => Math.max(0, finite(item.relationshipCount, 0))));
  const tiles = metrics.map((item) => {
    const degreeScore = Math.max(0, finite(item.degree, 0)) / maximumDegree;
    const componentScore = finite(item.degree, 0) > 0 ? Math.max(1, finite(item.componentSize, 1)) / maximumComponent : 0;
    const relationshipScore = Math.max(0, finite(item.relationshipCount, 0)) / maximumRelationships;
    const score = Math.max(0, Math.min(1,
      degreeScore * 0.55 + componentScore * 0.2 + relationshipScore * 0.1 + (item.isArticulationPoint ? 0.15 : 0)
    ));
    return {
      node: item.node,
      componentId: item.componentId ?? null,
      degree: Math.max(0, finite(item.degree, 0)),
      isArticulationPoint: item.isArticulationPoint === true,
      score,
      level: score >= 0.8 ? 4 : score >= 0.6 ? 3 : score >= 0.4 ? 2 : score >= 0.2 ? 1 : 0
    };
  }).sort(HEAT_SORT);
  const safeLimit = Math.max(1, Math.min(120, Math.floor(finite(limit, 36))));
  return { tiles: tiles.slice(0, safeLimit), total: tiles.length, hiddenCount: Math.max(0, tiles.length - safeLimit) };
}

const SORT_FIELDS = new Set(["degree", "inDegree", "outDegree", "componentSize", "degreeCentrality", "relationshipCount"]);

/** Rank graph objects using one explicit structural centrality metric. */
export function rankObjectGraphCentrality(nodeMetrics, sortBy = "degree", limit = 20) {
  const field = SORT_FIELDS.has(sortBy) ? sortBy : "degree";
  const rows = list(nodeMetrics).filter((item) => item?.node && typeof item.node.id === "string");
  const sorted = [...rows].sort((a, b) =>
    finite(b[field], 0) - finite(a[field], 0) || label(a.node).localeCompare(label(b.node))
  );
  const maximum = Math.max(0, ...sorted.map((item) => finite(item[field], 0)));
  const safeLimit = Math.max(1, Math.min(120, Math.floor(finite(limit, 20))));
  return {
    sortBy: field,
    rows: sorted.slice(0, safeLimit).map((item, index) => ({
      rank: index + 1,
      node: item.node,
      value: finite(item[field], 0),
      normalized: maximum > 0 ? finite(item[field], 0) / maximum : 0,
      metric: field
    })),
    total: sorted.length,
    hiddenCount: Math.max(0, sorted.length - safeLimit)
  };
}
