import { analyzeObjectGraphIntelligence } from "./object-graph-intelligence.mjs";
const list = (value) => Array.isArray(value) ? value : [];
const titleOf = (node) => typeof node?.title === "string" ? node.title : node?.id ?? "";
function summarize(nodes, edges) {
  const a = analyzeObjectGraphIntelligence(nodes, edges);
  return { nodeCount:a.nodeCount, relationshipCount:a.relationshipCount, connectedNodeCount:a.connectedNodeCount, componentCount:a.componentCount, isolatedCount:a.isolatedCount, articulationCount:a.articulationCount, density:a.density };
}
function compareNodeMetrics(beforeNodes, beforeEdges, afterNodes, afterEdges) {
  const before=analyzeObjectGraphIntelligence(beforeNodes,beforeEdges);
  const after=analyzeObjectGraphIntelligence(afterNodes,afterEdges);
  const nextById=new Map(after.nodeMetrics.map(x=>[x.node.id,x]));
  return before.nodeMetrics.flatMap(previous=>{
    const next=nextById.get(previous.node.id); if(!next)return [];
    const changes=[];
    if(previous.degree!==next.degree)changes.push("degree");
    if(previous.inDegree!==next.inDegree)changes.push("in-degree");
    if(previous.outDegree!==next.outDegree)changes.push("out-degree");
    if(previous.componentSize!==next.componentSize)changes.push("component-size");
    if(previous.isIsolated!==next.isIsolated)changes.push("isolation");
    if(previous.isArticulationPoint!==next.isArticulationPoint)changes.push("connector-status");
    if(previous.degreeCentrality!==next.degreeCentrality)changes.push("centrality");
    return changes.length?[{node:previous.node,before:previous,after:next,changes}]:[];
  }).sort((a,b)=>titleOf(a.node).localeCompare(titleOf(b.node)));
}
/** Build a comparison-only projection; the source snapshot is never mutated. */
export function simulateObjectGraphScenario(nodes, edges, scenario={}) {
  const safeNodes=list(nodes);
  const safeEdges=list(edges);
  const nodesById=new Map(safeNodes.filter(n=>typeof n?.id==="string").map(n=>[n.id,n]));
  const validEdges=safeEdges.filter(e=>typeof e?.source==="string"&&typeof e?.target==="string"&&nodesById.has(e.source)&&nodesById.has(e.target));
  const kind=["add-relationship","remove-relationship","exclude-object"].includes(scenario?.kind)?scenario.kind:"add-relationship";
  const invalid=reason=>({valid:false,kind,reason,before:summarize(safeNodes,validEdges),after:summarize(safeNodes,validEdges),addedNodes:[],removedNodes:[],addedEdges:[],removedEdges:[],changedNodes:[],beforeNodes:safeNodes,beforeEdges:validEdges,afterNodes:safeNodes,afterEdges:validEdges});
  let afterNodes=safeNodes, afterEdges=validEdges, addedNodes=[], removedNodes=[], addedEdges=[], removedEdges=[];
  if(kind==="add-relationship"){
    const source=scenario.sourceId,target=scenario.targetId,relation=typeof scenario.relation==="string"?scenario.relation.trim():"";
    if(!nodesById.has(source)||!nodesById.has(target))return invalid("Choose two objects that exist in the current graph.");
    if(source===target)return invalid("An object cannot be connected to itself in this scenario.");
    if(!relation)return invalid("Choose a relationship type for the hypothetical connection.");
    if(validEdges.some(e=>e.source===source&&e.target===target&&e.relation===relation))return invalid("This exact relationship already exists in the current graph.");
    addedEdges=[{id:`scenario:${source}|${relation}|${target}`,source,target,type:"scenario",relation,scenarioOnly:true}];
    afterEdges=[...validEdges,...addedEdges];
  } else if(kind==="remove-relationship"){
    const edge=validEdges.find(e=>e.id===scenario.edgeId);
    if(!edge)return invalid("Choose an existing relationship from the current graph.");
    removedEdges=[edge]; afterEdges=validEdges.filter(e=>e.id!==edge.id);
  } else {
    const node=nodesById.get(scenario.nodeId);
    if(!node)return invalid("Choose an object that exists in the current graph.");
    removedNodes=[node];
    const ids=new Set(safeNodes.filter(n=>n.id!==node.id).map(n=>n.id));
    afterNodes=safeNodes.filter(n=>n.id!==node.id);
    removedEdges=validEdges.filter(e=>e.source===node.id||e.target===node.id);
    afterEdges=validEdges.filter(e=>ids.has(e.source)&&ids.has(e.target));
  }
  return {valid:true,kind,reason:"",before:summarize(safeNodes,validEdges),after:summarize(afterNodes,afterEdges),addedNodes,removedNodes,addedEdges,removedEdges,changedNodes:compareNodeMetrics(safeNodes,validEdges,afterNodes,afterEdges),beforeNodes:safeNodes,beforeEdges:validEdges,afterNodes,afterEdges};
}
