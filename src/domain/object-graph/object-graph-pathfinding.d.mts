import type { ObjectGraphEdge, ObjectGraphNode } from "./object-graph.mjs";

export interface ObjectGraphRelationshipPath {
  found: boolean;
  nodes: ObjectGraphNode[];
  edges: ObjectGraphEdge[];
  distance: number | null;
}

/** Find a shortest path through directed edges, or both endpoints when requested. */
export function findObjectGraphRelationshipPath(
  nodes: ObjectGraphNode[],
  edges: ObjectGraphEdge[],
  startNodeId: string | null | undefined,
  endNodeId: string | null | undefined,
  direction?: "directed" | "both"
): ObjectGraphRelationshipPath;
