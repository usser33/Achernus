import assert from "node:assert/strict";
import test from "node:test";
import {
  buildObjectGraphClusters,
  buildObjectGraphLayout,
  buildObjectGraphHullPath,
  buildObjectGraphEdgePath
} from "../src/domain/object-graph/object-graph.mjs";

test("relationship communities remain deterministic and preserve source edges", () => {
  const nodes = [
    { id: "p1", type: "project", title: "Project One" },
    { id: "t1", type: "task", title: "Task One" },
    { id: "t2", type: "task", title: "Task Two" },
    { id: "p2", type: "project", title: "Project Two" },
    { id: "t3", type: "task", title: "Task Three" },
    { id: "orphan", type: "task", title: "Unlinked task" }
  ];
  const edges = [
    { id: "p1-t1", source: "p1", target: "t1", type: "native", relation: "belongs-to" },
    { id: "p1-t2", source: "p1", target: "t2", type: "native", relation: "belongs-to" },
    { id: "p2-t3", source: "p2", target: "t3", type: "native", relation: "belongs-to" }
  ];
  const clusters = buildObjectGraphClusters(nodes, edges);
  const first = clusters.find((item) => item.nodeIds.includes("p1"));
  const second = clusters.find((item) => item.nodeIds.includes("p2"));
  const unlinked = clusters.find((item) => item.nodeIds.includes("orphan"));
  assert.ok(first && second && unlinked);
  assert.equal(first.name, "Project One");
  assert.deepEqual(new Set(first.nodeIds), new Set(["p1", "t1", "t2"]));
  assert.deepEqual(new Set(second.nodeIds), new Set(["p2", "t3"]));
  assert.equal(unlinked.nodeIds.length, 1);
  assert.deepEqual(clusters, buildObjectGraphClusters(nodes, edges));
  assert.equal(edges.length, 3);
});

test("island layout is stable and assigns every node exactly once", () => {
  const nodes = [
    { id: "p1", type: "project", title: "Project One" },
    { id: "t1", type: "task", title: "Task One" },
    { id: "t2", type: "task", title: "Task Two" },
    { id: "p2", type: "project", title: "Project Two" },
    { id: "t3", type: "task", title: "Task Three" }
  ];
  const edges = [
    { id: "p1-t1", source: "p1", target: "t1", type: "native", relation: "belongs-to" },
    { id: "p1-t2", source: "p1", target: "t2", type: "native", relation: "belongs-to" },
    { id: "p2-t3", source: "p2", target: "t3", type: "native", relation: "belongs-to" }
  ];
  const layout = buildObjectGraphLayout(nodes, 1000, 800, edges);
  assert.equal(layout.positions.length, nodes.length);
  assert.equal(layout.clusters.length, 2);
  assert.deepEqual(layout, buildObjectGraphLayout(nodes, 1000, 800, edges));
  assert.equal(new Set(layout.positions.map((point) => point.node.id)).size, nodes.length);
  for (const point of layout.positions) {
    assert.ok(point.x >= 0 && point.x <= 1000);
    assert.ok(point.y >= 0 && point.y <= 800);
    assert.ok(point.clusterColor);
  }
});

test("cluster hull geometry supports singleton, pair and multi-node islands", () => {
  const single = buildObjectGraphHullPath([{ x: 10, y: 20 }]);
  const pair = buildObjectGraphHullPath([{ x: 10, y: 20 }, { x: 80, y: 30 }]);
  const group = buildObjectGraphHullPath([{ x: 10, y: 20 }, { x: 80, y: 30 }, { x: 42, y: 90 }]);
  assert.match(single, / a /);
  assert.match(pair, / A /);
  assert.match(group, / Q /);
  assert.match(group, / Z$/);
  assert.equal(buildObjectGraphHullPath([]), "");
});

test("internal edges stay straight while cross-community bridges curve", () => {
  const positions = new Map([
    ["a", { node: { id: "a" }, x: 100, y: 100, clusterId: "one" }],
    ["b", { node: { id: "b" }, x: 180, y: 110, clusterId: "one" }],
    ["c", { node: { id: "c" }, x: 420, y: 130, clusterId: "two" }]
  ]);
  const clusters = new Map([
    ["one", { id: "one", centerX: 140, centerY: 105, radius: 55 }],
    ["two", { id: "two", centerX: 420, centerY: 130, radius: 55 }]
  ]);
  const internal = buildObjectGraphEdgePath({ id: "a-b", source: "a", target: "b" }, positions, clusters);
  const bridge = buildObjectGraphEdgePath({ id: "a-c", source: "a", target: "c" }, positions, clusters);
  assert.match(internal, / L /);
  assert.doesNotMatch(internal, / Q /);
  assert.match(bridge, / Q /);
});
