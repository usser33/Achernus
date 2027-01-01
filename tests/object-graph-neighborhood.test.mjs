import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  getObjectGraphNeighborhood,
  OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH
} from "../src/domain/object-graph/object-graph-relationships.mjs";

const nodes = ["a", "b", "c", "d", "e", "f"].map((id) => ({
  id, recordId: id, type: "task", source: "native", title: id,
  subtitle: "", status: "", color: null, updatedAt: null
}));
const edges = [
  { id: "ab", source: "a", target: "b", type: "native", relation: "belongs-to" },
  { id: "ca", source: "c", target: "a", type: "native", relation: "supports-task" },
  { id: "bd", source: "b", target: "d", type: "native", relation: "depends-on" },
  { id: "de", source: "d", target: "e", type: "native", relation: "depends-on" },
  { id: "ed", source: "e", target: "d", type: "native", relation: "related-task" },
  { id: "fc", source: "f", target: "c", type: "native", relation: "related-task" }
];

const ids = (items) => items.map((item) => item.id);

test("one-hop neighborhood includes the selected object and direct incoming/outgoing neighbors", () => {
  const result = getObjectGraphNeighborhood(nodes, edges, "a", 1, "both");
  assert.deepEqual(ids(result.nodes), ["a", "b", "c"]);
  assert.deepEqual(ids(result.edges), ["ab", "ca"]);
});

test("depth expands progressively and returns the induced connected subgraph", () => {
  const oneHop = getObjectGraphNeighborhood(nodes, edges, "a", 1, "both");
  const twoHops = getObjectGraphNeighborhood(nodes, edges, "a", 2, "both");
  const threeHops = getObjectGraphNeighborhood(nodes, edges, "a", 3, "both");
  assert.deepEqual(ids(oneHop.nodes), ["a", "b", "c"]);
  assert.deepEqual(ids(twoHops.nodes), ["a", "b", "c", "d", "f"]);
  assert.deepEqual(ids(threeHops.nodes), ["a", "b", "c", "d", "e", "f"]);
  assert.deepEqual(ids(threeHops.edges), ["ab", "ca", "bd", "de", "ed", "fc"]);
  assert.equal(OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH, 3);
});

test("incoming and outgoing constrain the first hop, then allow progressive traversal", () => {
  const incoming = getObjectGraphNeighborhood(nodes, edges, "a", 2, "incoming");
  const outgoing = getObjectGraphNeighborhood(nodes, edges, "a", 2, "outgoing");
  assert.deepEqual(ids(incoming.nodes), ["a", "c", "f"]);
  assert.deepEqual(ids(incoming.edges), ["ca", "fc"]);
  assert.deepEqual(ids(outgoing.nodes), ["a", "b", "d"]);
  assert.deepEqual(ids(outgoing.edges), ["ab", "bd"]);
});

test("cycles do not duplicate nodes and depth is safely bounded to three hops", () => {
  const result = getObjectGraphNeighborhood(nodes, edges, "a", 99, "both");
  assert.deepEqual(ids(result.nodes), ["a", "b", "c", "d", "e", "f"]);
  assert.equal(new Set(ids(result.nodes)).size, result.nodes.length);
  assert.deepEqual(getObjectGraphNeighborhood(nodes, edges, "a", 0, "both").nodes, nodes.slice(0, 3));
});

test("missing roots return an empty projection and input snapshots remain unchanged", () => {
  const originalNodes = JSON.stringify(nodes);
  const originalEdges = JSON.stringify(edges);
  assert.deepEqual(getObjectGraphNeighborhood(nodes, edges, "missing", 2), { nodes: [], edges: [] });
  assert.deepEqual(getObjectGraphNeighborhood(nodes, edges, null, 2), { nodes: [], edges: [] });
  assert.equal(JSON.stringify(nodes), originalNodes);
  assert.equal(JSON.stringify(edges), originalEdges);
});

test("Qubit Graph exposes focus, progressive expansion and return-to-full-graph controls", async () => {
  const [view, css, docs] = await Promise.all([
    readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/styles/object-graph.css", import.meta.url), "utf8"),
    readFile(new URL("../docs/OBJECT-GRAPH-NEIGHBORHOOD-EXPLORATION.md", import.meta.url), "utf8")
  ]);
  assert.match(view, /Neighborhood exploration/);
  assert.match(view, /getObjectGraphNeighborhood/);
  assert.match(view, /Focus selection/);
  assert.match(view, /Expand one level/);
  assert.match(view, /Show all objects/);
  assert.match(view, /OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH/);
  assert.match(view, /relationshipEdges/);
  assert.match(css, /\.tw-object-graph-neighborhood/);
  assert.match(docs, /first hop/);
  assert.match(docs, /native records/);
});
