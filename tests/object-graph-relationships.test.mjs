import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  filterObjectGraphEdges,
  getObjectGraphRelationshipCategory,
  getObjectGraphRelationshipCategoryLabel,
  getObjectGraphRelationshipFilterOptions,
  getObjectGraphRelationshipLabel,
  getObjectGraphRelationshipOriginLabel
} from "../src/domain/object-graph/object-graph-relationships.mjs";

const edges = [
  { id: "belongs", source: "project", target: "task-a", type: "native", relation: "belongs-to" },
  { id: "depends", source: "task-a", target: "task-b", type: "native", relation: "depends-on" },
  { id: "vault", source: "note-a", target: "note-b", type: "vault", relation: "links-to" },
  { id: "explicit", source: "note-a", target: "project", type: "explicit", relation: "linked-project" },
  { id: "supports", source: "goal", target: "task-a", type: "native", relation: "supports-task" }
];

test("relationship categories are stable and reflect relationship semantics", () => {
  assert.equal(getObjectGraphRelationshipCategory(edges[0]), "structure");
  assert.equal(getObjectGraphRelationshipCategory(edges[1]), "dependency");
  assert.equal(getObjectGraphRelationshipCategory(edges[2]), "vault-links");
  assert.equal(getObjectGraphRelationshipCategory(edges[4]), "support");
  assert.equal(getObjectGraphRelationshipCategory(edges[3]), "association");
  assert.equal(getObjectGraphRelationshipCategoryLabel("dependency"), "Dependencies");
  assert.equal(getObjectGraphRelationshipCategoryLabel("support"), "Goals & progress");
});

test("relationship filter options are derived from actual edge metadata", () => {
  assert.deepEqual(getObjectGraphRelationshipFilterOptions(edges), {
    categories: ["association", "dependency", "structure", "support", "vault-links"],
    origins: ["explicit", "native", "vault"],
    relations: ["belongs-to", "depends-on", "linked-project", "links-to", "supports-task"]
  });
  assert.equal(getObjectGraphRelationshipOriginLabel("native"), "Achernus native");
  assert.equal(getObjectGraphRelationshipOriginLabel("explicit"), "Explicit Vault link");
  assert.equal(getObjectGraphRelationshipLabel("supports-task"), "Supports Task");
});

test("category, origin and exact relationship filters compose without mutating the source list", () => {
  const originalIds = edges.map((edge) => edge.id);
  assert.deepEqual(filterObjectGraphEdges(edges, { category: "dependency" }).map((edge) => edge.id), ["depends"]);
  assert.deepEqual(filterObjectGraphEdges(edges, { origin: "vault" }).map((edge) => edge.id), ["vault"]);
  assert.deepEqual(filterObjectGraphEdges(edges, { relation: "supports-task" }).map((edge) => edge.id), ["supports"]);
  assert.deepEqual(filterObjectGraphEdges(edges, { category: "association", origin: "explicit" }).map((edge) => edge.id), ["explicit"]);
  assert.deepEqual(edges.map((edge) => edge.id), originalIds);
});

test("direction is relative to the selected object and is inactive without one", () => {
  assert.deepEqual(
    filterObjectGraphEdges(edges, { direction: "incoming", selectedNodeId: "task-a" }).map((edge) => edge.id),
    ["belongs", "supports"]
  );
  assert.deepEqual(
    filterObjectGraphEdges(edges, { direction: "outgoing", selectedNodeId: "task-a" }).map((edge) => edge.id),
    ["depends"]
  );
  assert.equal(filterObjectGraphEdges(edges, { direction: "incoming" }).length, edges.length);
  assert.equal(filterObjectGraphEdges(edges, null).length, edges.length);
  assert.deepEqual(
    filterObjectGraphEdges(edges, { direction: "incoming", selectedNodeId: "task-a", category: "support" }).map((edge) => edge.id),
    ["supports"]
  );
});

test("Qubit Graph exposes all four filters while keeping node derivation independent", async () => {
  const [view, css] = await Promise.all([
    readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/styles/object-graph.css", import.meta.url), "utf8")
  ]);
  assert.match(view, /Advanced relationship filters/);
  assert.match(view, /RELATIONSHIP CATEGORY/);
  assert.match(view, /RELATIONSHIP ORIGIN/);
  assert.match(view, /RELATIONSHIP TYPE/);
  assert.match(view, /CONNECTION DIRECTION/);
  assert.match(view, /filterObjectGraphEdges/);
  assert.match(view, /const candidateVisibleNodes = useMemo/);
  assert.match(view, /Objects remain visible when relationships are hidden/);
  assert.match(css, /\.tw-object-graph-relationship-filters/);
  assert.match(css, /\.tw-object-graph-relationship-filter-grid/);
});
