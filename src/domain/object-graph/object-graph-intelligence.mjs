const list = (value) => Array.isArray(value) ? value : [];
const titleOf = (node) => typeof node?.title === "string" ? node.title : node?.id ?? "";

/**
 * Analyze the undirected connectivity structure of a filtered object graph.
 * Stored edge direction is retained for in/out degree metrics; weak components
 * and articulation points intentionally treat links as undirected.
 */
export function analyzeObjectGraphIntelligence(nodes, edges) {
  const safeNodes = list(nodes).filter((node) => typeof node?.id === "string");
  const safeEdges = list(edges).filter((edge) =>
    typeof edge?.source === "string"
    && typeof edge?.target === "string"
    && edge.source !== edge.target
  );
  const nodesById = new Map(safeNodes.map((node) => [node.id, node]));
  const neighbors = new Map(safeNodes.map((node) => [node.id, new Set()]));
  const incoming = new Map(safeNodes.map((node) => [node.id, new Set()]));
  const outgoing = new Map(safeNodes.map((node) => [node.id, new Set()]));
  const incidentRelationshipCount = new Map(safeNodes.map((node) => [node.id, 0]));
  const uniquePairs = new Set();

  for (const edge of safeEdges) {
    if (!nodesById.has(edge.source) || !nodesById.has(edge.target)) continue;
    neighbors.get(edge.source).add(edge.target);
    neighbors.get(edge.target).add(edge.source);
    outgoing.get(edge.source).add(edge.target);
    incoming.get(edge.target).add(edge.source);
    incidentRelationshipCount.set(edge.source, incidentRelationshipCount.get(edge.source) + 1);
    incidentRelationshipCount.set(edge.target, incidentRelationshipCount.get(edge.target) + 1);
    const pair = [edge.source, edge.target].sort().join("\u0000");
    uniquePairs.add(pair);
  }

  // Weakly connected components include isolated objects as single-node groups.
  const componentById = new Map();
  const components = [];
  for (const node of safeNodes) {
    if (componentById.has(node.id)) continue;
    const componentIndex = components.length + 1;
    const componentId = `component-${componentIndex}`;
    const queue = [node.id];
    componentById.set(node.id, componentId);
    const nodeIds = [];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor];
      nodeIds.push(current);
      for (const neighborId of neighbors.get(current) ?? []) {
        if (componentById.has(neighborId)) continue;
        componentById.set(neighborId, componentId);
        queue.push(neighborId);
      }
    }
    components.push({
      id: componentId,
      size: nodeIds.length,
      nodeIds,
      nodeTitles: nodeIds.map((id) => titleOf(nodesById.get(id)))
    });
  }

  // Tarjan's algorithm identifies articulation points (structural connectors).
  const discovery = new Map();
  const low = new Map();
  const parent = new Map();
  const articulationIds = new Set();
  let clock = 0;
  const visit = (nodeId) => {
    discovery.set(nodeId, ++clock);
    low.set(nodeId, discovery.get(nodeId));
    let childCount = 0;
    for (const neighborId of neighbors.get(nodeId) ?? []) {
      if (!discovery.has(neighborId)) {
        parent.set(neighborId, nodeId);
        childCount += 1;
        visit(neighborId);
        low.set(nodeId, Math.min(low.get(nodeId), low.get(neighborId)));
        if (!parent.has(nodeId) && childCount > 1) articulationIds.add(nodeId);
        if (parent.has(nodeId) && low.get(neighborId) >= discovery.get(nodeId)) articulationIds.add(nodeId);
      } else if (parent.get(nodeId) !== neighborId) {
        low.set(nodeId, Math.min(low.get(nodeId), discovery.get(neighborId)));
      }
    }
  };
  for (const node of safeNodes) {
    if (!discovery.has(node.id)) visit(node.id);
  }

  const totalNodes = safeNodes.length;
  const nodeMetrics = safeNodes.map((node) => {
    const degree = neighbors.get(node.id).size;
    const componentId = componentById.get(node.id);
    const componentSize = components.find((component) => component.id === componentId)?.size ?? 1;
    return {
      node,
      degree,
      inDegree: incoming.get(node.id).size,
      outDegree: outgoing.get(node.id).size,
      relationshipCount: incidentRelationshipCount.get(node.id),
      componentId,
      componentSize,
      isIsolated: degree === 0,
      isArticulationPoint: articulationIds.has(node.id),
      degreeCentrality: totalNodes > 1 ? degree / (totalNodes - 1) : 0
    };
  });
  const byImportance = (left, right) =>
    right.degree - left.degree || titleOf(left.node).localeCompare(titleOf(right.node));
  const isolatedNodes = nodeMetrics
    .filter((metric) => metric.isIsolated)
    .sort((left, right) => titleOf(left.node).localeCompare(titleOf(right.node)));
  const hubs = nodeMetrics.filter((metric) => !metric.isIsolated).sort(byImportance).slice(0, 5);
  const articulationPoints = nodeMetrics
    .filter((metric) => metric.isArticulationPoint)
    .sort(byImportance);
  const possiblePairs = totalNodes > 1 ? totalNodes * (totalNodes - 1) / 2 : 0;

  return {
    nodeCount: totalNodes,
    relationshipCount: safeEdges.filter((edge) => nodesById.has(edge.source) && nodesById.has(edge.target)).length,
    connectedNodeCount: totalNodes - isolatedNodes.length,
    componentCount: components.length,
    isolatedCount: isolatedNodes.length,
    articulationCount: articulationPoints.length,
    density: possiblePairs > 0 ? uniquePairs.size / possiblePairs : 0,
    components: components.sort((left, right) => right.size - left.size || left.id.localeCompare(right.id)),
    isolatedNodes,
    hubs,
    articulationPoints,
    nodeMetrics
  };
}
