import type { ObjectGraphEdge } from "./object-graph.mjs";

export type ObjectGraphRelationshipCategory =
  | "structure"
  | "dependency"
  | "support"
  | "vault-links"
  | "association";

export type ObjectGraphRelationshipDirection = "both" | "incoming" | "outgoing";

export interface ObjectGraphRelationshipFilterOptions {
  categories: ObjectGraphRelationshipCategory[];
  origins: string[];
  relations: string[];
}

export interface ObjectGraphRelationshipFilters {
  category?: string;
  origin?: string;
  relation?: string;
  direction?: ObjectGraphRelationshipDirection;
  selectedNodeId?: string | null;
}

export function getObjectGraphRelationshipCategory(
  edge: ObjectGraphEdge | string
): ObjectGraphRelationshipCategory;

export function getObjectGraphRelationshipCategoryLabel(category: string): string;
export function getObjectGraphRelationshipOriginLabel(origin: string): string;
export function getObjectGraphRelationshipLabel(relation: string): string;

export function getObjectGraphRelationshipFilterOptions(
  edges: ObjectGraphEdge[]
): ObjectGraphRelationshipFilterOptions;

export function filterObjectGraphEdges(
  edges: ObjectGraphEdge[],
  filters?: ObjectGraphRelationshipFilters | null
): ObjectGraphEdge[];


import type { ObjectGraphNode } from "./object-graph.mjs";

export const OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH: 3;

export interface ObjectGraphNeighborhood {
  nodes: ObjectGraphNode[];
  edges: ObjectGraphEdge[];
}

export function getObjectGraphNeighborhood(
  nodes: ObjectGraphNode[],
  edges: ObjectGraphEdge[],
  rootNodeId: string | null | undefined,
  depth?: number,
  direction?: ObjectGraphRelationshipDirection
): ObjectGraphNeighborhood;
