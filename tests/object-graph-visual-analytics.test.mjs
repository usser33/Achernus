import assert from "node:assert/strict";
import test from "node:test";
import { buildObjectGraphDependencyFlow, buildObjectGraphStructuralHeatmap, rankObjectGraphCentrality } from "../src/domain/object-graph/object-graph-visual-analytics.mjs";

const nodes=["a","b","c","d","e","x"].map(id=>({id,recordId:id,type:"task",source:"native",title:`Node ${id}`,subtitle:"",status:"",color:null,updatedAt:null}));
const edges=[
 {id:"ab",source:"a",target:"b",type:"native",relation:"depends-on"},
 {id:"cb",source:"c",target:"b",type:"native",relation:"depends-on"},
 {id:"dc",source:"d",target:"c",type:"native",relation:"depends-on"},
 {id:"ea",source:"e",target:"a",type:"native",relation:"depends-on"},
 {id:"ax",source:"a",target:"x",type:"native",relation:"supports-task"}
];
const metrics=[
 {node:nodes[0],degree:3,inDegree:1,outDegree:2,relationshipCount:4,componentId:"g1",componentSize:4,isIsolated:false,isArticulationPoint:true,degreeCentrality:.6},
 {node:nodes[1],degree:2,inDegree:2,outDegree:0,relationshipCount:2,componentId:"g1",componentSize:4,isIsolated:false,isArticulationPoint:false,degreeCentrality:.4},
 {node:nodes[2],degree:1,inDegree:0,outDegree:1,relationshipCount:1,componentId:"g1",componentSize:4,isIsolated:false,isArticulationPoint:false,degreeCentrality:.2},
 {node:nodes[5],degree:0,inDegree:0,outDegree:0,relationshipCount:0,componentId:"g2",componentSize:1,isIsolated:true,isArticulationPoint:false,degreeCentrality:0}
];

test("dependency flow maps root to dependent layers with predecessor links",()=>{
 const r=buildObjectGraphDependencyFlow(nodes,edges,"b","dependents",4);
 assert.equal(r.found,true);assert.equal(r.root.id,"b");
 assert.deepEqual(r.levels.map(x=>x.depth),[0,1,2]);
 assert.deepEqual(r.links.map(x=>[x.source,x.target]),[["b","a"],["b","c"],["c","d"],["a","e"]]);
 assert.equal(r.hiddenCount,0);
});
test("dependency flow supports prerequisites direction and respects depth",()=>{
 const r=buildObjectGraphDependencyFlow(nodes,edges,"d","prerequisites",1);
 assert.deepEqual(r.nodes.map(x=>x.node.id),["d","c"]);
 assert.equal(r.hasMore,true);
 assert.equal(buildObjectGraphDependencyFlow(nodes,edges,"missing").found,false);
});
test("dependency flow bounds crowded levels and reports omitted objects",()=>{
 const many=[...nodes,...Array.from({length:10},(_,i)=>({...nodes[0],id:`z${i}`,title:`Z ${i}`}))];
 const moreEdges=[...edges,...Array.from({length:10},(_,i)=>({id:`bz${i}`,source:`z${i}`,target:"b",type:"native",relation:"depends-on"}))];
 const r=buildObjectGraphDependencyFlow(many,moreEdges,"b","dependents",3,{maxPerLevel:3,maxNodes:5});
 assert.equal(r.nodes.length,5);
 assert.equal(r.hiddenCount,10);
 assert.equal(r.hasMore,true);
});
test("structural heatmap ranks relative connectivity and preserves isolated objects",()=>{
 const r=buildObjectGraphStructuralHeatmap(metrics,2);
 assert.equal(r.total,4);assert.equal(r.tiles.length,2);assert.equal(r.tiles[0].node.id,"a");assert.equal(r.tiles[0].level,4);assert.equal(r.hiddenCount,2);
 const all=buildObjectGraphStructuralHeatmap(metrics,20);
 assert.ok(all.tiles.some(x=>x.node.id==="x"&&x.level===0));
 const isolated=buildObjectGraphStructuralHeatmap(metrics.filter(x=>x.isIsolated),10);
 assert.ok(isolated.tiles.every(x=>x.level===0));
});
test("heatmap clamps limits and gives stable results for an empty graph",()=>{
 assert.equal(buildObjectGraphStructuralHeatmap(metrics,0).tiles.length,1);
 assert.deepEqual(buildObjectGraphStructuralHeatmap([],10),{tiles:[],total:0,hiddenCount:0});
});
test("centrality explorer ranks each supported metric and resolves ties by title",()=>{
 const r=rankObjectGraphCentrality(metrics,"inDegree",10);
 assert.deepEqual(r.rows.map(x=>x.node.id),["b","a","c","x"]);
 assert.equal(r.rows[0].value,2);assert.equal(r.rows[0].normalized,1);
 assert.equal(rankObjectGraphCentrality(metrics,"unknown").sortBy,"degree");
});
test("centrality explorer applies bounded limit and handles zero values",()=>{
 const r=rankObjectGraphCentrality(metrics,"degreeCentrality",2);
 assert.equal(r.rows.length,2);assert.equal(r.hiddenCount,2);
 assert.equal(rankObjectGraphCentrality(metrics.filter(x=>x.node.id==="x")).rows[0].normalized,0);
});
