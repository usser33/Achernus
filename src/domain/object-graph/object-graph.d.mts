export type ObjectGraphNodeType = "task" | "project" | "habit" | "goal" | "board" | "note";
export type ObjectGraphEdgeType = "native" | "vault" | "explicit" | "suggested";

export interface ObjectGraphNode {
  id: string;
  recordId: string;
  type: ObjectGraphNodeType;
  source: "native" | "vault";
  title: string;
  subtitle: string;
  status: string;
  color: string | null;
  updatedAt: number | null;
}
export interface ObjectGraphEdge {
  id: string;
  source: string;
  target: string;
  type: ObjectGraphEdgeType;
  relation: string;
}
export interface ObjectGraphSnapshot {
  version: number;
  source: "native" | "hybrid";
  generatedAt: number;
  nodes: ObjectGraphNode[];
  edges: ObjectGraphEdge[];
  counts: { nodes: number; edges: number; byType: Record<string, number> };
}
export interface ObjectGraphPosition { node: ObjectGraphNode; x: number; y: number; }
export function buildNativeObjectGraph(input?: {
  tasks?: unknown[]; projects?: unknown[]; habits?: unknown[]; goals?: unknown[]; boards?: unknown[]; dependencies?: unknown[];
}, options?: { includeArchived?: boolean }): ObjectGraphSnapshot;
export function layoutGraphNodes(nodes: ObjectGraphNode[], width?: number, height?: number): ObjectGraphPosition[];
export function getObjectGraphTypeLabel(type: ObjectGraphNodeType): string;
