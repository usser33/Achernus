import type { ObjectGraphEdge, ObjectGraphNode } from "./object-graph.mjs";
export type ObjectGraphScenarioKind = "add-relationship" | "remove-relationship" | "exclude-object";
export interface ObjectGraphScenarioInput { kind?:ObjectGraphScenarioKind; sourceId?:string; targetId?:string; relation?:string; edgeId?:string; nodeId?:string; }
export interface ObjectGraphScenarioMetrics { nodeCount:number; relationshipCount:number; connectedNodeCount:number; componentCount:number; isolatedCount:number; articulationCount:number; density:number; }
export interface ObjectGraphScenarioNodeChange {
 node:ObjectGraphNode;
 before:{degree:number;inDegree:number;outDegree:number;componentSize:number;isIsolated:boolean;isArticulationPoint:boolean;degreeCentrality:number};
 after:{degree:number;inDegree:number;outDegree:number;componentSize:number;isIsolated:boolean;isArticulationPoint:boolean;degreeCentrality:number};
 changes:string[];
}
export interface ObjectGraphScenarioResult {
 valid:boolean; kind:ObjectGraphScenarioKind; reason:string;
 before:ObjectGraphScenarioMetrics; after:ObjectGraphScenarioMetrics;
 addedNodes:ObjectGraphNode[]; removedNodes:ObjectGraphNode[]; addedEdges:ObjectGraphEdge[]; removedEdges:ObjectGraphEdge[];
 changedNodes:ObjectGraphScenarioNodeChange[];
 beforeNodes:ObjectGraphNode[]; beforeEdges:ObjectGraphEdge[]; afterNodes:ObjectGraphNode[]; afterEdges:ObjectGraphEdge[];
}
/** Compare a hypothetical add/remove relationship or temporary object exclusion. */
export function simulateObjectGraphScenario(nodes:ObjectGraphNode[],edges:ObjectGraphEdge[],scenario?:ObjectGraphScenarioInput):ObjectGraphScenarioResult;
