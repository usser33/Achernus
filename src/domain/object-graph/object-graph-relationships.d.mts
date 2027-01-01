export type ObjectGraphRelationshipCategory =
  | "structure"
  | "dependency"
  | "support"
  | "vault-links"
  | "association";

export type ObjectGraphRelationshipDirection = "both" | "incoming" | "outgoing";

export interface ObjectGraphRelationshipEdge {
  id?: string;
  source?: string;
  target?: string;
  type?: string;
  relation?: string;
}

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
  edge: ObjectGraphRelationshipEdge | string
): ObjectGraphRelationshipCategory;

export function getObjectGraphRelationshipCategoryLabel(category: string): string;
export function getObjectGraphRelationshipOriginLabel(origin: string): string;
export function getObjectGraphRelationshipLabel(relation: string): string;

export function getObjectGraphRelationshipFilterOptions(
  edges: ObjectGraphRelationshipEdge[]
): ObjectGraphRelationshipFilterOptions;

export function filterObjectGraphEdges(
  edges: ObjectGraphRelationshipEdge[],
  filters?: ObjectGraphRelationshipFilters | null
): ObjectGraphRelationshipEdge[];
