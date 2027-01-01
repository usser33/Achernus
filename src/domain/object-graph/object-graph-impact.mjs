const list = (value) => Array.isArray(value) ? value : [];
const label = (node) => typeof node?.title === "string" ? node.title : node?.id ?? "";
const isDependency = (edge) => typeof edge?.relation === "string" && edge.relation.toLowerCase().startsWith("depends");

/**
 * Trace transitive dependency impact from a selected object.
 * Dependents walks dependency edges backwards: if A depends on B, changing B
 * reaches A. Prerequisites follows the stored source -> target direction.
 * Non-dependency links are reported separately as context.
 */
export function analyzeObjectGraphImpact(nodes, edges, rootNodeId, flow = "dependents", maxDepth = 3) {
  const safeNodes = list(nodes).filter((node) => typeof node?.id === "string");
  const nodesById = new Map(safeNodes.map((node) => [node.id, node]));
  const validEdges = list(edges).filter((edge) =>
    typeof edge?.source === "string" && typeof edge?.target === "string"
    && edge.source !== edge.target && nodesById.has(edge.source) && nodesById.has(edge.target)
  );
  const safeFlow = flow === "prerequisites" ? "prerequisites" : "dependents";
  const empty = {
    found: false, root: null, flow: safeFlow, maxDepth: 1, impacts: [], direct: [],
    indirect: [], levels: [], relatedContext: [], dependencyEdgeCount: 0, hasMore: false
  };
  if (typeof rootNodeId !== "string" || !nodesById.has(rootNodeId)) return empty;

  const numericDepth = Number(maxDepth);
  const depthLimit = Number.isFinite(numericDepth) ? Math.max(1, Math.min(5, Math.floor(numericDepth))) : 3;
  const dependencyEdges = validEdges.filter(isDependency);
  const adjacency = new Map();
  for (const edge of dependencyEdges) {
    const from = safeFlow === "dependents" ? edge.target : edge.source;
    const to = safeFlow === "dependents" ? edge.source : edge.target;
    if (!adjacency.has(from)) adjacency.set(from, []);
    adjacency.get(from).push({ nodeId: to, edge });
  }

  const visited = new Set([rootNodeId]);
  const queue = [rootNodeId];
  const depthById = new Map([[rootNodeId, 0]]);
  const impactById = new Map();
  let hasMore = false;
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const currentId = queue[cursor];
    const currentDepth = depthById.get(currentId) ?? depthLimit;
    const steps = adjacency.get(currentId) ?? [];
    if (currentDepth >= depthLimit) {
      if (steps.some((step) => !visited.has(step.nodeId))) hasMore = true;
      continue;
    }
    for (const step of steps) {
      if (visited.has(step.nodeId)) continue;
      visited.add(step.nodeId);
      depthById.set(step.nodeId, currentDepth + 1);
      impactById.set(step.nodeId, {
        node: nodesById.get(step.nodeId),
        depth: currentDepth + 1,
        viaNodeId: currentId,
        edge: step.edge
      });
      queue.push(step.nodeId);
    }
  }

  const impacts = [...impactById.values()];
  const direct = impacts.filter((item) => item.depth === 1);
  const indirect = impacts.filter((item) => item.depth > 1);
  const levelMap = new Map();
  for (const item of impacts) {
    if (!levelMap.has(item.depth)) levelMap.set(item.depth, []);
    levelMap.get(item.depth).push(item);
  }
  const levels = [...levelMap.entries()].sort((a, b) => a[0] - b[0]).map(([depth, items]) => ({ depth, items }));

  // Context is shown separately. It never contributes to dependency propagation.
  const impactIds = new Set([rootNodeId, ...impactById.keys()]);
  const contextById = new Map();
  const anchors = [nodesById.get(rootNodeId), ...impacts.map((item) => item.node)];
  for (const anchorNode of anchors) {
    for (const edge of validEdges) {
      if (isDependency(edge)) continue;
      let relatedId = null;
      if (edge.source === anchorNode.id) relatedId = edge.target;
      else if (edge.target === anchorNode.id) relatedId = edge.source;
      if (!relatedId || impactIds.has(relatedId)) continue;
      if (!contextById.has(relatedId)) contextById.set(relatedId, { node: nodesById.get(relatedId), relationships: [] });
      const context = contextById.get(relatedId);
      if (!context.relationships.some((item) => item.edge.id === edge.id && item.anchorNode.id === anchorNode.id)) {
        context.relationships.push({
          anchorNode, edge,
          direction: edge.source === anchorNode.id ? "outgoing" : "incoming"
        });
      }
    }
  }
  const relatedContext = [...contextById.values()].sort((a, b) => label(a.node).localeCompare(label(b.node)));
  return {
    found: true, root: nodesById.get(rootNodeId), flow: safeFlow, maxDepth: depthLimit,
    impacts, direct, indirect, levels, relatedContext,
    dependencyEdgeCount: dependencyEdges.length, hasMore
  };
}
