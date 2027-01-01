import assert from "node:assert/strict";
import test from "node:test";
import { analyzeObjectGraphImpact } from "../src/domain/object-graph/object-graph-impact.mjs";

const nodes = ["database", "api", "worker", "dashboard", "project", "goal", "contact", "unrelated"].map((id) => ({
  id, recordId: id,
  type: id === "project" ? "project" : id === "goal" ? "goal" : id === "contact" ? "crm-contact" : "task",
  source: "native", title: id, subtitle: "", status: "", color: null, updatedAt: null
}));
const edges = [
  { id: "api-db", source: "api", target: "database", type: "native", relation: "depends-on" },
  { id: "worker-api", source: "worker", target: "api", type: "native", relation: "depends-on" },
  { id: "dashboard-worker", source: "dashboard", target: "worker", type: "native", relation: "depends-on" },
  { id: "api-project", source: "api", target: "project", type: "native", relation: "belongs-to" },
  { id: "goal-api", source: "goal", target: "api", type: "native", relation: "supports-task" },
  { id: "contact-worker", source: "contact", target: "worker", type: "native", relation: "related-task" },
  { id: "unrelated-api", source: "unrelated", target: "api", type: "native", relation: "links-to" },
  { id: "bad-edge", source: "ghost", target: "database", type: "native", relation: "depends-on" }
];

test("traces direct and transitive dependents from a prerequisite", () => {
  const result = analyzeObjectGraphImpact(nodes, edges, "database", "dependents", 4);
  assert.equal(result.found, true);
  assert.deepEqual(result.direct.map((item) => item.node.id), ["api"]);
  assert.deepEqual(result.indirect.map((item) => item.node.id), ["worker", "dashboard"]);
  assert.deepEqual(result.impacts.map((item) => item.depth), [1, 2, 3]);
  assert.equal(result.hasMore, false);
});

test("traces prerequisites in stored source-to-target direction", () => {
  const result = analyzeObjectGraphImpact(nodes, edges, "dashboard", "prerequisites", 4);
  assert.deepEqual(result.impacts.map((item) => item.node.id), ["worker", "api", "database"]);
  assert.deepEqual(result.impacts.map((item) => item.edge.id), ["dashboard-worker", "worker-api", "api-db"]);
});

test("separates project, goal and CRM context from dependency impact", () => {
  const result = analyzeObjectGraphImpact(nodes, edges, "database", "dependents", 4);
  assert.deepEqual(result.relatedContext.map((item) => item.node.id), ["contact", "goal", "project", "unrelated"]);
  const project = result.relatedContext.find((item) => item.node.id === "project");
  assert.equal(project.relationships[0].edge.relation, "belongs-to");
  assert.equal(result.impacts.some((item) => item.node.id === "project"), false);
});

test("limits traversal depth and reports more impact beyond the current cap", () => {
  const result = analyzeObjectGraphImpact(nodes, edges, "database", "dependents", 2);
  assert.deepEqual(result.impacts.map((item) => item.node.id), ["api", "worker"]);
  assert.equal(result.hasMore, true);
  assert.equal(result.maxDepth, 2);
});

test("cycles and duplicate routes do not cause repeated impact nodes", () => {
  const cyclic = [...edges,
    { id: "database-api", source: "database", target: "api", type: "native", relation: "depends-on" },
    { id: "api-db-duplicate", source: "api", target: "database", type: "native", relation: "depends-on" }
  ];
  const result = analyzeObjectGraphImpact(nodes, cyclic, "database", "dependents", 5);
  assert.equal(new Set(result.impacts.map((item) => item.node.id)).size, result.impacts.length);
  assert.equal(result.impacts.some((item) => item.node.id === "database"), false);
});

test("missing roots return empty results and non-dependency links never propagate", () => {
  assert.equal(analyzeObjectGraphImpact(nodes, edges, "missing").found, false);
  const result = analyzeObjectGraphImpact(nodes, [{ id: "ap", source: "api", target: "project", relation: "belongs-to" }], "project");
  assert.equal(result.impacts.length, 0);
  assert.equal(result.relatedContext[0].node.id, "api");
});

test("supports milestone dependency variants and keeps input snapshots immutable", () => {
  const smallNodes = nodes.slice(0, 2);
  const smallEdges = [{ id: "milestone", source: "api", target: "database", relation: "depends-on-milestone" }];
  const before = JSON.stringify({ nodes: smallNodes, edges: smallEdges });
  const result = analyzeObjectGraphImpact(smallNodes, smallEdges, "database");
  assert.deepEqual(result.impacts.map((item) => item.node.id), ["api"]);
  assert.equal(JSON.stringify({ nodes: smallNodes, edges: smallEdges }), before);
});

test("Qubit Graph exposes dependency impact and separates contextual relationships", async () => {
  const { readFile } = await import("node:fs/promises");
  const view = await readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/styles/object-graph.css", import.meta.url), "utf8");
  const docs = await readFile(new URL("../docs/OBJECT-GRAPH-IMPACT-ANALYSIS.md", import.meta.url), "utf8");
  assert.match(view, /Graph Impact Analysis/);
  assert.match(view, /analyzeObjectGraphImpact/);
  assert.match(view, /Direct dependents/);
  assert.match(view, /Indirect dependents/);
  assert.match(view, /Related context/);
  assert.match(css, /\.tw-object-graph-impact/);
  assert.match(docs, /never counted as propagated impact/i);
});
