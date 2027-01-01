import assert from "node:assert/strict";
import test from "node:test";
import { analyzeObjectGraphStatistics } from "../src/domain/object-graph/object-graph-statistics.mjs";

const nodes=[
 {id:"a",type:"task",source:"native",status:"todo",title:"Alpha"},
 {id:"b",type:"task",source:"native",status:"done",title:"Beta"},
 {id:"c",type:"project",source:"native",status:"active",title:"Gamma"},
 {id:"d",type:"note",source:"vault",status:"Unspecified",title:"Delta"},
 {id:"e",type:"crm-contact",source:"vault",status:"active",title:"Epsilon"}
];
const edges=[
 {id:"ab",source:"a",target:"b",type:"native",relation:"depends-on"},
 {id:"ac",source:"a",target:"c",type:"native",relation:"supports-project"},
 {id:"ba",source:"b",target:"a",type:"native",relation:"depends-on"},
 {id:"de",source:"d",target:"e",type:"vault",relation:"links-to"},
 {id:"de-duplicate",source:"d",target:"e",type:"vault",relation:"links-to"},
 {id:"aa",source:"a",target:"a",type:"native",relation:"related-task"},
 {id:"dangling",source:"a",target:"missing",type:"native",relation:"depends-on"}
];
test("computes global counts, connectivity, degree percentiles and largest component",()=>{
 const r=analyzeObjectGraphStatistics(nodes,edges);
 assert.equal(r.objectCount,5);assert.equal(r.relationshipCount,5);assert.equal(r.uniqueRelationshipCount,4);assert.equal(r.duplicateRelationshipCount,1);
 assert.equal(r.connectedObjectCount,5);assert.equal(r.isolatedObjectCount,0);assert.equal(r.componentCount,2);
 assert.equal(r.largestComponentSize,3);assert.equal(r.largestComponentShare,.6);
 assert.equal(r.maxDegree,2);assert.equal(r.medianDegree,1);assert.equal(r.p95Degree,2);
 assert.equal(r.selfLoopCount,1);assert.equal(r.outOfScopeRelationshipCount,1);
});
test("groups objects by type, source, status and relationships by taxonomy/origin/type",()=>{
 const r=analyzeObjectGraphStatistics(nodes,edges);
 assert.deepEqual(r.byObjectType.map(x=>[x.label,x.count]),[["task",2],["crm-contact",1],["note",1],["project",1]]);
 assert.deepEqual(r.bySource.map(x=>[x.label,x.count]),[["native",3],["vault",2]]);
 assert.deepEqual(r.byStatus.map(x=>[x.label,x.count]),[["active",2],["done",1],["todo",1],["Unspecified",1]]);
 assert.equal(r.byRelationshipCategory.find(x=>x.label==="Dependencies").count,2);
 assert.equal(r.byRelationshipCategory.find(x=>x.label==="Goals & progress").count,1);
 assert.equal(r.byRelationshipCategory.find(x=>x.label==="Vault links").count,2);
 assert.equal(r.byRelationshipOrigin.find(x=>x.label==="Achernus native").count,3);
 assert.equal(r.byRelationshipOrigin.find(x=>x.label==="Vault link").count,2);
 assert.equal(r.byRelationshipType[0].label,"depends-on");
});
test("degree distribution includes isolated nodes and normalized percentages",()=>{
 const r=analyzeObjectGraphStatistics(nodes,edges);
 assert.deepEqual(r.degreeBuckets.map(x=>x.count),[0,5,0,0,0]);
 assert.equal(r.degreeBuckets.reduce((sum,x)=>sum+x.share,0),1);
 assert.equal(r.connectedObjectShare,1);
 assert.equal(r.density,.3);
});
test("top degree ranking is stable and uses unique neighbors",()=>{
 const r=analyzeObjectGraphStatistics(nodes,edges);
 assert.deepEqual(r.topDegrees.slice(0,2).map(x=>x.node.id),["a","b"]);
 assert.equal(r.topDegrees[0].degree,2);
 assert.equal(r.averageInDegree,.8);
 assert.equal(r.averageOutDegree,.8);
});
test("empty input returns safe zero values and empty distributions",()=>{
 const r=analyzeObjectGraphStatistics([],[]);
 assert.equal(r.objectCount,0);assert.equal(r.relationshipCount,0);assert.equal(r.averageDegree,0);assert.equal(r.density,0);
 assert.equal(r.largestComponentShare,0);assert.deepEqual(r.degreeBuckets.map(x=>x.count),[0,0,0,0,0]);
 assert.deepEqual(r.byObjectType,[]);assert.deepEqual(r.byRelationshipCategory,[]);assert.deepEqual(r.topDegrees,[]);
});
test("statistics do not mutate original nodes, edges or their metadata",()=>{
 const before=JSON.stringify({nodes,edges});
 analyzeObjectGraphStatistics(nodes,edges);
 assert.equal(JSON.stringify({nodes,edges}),before);
});
test("Qubit Graph exposes Graph Statistics panel and descriptive distributions",async()=>{
 const {readFile}=await import("node:fs/promises");
 const view=await readFile(new URL("../src/app/ObjectGraphView.tsx",import.meta.url),"utf8");
 const docs=await readFile(new URL("../docs/OBJECT-GRAPH-STATISTICS.md",import.meta.url),"utf8");
 assert.match(view,/Graph Statistics/);assert.match(view,/analyzeObjectGraphStatistics/);assert.match(view,/Degree distribution/);assert.match(view,/Relationships by category/);
 assert.match(docs,/filtered graph/i);assert.match(docs,/read-only/i);
});
