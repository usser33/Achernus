const list = (value) => Array.isArray(value) ? value : [];

/**
 * Find a deterministic shortest relationship path between two graph objects.
 * Edges are treated as directed by default; direction="both" allows traversal
 * from either endpoint. The input projection is never mutated.
 */
export function findObjectGraphRelationshipPath(nodes, edges, startNodeId, endNodeId, direction = "directed") {
  const safeNodes = list(nodes);
  const safeEdges = list(edges);
  const nodesById = new Map(safeNodes.filter((node) => typeof node?.id === "string").map((node) => [node.id, node]));
  const empty = { found: false, nodes: [], edges: [], distance: null };
  if (typeof startNodeId !== "string" || typeof endNodeId !== "string"
    || !nodesById.has(startNodeId) || !nodesById.has(endNodeId)) return empty;
  if (startNodeId === endNodeId) {
    return { found: true, nodes: [nodesById.get(startNodeId)], edges: [], distance: 0 };
  }

  const adjacency = new Map();
  for (const edge of safeEdges) {
    if (!nodesById.has(edge?.source) || !nodesById.has(edge?.target) || edge.source === edge.target) continue;
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, []);
    adjacency.get(edge.source).push({ nodeId: edge.target, edge });
    if (direction === "both") {
      if (!adjacency.has(edge.target)) adjacency.set(edge.target, []);
      adjacency.get(edge.target).push({ nodeId: edge.source, edge });
    }
  }

  const queue = [startNodeId];
  const visited = new Set([startNodeId]);
  const previous = new Map();
  for (let cursor = 0; cursor < queue.length && !visited.has(endNodeId); cursor++) {
    const current = queue[cursor];
    for (const step of adjacency.get(current) ?? []) {
      if (visited.has(step.nodeId)) continue;
      visited.add(step.nodeId);
      previous.set(step.nodeId, { from: current, edge: step.edge });
      queue.push(step.nodeId);
      if (step.nodeId === endNodeId) break;
    }
  }
  if (!visited.has(endNodeId)) return empty;

  const pathNodeIds = [endNodeId];
  const pathEdges = [];
  let current = endNodeId;
  while (current !== startNodeId) {
    const step = previous.get(current);
    if (!step) return empty;
    pathEdges.push(step.edge);
    current = step.from;
    pathNodeIds.push(current);
  }
  pathNodeIds.reverse();
  pathEdges.reverse();
  return {
    found: true,
    nodes: pathNodeIds.map((id) => nodesById.get(id)),
    edges: pathEdges,
    distance: pathEdges.length
  };
}
