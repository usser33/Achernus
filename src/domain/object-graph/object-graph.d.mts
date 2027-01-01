export type ObjectGraphNodeType = "task" | "project" | "habit" | "goal" | "project-goal" | "milestone" | "board" | "crm-contact" | "crm-company" | "crm-deal" | "crm-activity" | "note";
export type ObjectGraphEdgeType = "native" | "vault" | "explicit" | "suggested";

export interface ObjectGraphNode {
  id: string;
  recordId: string;
  type: ObjectGraphNodeType;
  source: "native" | "vault";
  contextId?: string | null;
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
export interface ObjectGraphPosition {
  node: ObjectGraphNode;
  x: number;
  y: number;
  clusterId?: string;
  clusterName?: string;
  clusterColor?: string;
}
export interface ObjectGraphCluster {
  id: string;
  name: string;
  color: string;
  nodeIds: string[];
  size: number;
  typeCounts: Record<string, number>;
}
export interface ObjectGraphLayoutCluster extends ObjectGraphCluster {
  centerX: number;
  centerY: number;
  radius: number;
  positions: ObjectGraphPosition[];
}
export interface ObjectGraphLayout {
  positions: ObjectGraphPosition[];
  clusters: ObjectGraphLayoutCluster[];
}
export interface ObjectGraphConnection { edge: ObjectGraphEdge; node: ObjectGraphNode; direction: "incoming" | "outgoing"; }
export function buildNativeObjectGraph(input?: {
  tasks?: unknown[]; projects?: unknown[]; habits?: unknown[]; goals?: unknown[]; projectGoals?: unknown[]; milestones?: unknown[]; boards?: unknown[]; crmContacts?: unknown[]; crmCompanies?: unknown[]; crmDeals?: unknown[]; crmActivities?: unknown[]; dependencies?: unknown[]; taskTags?: unknown[];
}, options?: { includeArchived?: boolean }): ObjectGraphSnapshot;
export function buildObjectGraphClusters(nodes: ObjectGraphNode[], edges: ObjectGraphEdge[]): ObjectGraphCluster[];
export function buildObjectGraphLayout(nodes: ObjectGraphNode[], width?: number, height?: number, edges?: ObjectGraphEdge[]): ObjectGraphLayout;
export function buildObjectGraphHullPath(points: ObjectGraphPosition[], padding?: number): string;
export function buildObjectGraphEdgePath(edge: ObjectGraphEdge, positionById: Map<string, ObjectGraphPosition>, clusterById: Map<string, ObjectGraphLayoutCluster>): string;
export function layoutClassicGraphNodes(nodes: ObjectGraphNode[], width?: number, height?: number): ObjectGraphPosition[];
export function layoutGraphNodes(nodes: ObjectGraphNode[], width?: number, height?: number, edges?: ObjectGraphEdge[]): ObjectGraphPosition[];
export function getObjectGraphLabelNodeIds(nodes: ObjectGraphNode[], selectedNodeId?: string | null): Set<string>;
export function getObjectGraphConnections(snapshot: ObjectGraphSnapshot | null | undefined, nodeId: string | null | undefined): ObjectGraphConnection[];
export function getObjectGraphTypeLabel(type: ObjectGraphNodeType): string;
