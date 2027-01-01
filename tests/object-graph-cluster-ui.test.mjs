import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const [view, css, graph, settings] = await Promise.all([
  readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/styles/object-graph.css", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/object-graph.mjs", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/object-graph-settings.mjs", import.meta.url), "utf8")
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


test("Qubit Graph offers a persistent Classic and Cluster layout switch", () => {
  assert.match(view, /settings\.layoutMode === "cluster"/);
  assert.match(view, /updateSettings\(\{ layoutMode: "classic" \}\)/);
  assert.match(view, /updateSettings\(\{ layoutMode: "cluster" \}\)/);
  assert.match(view, /layoutGraphNodes\(visibleNodes, 1000, 800\)/);
  assert.match(view, /<line key=\{edge\.id\}/);
  assert.match(view, /isClusterLayout && clusters\.map/);
  assert.match(view, /tw-object-graph-layout-switch/);
  assert.match(settings, /layoutMode: "cluster"/);
  assert.match(graph, /export function layoutGraphNodes\(nodes, width = 1000, height = 640\)/);
  assert.match(css, /\.tw-object-graph-layout-option\.is-active/);
  assert.match(css, /\.tw-object-graph-workspace\.is-classic/);
});
