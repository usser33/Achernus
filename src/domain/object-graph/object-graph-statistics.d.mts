import type { ObjectGraphEdge, ObjectGraphNode } from "./object-graph.mjs";

export interface ObjectGraphStatisticsDistribution {
  key:string;
  label:string;
  count:number;
  share:number;
}
export interface ObjectGraphDegreeBucket extends ObjectGraphStatisticsDistribution {
  min:number;
  max:number;
}
export interface ObjectGraphDegreeRow {
  node:ObjectGraphNode;
  degree:number;
  inDegree:number;
  outDegree:number;
}
export interface ObjectGraphStatistics {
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
  degreeBuckets:ObjectGraphDegreeBucket[];
  byObjectType:ObjectGraphStatisticsDistribution[];
  bySource:ObjectGraphStatisticsDistribution[];
  byStatus:ObjectGraphStatisticsDistribution[];
  byRelationshipCategory:ObjectGraphStatisticsDistribution[];
  byRelationshipOrigin:ObjectGraphStatisticsDistribution[];
  byRelationshipType:ObjectGraphStatisticsDistribution[];
  topDegrees:ObjectGraphDegreeRow[];
}
/** Compute read-only descriptive statistics for a filtered Object Graph snapshot. */
export function analyzeObjectGraphStatistics(nodes:ObjectGraphNode[],edges:ObjectGraphEdge[]):ObjectGraphStatistics;
