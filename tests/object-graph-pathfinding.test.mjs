import assert from "node:assert/strict";
import test from "node:test";
import { findObjectGraphRelationshipPath } from "../src/domain/object-graph/object-graph-pathfinding.mjs";

const nodes = ["a", "b", "c", "d", "e"].map((id) => ({
  id, recordId: id, type: "task", source: "native", title: id,
  subtitle: "", status: "", color: null, updatedAt: null
}));
const edges = [
  { id: "ab", source: "a", target: "b", type: "native", relation: "belongs-to" },
  { id: "bc", source: "b", target: "c", type: "native", relation: "depends-on" },
  { id: "ad", source: "a", target: "d", type: "vault", relation: "links-to" },
  { id: "dc", source: "d", target: "c", type: "vault", relation: "links-to" },
  { id: "ec", source: "e", target: "c", type: "native", relation: "supports-task" }
];

test("finds a deterministic shortest directed path", () => {
  const result = findObjectGraphRelationshipPath(nodes, edges, "a", "c");
  assert.equal(result.found, true);
  assert.equal(result.distance, 2);
  assert.deepEqual(result.nodes.map((node) => node.id), ["a", "b", "c"]);
  assert.deepEqual(result.edges.map((edge) => edge.id), ["ab", "bc"]);
});

test("supports reverse traversal only in bidirectional mode", () => {
  assert.equal(findObjectGraphRelationshipPath(nodes, edges, "c", "a").found, false);
  const result = findObjectGraphRelationshipPath(nodes, edges, "c", "a", "both");
  assert.equal(result.found, true);
  assert.deepEqual(result.nodes.map((node) => node.id), ["c", "b", "a"]);
});

test("returns a zero-distance path for the same object", () => {
  const result = findObjectGraphRelationshipPath(nodes, edges, "a", "a");
  assert.equal(result.found, true);
  assert.equal(result.distance, 0);
  assert.deepEqual(result.nodes.map((node) => node.id), ["a"]);
  assert.deepEqual(result.edges, []);
});

test("missing and disconnected endpoints return an empty result", () => {
  assert.deepEqual(findObjectGraphRelationshipPath(nodes, edges, "missing", "a"), {
    found: false, nodes: [], edges: [], distance: null
  });
  assert.equal(findObjectGraphRelationshipPath(nodes, edges, "e", "a").found, false);
});

test("does not mutate source arrays or records", () => {
  const before = JSON.stringify({ nodes, edges });
  findObjectGraphRelationshipPath(nodes, edges, "a", "c", "both");
  assert.equal(JSON.stringify({ nodes, edges }), before);
});
