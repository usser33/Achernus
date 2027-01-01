import assert from "node:assert/strict";
import test from "node:test";
import { simulateObjectGraphScenario } from "../src/domain/object-graph/object-graph-scenario.mjs";
const nodes=["a","b","c","d","e"].map(id=>({id,recordId:id,type:"task",source:"native",title:`Node ${id}`,subtitle:"",status:"",color:null,updatedAt:null}));
const edges=[{id:"ab",source:"a",target:"b",type:"native",relation:"depends-on"},{id:"bc",source:"b",target:"c",type:"native",relation:"depends-on"},{id:"de",source:"d",target:"e",type:"native",relation:"belongs-to"}];
test("simulates adding a relationship and reports changed topology without mutating input",()=>{
 const before=JSON.stringify({nodes,edges});
 const r=simulateObjectGraphScenario(nodes,edges,{kind:"add-relationship",sourceId:"c",targetId:"d",relation:"supports-task"});
 assert.equal(r.valid,true);assert.equal(r.addedEdges[0].type,"scenario");assert.equal(r.after.relationshipCount,4);assert.equal(r.before.componentCount,2);assert.equal(r.after.componentCount,1);assert.equal(r.changedNodes.length,5);assert.equal(JSON.stringify({nodes,edges}),before);
});
test("rejects self-links, duplicate relationships and unavailable endpoints",()=>{
 assert.equal(simulateObjectGraphScenario(nodes,edges,{kind:"add-relationship",sourceId:"a",targetId:"a",relation:"depends-on"}).valid,false);
 assert.equal(simulateObjectGraphScenario(nodes,edges,{kind:"add-relationship",sourceId:"a",targetId:"b",relation:"depends-on"}).valid,false);
 assert.equal(simulateObjectGraphScenario(nodes,edges,{kind:"add-relationship",sourceId:"a",targetId:"missing",relation:"depends-on"}).valid,false);
});
test("simulates removing one selected relationship while preserving endpoints",()=>{
 const r=simulateObjectGraphScenario(nodes,edges,{kind:"remove-relationship",edgeId:"bc"});
 assert.equal(r.valid,true);assert.deepEqual(r.removedEdges.map(e=>e.id),["bc"]);assert.equal(r.after.nodeCount,5);assert.equal(r.after.relationshipCount,2);assert.equal(r.after.componentCount,3);assert.deepEqual(r.afterNodes.map(n=>n.id),["a","b","c","d","e"]);
});
test("simulates excluding an object and its incident relationships",()=>{
 const r=simulateObjectGraphScenario(nodes,edges,{kind:"exclude-object",nodeId:"b"});
 assert.equal(r.valid,true);assert.deepEqual(r.removedNodes.map(n=>n.id),["b"]);assert.deepEqual(r.removedEdges.map(e=>e.id),["ab","bc"]);assert.deepEqual(r.afterNodes.map(n=>n.id),["a","c","d","e"]);assert.equal(r.after.relationshipCount,1);assert.equal(r.after.isolatedCount,2);
});
test("invalid operations return a safe unchanged comparison",()=>{
 const r=simulateObjectGraphScenario(nodes,edges,{kind:"remove-relationship",edgeId:"missing"});
 assert.equal(r.valid,false);assert.equal(r.after.nodeCount,r.before.nodeCount);assert.equal(r.after.relationshipCount,r.before.relationshipCount);assert.ok(r.reason.length>0);
});
test("simulation never changes original node and edge records",()=>{
 const before=JSON.stringify({nodes,edges});
 simulateObjectGraphScenario(nodes,edges,{kind:"exclude-object",nodeId:"a"});
 simulateObjectGraphScenario(nodes,edges,{kind:"add-relationship",sourceId:"a",targetId:"d",relation:"related-task"});
 simulateObjectGraphScenario(nodes,edges,{kind:"remove-relationship",edgeId:"de"});
 assert.equal(JSON.stringify({nodes,edges}),before);
});
test("Qubit Graph exposes scenario comparison and marks hypothetical changes",async()=>{
 const {readFile}=await import("node:fs/promises");
 const view=await readFile(new URL("../src/app/ObjectGraphView.tsx",import.meta.url),"utf8");
 const css=await readFile(new URL("../src/styles/object-graph.css",import.meta.url),"utf8");
 const docs=await readFile(new URL("../docs/OBJECT-GRAPH-SCENARIO-SIMULATION.md",import.meta.url),"utf8");
 assert.match(view,/Graph Scenario Simulation/);assert.match(view,/simulateObjectGraphScenario/);assert.match(view,/Hypothetical only/);assert.match(view,/Before scenario/);assert.match(view,/After scenario/);assert.match(css,/\.tw-object-graph-scenario/);assert.match(docs,/never persist/i);
});
