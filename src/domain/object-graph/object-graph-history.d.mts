import type { ObjectGraphNode, ObjectGraphEdge } from "./object-graph.mjs";

export const OBJECT_GRAPH_ANALYTICS_HISTORY_LIMIT: 120;
export interface ObjectGraphAnalyticsDistribution {
  key:string; label:string; count:number; share:number;
}
export interface ObjectGraphAnalyticsScope {
  objectType:string;
  relationshipCategory:string;
  relationshipOrigin:string;
  relationshipType:string;
  visibleNodeLimit:number;
  includeArchived:boolean;
  vaultEnabled:boolean;
  vaultScope:string;
}
export interface ObjectGraphAnalyticsMetrics {
  objectCount:number;
  relationshipCount:number;
  uniqueRelationshipCount:number;
  duplicateRelationshipCount:number;
  outOfScopeRelationshipCount:number;
  selfLoopCount:number;
  connectedObjectCount:number;
  isolatedObjectCount:number;
  connectedObjectShare:number;
  averageDegree:number;
  medianDegree:number;
  p95Degree:number;
  maxDegree:number;
  averageInDegree:number;
  averageOutDegree:number;
  density:number;
  componentCount:number;
  largestComponentSize:number;
  largestComponentShare:number;
}
export interface ObjectGraphAnalyticsDistributions {
  degreeBuckets:ObjectGraphAnalyticsDistribution[];
  byObjectType:ObjectGraphAnalyticsDistribution[];
  bySource:ObjectGraphAnalyticsDistribution[];
  byStatus:ObjectGraphAnalyticsDistribution[];
  byRelationshipCategory:ObjectGraphAnalyticsDistribution[];
  byRelationshipOrigin:ObjectGraphAnalyticsDistribution[];
  byRelationshipType:ObjectGraphAnalyticsDistribution[];
}
export interface ObjectGraphAnalyticsSnapshot {
  id:string;
  capturedAt:number;
  label:string;
  scope:ObjectGraphAnalyticsScope;
  metrics:ObjectGraphAnalyticsMetrics;
  distributions:ObjectGraphAnalyticsDistributions;
}
export interface ObjectGraphAnalyticsHistory { version:1; snapshots:ObjectGraphAnalyticsSnapshot[]; }
export type ObjectGraphAnalyticsMetric = keyof ObjectGraphAnalyticsMetrics;
export interface ObjectGraphAnalyticsTrendPoint {
  id:string; capturedAt:number; label:string; value:number;
}
export function normalizeObjectGraphAnalyticsHistory(value:unknown):ObjectGraphAnalyticsHistory;
export function createObjectGraphAnalyticsSnapshot(
  nodes:ObjectGraphNode[],edges:ObjectGraphEdge[],
  options?:{id?:string;capturedAt?:number;label?:string;scope?:Partial<ObjectGraphAnalyticsScope>}
):ObjectGraphAnalyticsSnapshot|null;
export function appendObjectGraphAnalyticsSnapshot(history:unknown,snapshot:ObjectGraphAnalyticsSnapshot):ObjectGraphAnalyticsHistory;
export function removeObjectGraphAnalyticsSnapshot(history:unknown,snapshotId:string):ObjectGraphAnalyticsHistory;
export interface ObjectGraphAnalyticsComparisonMetric {
  key:ObjectGraphAnalyticsMetric; label:string; format:"count"|"decimal"|"percent";
  before:number; after:number; delta:number; percentChange:number|null;
}
export interface ObjectGraphAnalyticsComparisonDistribution {
  key:keyof ObjectGraphAnalyticsDistributions;
  rows:Array<{key:string;label:string;before:number;after:number;delta:number}>;
}
export interface ObjectGraphAnalyticsComparison {
  valid:boolean; older:ObjectGraphAnalyticsSnapshot|null; newer:ObjectGraphAnalyticsSnapshot|null;
  metrics:ObjectGraphAnalyticsComparisonMetric[];
  distributions:ObjectGraphAnalyticsComparisonDistribution[];
}
export function compareObjectGraphAnalyticsSnapshots(
  older:ObjectGraphAnalyticsSnapshot,newer:ObjectGraphAnalyticsSnapshot
):ObjectGraphAnalyticsComparison;
export function buildObjectGraphAnalyticsTrend(
  history:unknown,metric?:ObjectGraphAnalyticsMetric
):{metric:ObjectGraphAnalyticsMetric;points:ObjectGraphAnalyticsTrendPoint[]};
