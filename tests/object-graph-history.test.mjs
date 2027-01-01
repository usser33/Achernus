import assert from "node:assert/strict";
import test from "node:test";
import { analyzeObjectGraphStatistics } from "../src/domain/object-graph/object-graph-statistics.mjs";
import {
 OBJECT_GRAPH_ANALYTICS_HISTORY_LIMIT,
 appendObjectGraphAnalyticsSnapshot,
 buildObjectGraphAnalyticsTrend,
 compareObjectGraphAnalyticsSnapshots,
 createObjectGraphAnalyticsSnapshot,
 normalizeObjectGraphAnalyticsHistory,
 removeObjectGraphAnalyticsSnapshot
} from "../src/domain/object-graph/object-graph-history.mjs";

const nodes=[
 {id:"a",type:"task",source:"native",status:"todo",title:"PRIVATE TASK TITLE"},
 {id:"b",type:"task",source:"native",status:"done",title:"Second task"},
 {id:"c",type:"project",source:"native",status:"active",title:"Project"}
];
const edges=[
 {id:"relationship-secret-001",source:"a",target:"b",type:"native",relation:"depends-on"},
 {id:"relationship-secret-002",source:"a",target:"c",type:"native",relation:"supports-project"}
];
const makeSnapshot=(id,capturedAt,extraNodes=nodes,extraEdges=edges)=>createObjectGraphAnalyticsSnapshot(extraNodes,extraEdges,{id,capturedAt,scope:{objectType:"all",relationshipCategory:"all",relationshipOrigin:"all",relationshipType:"all",visibleNodeLimit:180,includeArchived:false,vaultEnabled:false,vaultScope:"none"}});

test("captures a summary-only history snapshot without record identifiers or titles",()=>{
 const snapshot=makeSnapshot("s1",1000);
 assert.equal(snapshot.metrics.objectCount,3);
 assert.equal(snapshot.metrics.relationshipCount,2);
 assert.equal(snapshot.distributions.byObjectType.find(x=>x.key==="task").count,2);
 assert.equal(JSON.stringify(snapshot).includes("PRIVATE TASK TITLE"),false);
 assert.equal(JSON.stringify(snapshot).includes('"id":"a"'),false);
});
test("normalizes, deduplicates, sorts and caps snapshot history",()=>{
 const source={snapshots:[makeSnapshot("late",3000),makeSnapshot("early",1000),makeSnapshot("late",4000),{id:"bad",capturedAt:"not-a-date"}]};
 const result=normalizeObjectGraphAnalyticsHistory(source);
 assert.equal(result.version,1);assert.equal(result.snapshots.length,2);
 assert.deepEqual(result.snapshots.map(x=>x.id),["early","late"]);
 assert.equal(result.snapshots[1].capturedAt,4000);
});
test("caps retained history at the documented maximum",()=>{
 const snapshots=Array.from({length:OBJECT_GRAPH_ANALYTICS_HISTORY_LIMIT+8},(_,i)=>makeSnapshot(`s${i}`,1000+i));
 const result=normalizeObjectGraphAnalyticsHistory({snapshots});
 assert.equal(result.snapshots.length,OBJECT_GRAPH_ANALYTICS_HISTORY_LIMIT);
 assert.equal(result.snapshots[0].id,"s8");
 assert.equal(result.snapshots.at(-1).id,`s${OBJECT_GRAPH_ANALYTICS_HISTORY_LIMIT+7}`);
});
test("appends and removes snapshots immutably",()=>{
 const initial=normalizeObjectGraphAnalyticsHistory({snapshots:[makeSnapshot("one",1000)]});
 const appended=appendObjectGraphAnalyticsSnapshot(initial,makeSnapshot("two",2000));
 assert.deepEqual(initial.snapshots.map(x=>x.id),["one"]);
 assert.deepEqual(appended.snapshots.map(x=>x.id),["one","two"]);
 const removed=removeObjectGraphAnalyticsSnapshot(appended,"one");
 assert.deepEqual(removed.snapshots.map(x=>x.id),["two"]);
});
test("compares metrics and distribution deltas between snapshots",()=>{
 const older=makeSnapshot("before",1000);
 const newer=makeSnapshot("after",2000,[...nodes,{id:"d",type:"note",source:"vault",status:"draft",title:"New note"}],[...edges,{id:"bd",source:"b",target:"d",type:"vault",relation:"links-to"}]);
 const comparison=compareObjectGraphAnalyticsSnapshots(older,newer);
 assert.equal(comparison.valid,true);
 assert.equal(comparison.metrics.find(x=>x.key==="objectCount").delta,1);
 assert.equal(comparison.metrics.find(x=>x.key==="relationshipCount").delta,1);
 assert.equal(comparison.distributions.find(x=>x.key==="bySource").rows.find(x=>x.key==="vault").delta,1);
 assert.equal(comparison.distributions.find(x=>x.key==="byObjectType").rows.find(x=>x.key==="note").after,1);
});
test("builds a chronological numeric trend for selected metrics",()=>{
 const history=normalizeObjectGraphAnalyticsHistory({snapshots:[
  makeSnapshot("later",3000,[...nodes,{id:"d",type:"task",source:"native",status:"todo"}]),
  makeSnapshot("earlier",1000),
  makeSnapshot("middle",2000,[...nodes,{id:"d",type:"project",source:"native",status:"active"}])
 ]});
 const trend=buildObjectGraphAnalyticsTrend(history,"objectCount");
 assert.deepEqual(trend.points.map(x=>x.id),["earlier","middle","later"]);
 assert.deepEqual(trend.points.map(x=>x.value),[3,4,4]);
 assert.equal(buildObjectGraphAnalyticsTrend(history,"invalid").metric,"objectCount");
});
test("rejects malformed snapshots and invalid comparisons safely",()=>{
 assert.equal(createObjectGraphAnalyticsSnapshot(nodes,edges,{id:"",capturedAt:0}),null);
 assert.equal(compareObjectGraphAnalyticsSnapshots(null,null).valid,false);
 assert.deepEqual(normalizeObjectGraphAnalyticsHistory(null),{version:1,snapshots:[]});
});
test("history engine keeps only aggregate statistics, no original graph records",()=>{
 const snapshot=makeSnapshot("safe",1000);
 const serialized=JSON.stringify(snapshot);
 for(const item of nodes){assert.equal(serialized.includes(item.title),false);}
 for(const edge of edges){assert.equal(serialized.includes(edge.id),false);}
 assert.equal(serialized.includes('"nodeId"'),false);
 assert.equal(serialized.includes('"recordId"'),false);
});
test("Qubit Graph exposes local Graph Analytics Dashboard history and snapshot controls",async()=>{
 const {readFile}=await import("node:fs/promises");
 const view=await readFile(new URL("../src/app/ObjectGraphView.tsx",import.meta.url),"utf8");
 const docs=await readFile(new URL("../docs/OBJECT-GRAPH-ANALYTICS-DASHBOARD.md",import.meta.url),"utf8");
 assert.match(view,/Graph Analytics Dashboard/);
 assert.match(view,/Capture snapshot/);
 assert.match(view,/Compare snapshots/);
 assert.match(view,/Historical trend/);
 assert.match(docs,/local plugin data/i);
 assert.match(docs,/summary-only/i);
});
