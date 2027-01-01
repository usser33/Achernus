import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const [view, css, graph] = await Promise.all([
  readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/styles/object-graph.css", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/object-graph.mjs", import.meta.url), "utf8")
]);

test("Qubit Graph presents relationship communities as soft islands and curved bridges", () => {
  assert.match(view, /buildObjectGraphLayout\(visibleNodes, 1000, 800, visibleEdges\)/);
  assert.match(view, /tw-object-graph-cluster-hull/);
  assert.match(view, /tw-object-graph-cluster-label/);
  assert.match(view, /buildObjectGraphEdgePath\(edge, positionById, clusterById\)/);
  assert.match(view, /tw-object-graph-node-aura/);
  assert.match(view, /tw-object-graph-node-selection/);
  assert.match(graph, /export function buildObjectGraphClusters/);
  assert.match(graph, /export function buildObjectGraphHullPath/);
  assert.match(graph, /export function buildObjectGraphEdgePath/);
  assert.match(css, /\.tw-object-graph-cluster-hull/);
  assert.match(css, /\.tw-object-graph-edge\.is-bridge/);
  assert.match(css, /prefers-reduced-motion/);
});
