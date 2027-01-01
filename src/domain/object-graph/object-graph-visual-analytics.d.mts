import type { ObjectGraphEdge, ObjectGraphNode } from "./object-graph.mjs";
import type { ObjectGraphNodeIntelligence } from "./object-graph-intelligence.mjs";
import type { ObjectGraphImpactFlow } from "./object-graph-impact.mjs";

export interface ObjectGraphDependencyFlowItem {
  node: ObjectGraphNode;
  depth: number;
  viaNodeId: string | null;
  edge: ObjectGraphEdge | null;
}
export interface ObjectGraphDependencyFlowLevel { depth:number; nodes:ObjectGraphDependencyFlowItem[]; }
export interface ObjectGraphDependencyFlowLink { source:string; target:string; edge:ObjectGraphEdge; depth:number; }
export interface ObjectGraphDependencyFlow {
  found:boolean; root:ObjectGraphNode|null; flow:ObjectGraphImpactFlow; maxDepth:number;
  levels:ObjectGraphDependencyFlowLevel[]; nodes:ObjectGraphDependencyFlowItem[];
  links:ObjectGraphDependencyFlowLink[]; totalImpacts:number; hiddenCount:number; hasMore:boolean;
}
export interface ObjectGraphDependencyFlowOptions { maxPerLevel?:number; maxNodes?:number; }
export function buildObjectGraphDependencyFlow(
  nodes:ObjectGraphNode[], edges:ObjectGraphEdge[], rootNodeId:string,
  flow?:ObjectGraphImpactFlow, maxDepth?:number, options?:ObjectGraphDependencyFlowOptions
):ObjectGraphDependencyFlow;

export interface ObjectGraphHeatTile {
  node:ObjectGraphNode; componentId:string|null; degree:number; isArticulationPoint:boolean; score:number; level:0|1|2|3|4;
}
export interface ObjectGraphStructuralHeatmap { tiles:ObjectGraphHeatTile[]; total:number; hiddenCount:number; }
export function buildObjectGraphStructuralHeatmap(nodeMetrics:ObjectGraphNodeIntelligence[],limit?:number):ObjectGraphStructuralHeatmap;

export type ObjectGraphCentralityMetric = "degree"|"inDegree"|"outDegree"|"componentSize"|"degreeCentrality"|"relationshipCount";
export interface ObjectGraphCentralityRank {
  rank:number; node:ObjectGraphNode; value:number; normalized:number; metric:ObjectGraphCentralityMetric;
}
export interface ObjectGraphCentralityRanking {
  sortBy:ObjectGraphCentralityMetric; rows:ObjectGraphCentralityRank[]; total:number; hiddenCount:number;
}
export function rankObjectGraphCentrality(
  nodeMetrics:ObjectGraphNodeIntelligence[],sortBy?:ObjectGraphCentralityMetric,limit?:number
):ObjectGraphCentralityRanking;
