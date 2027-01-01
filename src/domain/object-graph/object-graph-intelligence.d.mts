import type { ObjectGraphEdge, ObjectGraphNode } from "./object-graph.mjs";

export interface ObjectGraphNodeIntelligence {
  node: ObjectGraphNode;
  degree: number;
  inDegree: number;
  outDegree: number;
  relationshipCount: number;
  componentId: string;
  componentSize: number;
  isIsolated: boolean;
  isArticulationPoint: boolean;
  degreeCentrality: number;
}

export interface ObjectGraphStructuralComponent {
  id: string;
  size: number;
  nodeIds: string[];
  nodeTitles: string[];
}

export interface ObjectGraphIntelligence {
  nodeCount: number;
  relationshipCount: number;
  connectedNodeCount: number;
  componentCount: number;
  isolatedCount: number;
  articulationCount: number;
  /** Unique undirected links / possible undirected node pairs, in [0, 1]. */
  density: number;
  components: ObjectGraphStructuralComponent[];
  isolatedNodes: ObjectGraphNodeIntelligence[];
  hubs: ObjectGraphNodeIntelligence[];
  articulationPoints: ObjectGraphNodeIntelligence[];
  nodeMetrics: ObjectGraphNodeIntelligence[];
}

/**
 * Analyze directed degree and weak connectivity of the supplied graph projection.
 * Component and articulation analysis treats each relationship as undirected.
 */
export function analyzeObjectGraphIntelligence(
  nodes: ObjectGraphNode[],
  edges: ObjectGraphEdge[]
): ObjectGraphIntelligence;
