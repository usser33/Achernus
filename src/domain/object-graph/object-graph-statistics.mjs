import { analyzeObjectGraphIntelligence } from "./object-graph-intelligence.mjs";
import { getObjectGraphRelationshipCategory, getObjectGraphRelationshipCategoryLabel, getObjectGraphRelationshipOriginLabel } from "./object-graph-relationships.mjs";

const list = (value) => Array.isArray(value) ? value : [];
const label = (value, fallback) => typeof value === "string" && value.trim() ? value.trim() : fallback;
const compareLabel = (a,b) => a.label.localeCompare(b.label);

function countDistribution(items, getLabel, total) {
  const counts = new Map();
  for (const item of items) {
    const key = getLabel(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key,count]) => ({ key, label:key, count, share: total > 0 ? count / total : 0 }))
    .sort((a,b) => b.count - a.count || compareLabel(a,b));
}

function percentile(sorted, fraction) {
  if (!sorted.length) return 0;
  const index = Math.max(0, Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1));
  return sorted[index];
}

/**
 * Produce descriptive statistics for the supplied filtered object graph.
 * No records are changed. Relationship degree uses unique neighboring objects,
 * while relationship totals preserve distinct stored edge records.
 */
export function analyzeObjectGraphStatistics(nodes, edges) {
  const seenNodeIds = new Set();
  const safeNodes = list(nodes).filter((node) => {
    if (typeof node?.id !== "string" || !node.id.trim() || seenNodeIds.has(node.id)) return false;
    seenNodeIds.add(node.id);
    return true;
  });
  const nodeIds = new Set(safeNodes.map((node) => node.id));
  const rawEdges = list(edges);
  let selfLoopCount = 0;
  let outOfScopeRelationshipCount = 0;
  for (const edge of rawEdges) {
    if (typeof edge?.source !== "string" || typeof edge?.target !== "string"
      || !nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      outOfScopeRelationshipCount += 1;
    } else if (edge.source === edge.target) {
      selfLoopCount += 1;
    }
  }
  const safeEdges = rawEdges.filter((edge) =>
    typeof edge?.source === "string" && typeof edge?.target === "string"
    && edge.source !== edge.target && nodeIds.has(edge.source) && nodeIds.has(edge.target)
  );
  const signature = (edge) => [edge.source, edge.target, label(edge.relation,"related"), label(edge.type,"unknown")].join("\u0000");
  const edgeSignatures = safeEdges.map(signature);
  const uniqueEdgeCount = new Set(edgeSignatures).size;
  const duplicateRelationshipCount = safeEdges.length - uniqueEdgeCount;

  const neighbors = new Map(safeNodes.map((node) => [node.id, new Set()]));
  const incoming = new Map(safeNodes.map((node) => [node.id, new Set()]));
  const outgoing = new Map(safeNodes.map((node) => [node.id, new Set()]));
  for (const edge of safeEdges) {
    neighbors.get(edge.source).add(edge.target);
    neighbors.get(edge.target).add(edge.source);
    outgoing.get(edge.source).add(edge.target);
    incoming.get(edge.target).add(edge.source);
  }
  const degreeRows = safeNodes.map((node) => ({
    node,
    degree: neighbors.get(node.id).size,
    inDegree: incoming.get(node.id).size,
    outDegree: outgoing.get(node.id).size
  }));
  const sortedDegrees = degreeRows.map((item) => item.degree).sort((a,b) => a-b);
  const totalObjects = safeNodes.length;
  const totalRelationships = safeEdges.length;
  const connectedObjects = degreeRows.filter((item) => item.degree > 0).length;
  const intelligence = analyzeObjectGraphIntelligence(safeNodes, safeEdges);
  const largestComponent = intelligence.components[0] ?? null;
  const possiblePairs = totalObjects > 1 ? totalObjects * (totalObjects - 1) / 2 : 0;
  const degreeBuckets = [
    { key:"0", label:"0", min:0, max:0 },
    { key:"1-2", label:"1–2", min:1, max:2 },
    { key:"3-5", label:"3–5", min:3, max:5 },
    { key:"6-10", label:"6–10", min:6, max:10 },
    { key:"11+", label:"11+", min:11, max:Number.POSITIVE_INFINITY }
  ].map((bucket) => {
    const count = sortedDegrees.filter((degree) => degree >= bucket.min && degree <= bucket.max).length;
    return { ...bucket, count, share: totalObjects > 0 ? count / totalObjects : 0 };
  });
  const relationshipCategoryDistribution = countDistribution(safeEdges,
    (edge) => getObjectGraphRelationshipCategoryLabel(getObjectGraphRelationshipCategory(edge)), totalRelationships);
  const relationshipOriginDistribution = countDistribution(safeEdges,
    (edge) => getObjectGraphRelationshipOriginLabel(label(edge.type,"unknown")), totalRelationships);
  const relationshipTypeDistribution = countDistribution(safeEdges,
    (edge) => label(edge.relation,"Related"), totalRelationships);
  return {
    objectCount: totalObjects,
    relationshipCount: totalRelationships,
    uniqueRelationshipCount: uniqueEdgeCount,
    duplicateRelationshipCount,
    outOfScopeRelationshipCount,
    selfLoopCount,
    connectedObjectCount: connectedObjects,
    isolatedObjectCount: totalObjects - connectedObjects,
    connectedObjectShare: totalObjects > 0 ? connectedObjects / totalObjects : 0,
    averageDegree: totalObjects > 0 ? degreeRows.reduce((sum,item) => sum + item.degree,0) / totalObjects : 0,
    medianDegree: percentile(sortedDegrees,0.5),
    p95Degree: percentile(sortedDegrees,0.95),
    maxDegree: sortedDegrees.at(-1) ?? 0,
    averageInDegree: totalObjects > 0 ? degreeRows.reduce((sum,item) => sum + item.inDegree,0) / totalObjects : 0,
    averageOutDegree: totalObjects > 0 ? degreeRows.reduce((sum,item) => sum + item.outDegree,0) / totalObjects : 0,
    density: possiblePairs > 0 ? new Set(safeEdges.map((edge) => [edge.source,edge.target].sort().join("\u0000"))).size / possiblePairs : 0,
    componentCount: intelligence.componentCount,
    largestComponentSize: largestComponent?.size ?? 0,
    largestComponentShare: totalObjects > 0 ? (largestComponent?.size ?? 0) / totalObjects : 0,
    degreeBuckets,
    byObjectType: countDistribution(safeNodes, (node) => label(node.type,"Unknown"), totalObjects),
    bySource: countDistribution(safeNodes, (node) => label(node.source,"Unknown"), totalObjects),
    byStatus: countDistribution(safeNodes, (node) => label(node.status,"Unspecified"), totalObjects),
    byRelationshipCategory: relationshipCategoryDistribution,
    byRelationshipOrigin: relationshipOriginDistribution,
    byRelationshipType: relationshipTypeDistribution,
    topDegrees: [...degreeRows].sort((a,b) => b.degree-a.degree || label(a.node.title,a.node.id).localeCompare(label(b.node.title,b.node.id))).slice(0,8)
  };
}
