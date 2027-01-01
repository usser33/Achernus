import type { ObjectGraphEdge, ObjectGraphNode } from "./object-graph.mjs";

export interface ObjectGraphImpactItem {
  node: ObjectGraphNode;
  depth: number;
  viaNodeId: string;
  edge: ObjectGraphEdge;
}
export interface ObjectGraphImpactContextRelationship {
  anchorNode: ObjectGraphNode;
  edge: ObjectGraphEdge;
  direction: "incoming" | "outgoing";
}
export interface ObjectGraphImpactContextNode {
  node: ObjectGraphNode;
  relationships: ObjectGraphImpactContextRelationship[];
}
export interface ObjectGraphImpactLevel {
  depth: number;
  items: ObjectGraphImpactItem[];
}
export interface ObjectGraphImpactAnalysis {
  found: boolean;
  root: ObjectGraphNode | null;
  flow: "dependents" | "prerequisites";
  maxDepth: number;
  impacts: ObjectGraphImpactItem[];
  direct: ObjectGraphImpactItem[];
  indirect: ObjectGraphImpactItem[];
  levels: ObjectGraphImpactLevel[];
  /** Related through non-dependency links; never counted as propagated impact. */
  relatedContext: ObjectGraphImpactContextNode[];
  dependencyEdgeCount: number;
  hasMore: boolean;
}
/** Trace dependency-only impact; non-dependency relationships remain contextual. */
export function analyzeObjectGraphImpact(
  nodes: ObjectGraphNode[],
  edges: ObjectGraphEdge[],
  rootNodeId: string | null | undefined,
  flow?: "dependents" | "prerequisites",
  maxDepth?: number
): ObjectGraphImpactAnalysis;
