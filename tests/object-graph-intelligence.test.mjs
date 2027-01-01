import assert from "node:assert/strict";
import test from "node:test";
import { analyzeObjectGraphIntelligence } from "../src/domain/object-graph/object-graph-intelligence.mjs";

const makeNodes = (ids) => ids.map((id) => ({
  id, recordId: id, type: "task", source: "native", title: `Node ${id}`,
  subtitle: "", status: "", color: null, updatedAt: null
}));
const nodeIds = (items) => items.map((item) => item.node.id);

test("detects weak components and isolated objects", () => {
  const nodes = makeNodes(["a", "b", "c", "d", "e", "f"]);
  const edges = [
    { id: "ab", source: "a", target: "b" },
    { id: "bc", source: "b", target: "c" },
    { id: "de", source: "d", target: "e" }
  ];
  const result = analyzeObjectGraphIntelligence(nodes, edges);
  assert.equal(result.nodeCount, 6);
  assert.equal(result.relationshipCount, 3);
  assert.equal(result.connectedNodeCount, 5);
  assert.equal(result.componentCount, 3);
  assert.equal(result.isolatedCount, 1);
  assert.deepEqual(nodeIds(result.isolatedNodes), ["f"]);
  assert.deepEqual(result.components.map((component) => component.size), [3, 2, 1]);
});

test("ranks connection hubs and computes unique in/out neighbor degree", () => {
  const nodes = makeNodes(["a", "b", "c", "d"]);
  const edges = [
    { id: "ab-1", source: "a", target: "b" },
    { id: "ab-2", source: "a", target: "b" },
    { id: "ca", source: "c", target: "a" },
    { id: "ad", source: "a", target: "d" }
  ];
  const result = analyzeObjectGraphIntelligence(nodes, edges);
  assert.equal(result.hubs[0].node.id, "a");
  assert.equal(result.hubs[0].degree, 3);
  assert.equal(result.hubs[0].inDegree, 1);
  assert.equal(result.hubs[0].outDegree, 2);
  assert.equal(result.hubs[0].relationshipCount, 4);
  assert.equal(result.density, 0.5);
});

test("identifies articulation points in a chain and not within a cycle", () => {
  const nodes = makeNodes(["a", "b", "c", "d", "e"]);
  const edges = [
    { id: "ab", source: "a", target: "b" },
    { id: "bc", source: "b", target: "c" },
    { id: "ca", source: "c", target: "a" },
    { id: "cd", source: "c", target: "d" },
    { id: "de", source: "d", target: "e" }
  ];
  const result = analyzeObjectGraphIntelligence(nodes, edges);
  assert.deepEqual(nodeIds(result.articulationPoints), ["c", "d"]);
  assert.equal(result.articulationCount, 2);
});

test("isolated nodes are not structural connectors and a single node has zero density", () => {
  const result = analyzeObjectGraphIntelligence(makeNodes(["solo"]), []);
  assert.equal(result.componentCount, 1);
  assert.equal(result.isolatedCount, 1);
  assert.equal(result.articulationCount, 0);
  assert.equal(result.density, 0);
  assert.deepEqual(result.components[0].nodeIds, ["solo"]);
});

test("ignores invalid edge endpoints and self-loops for topology", () => {
  const result = analyzeObjectGraphIntelligence(makeNodes(["a", "b"]), [
    { id: "self", source: "a", target: "a" },
    { id: "missing", source: "a", target: "missing" },
    { id: "ab", source: "a", target: "b" }
  ]);
  assert.equal(result.relationshipCount, 1);
  assert.equal(result.componentCount, 1);
  assert.equal(result.density, 1);
});

test("keeps input snapshots immutable", () => {
  const nodes = makeNodes(["a", "b", "c"]);
  const edges = [
    { id: "ab", source: "a", target: "b" },
    { id: "bc", source: "b", target: "c" }
  ];
  const before = JSON.stringify({ nodes, edges });
  analyzeObjectGraphIntelligence(nodes, edges);
  assert.equal(JSON.stringify({ nodes, edges }), before);
});

test("Qubit Graph exposes intelligence metrics, hubs, connectors, isolated nodes and groups", async () => {
  const { readFile } = await import("node:fs/promises");
  const view = await readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/styles/object-graph.css", import.meta.url), "utf8");
  const docs = await readFile(new URL("../docs/OBJECT-GRAPH-INTELLIGENCE.md", import.meta.url), "utf8");
  assert.match(view, /Graph Intelligence/);
  assert.match(view, /analyzeObjectGraphIntelligence/);
  assert.match(view, /Critical connectors/);
  assert.match(view, /Isolated objects/);
  assert.match(view, /Structural groups/);
  assert.match(css, /\.tw-object-graph-intelligence/);
  assert.match(docs, /articulation points/i);
});
