import assert from "node:assert/strict";
import test from "node:test";
import { buildVaultObjectGraph, mergeObjectGraphSnapshots } from "../src/domain/object-graph/vault-graph.mjs";
import { buildNativeObjectGraph } from "../src/domain/object-graph/object-graph.mjs";

test("Vault links become path-scoped note nodes and Obsidian link edges", () => {
  const vault = buildVaultObjectGraph([
    { path: "Notes/One.md", title: "One", folder: "Notes", updatedAt: 1, links: ["Notes/Two.md"], achernusNoteId: "note-1", achernusProjectId: null, achernusRelatedTaskIds: [] },
    { path: "Notes/Two.md", title: "Two", folder: "Notes", updatedAt: 2, links: ["outside.md"], achernusNoteId: null, achernusProjectId: null, achernusRelatedTaskIds: [] }
  ]);
  assert.equal(vault.nodes.length, 2);
  assert.equal(vault.nodes[0].type, "note");
  assert.equal(vault.nodes.find((node) => node.recordId === "Notes/One.md").id, "vault:note-id:note-1");
  assert.equal(vault.edges.length, 1);
  assert.equal(vault.edges[0].type, "vault");
  assert.equal(vault.edges[0].relation, "links-to");
});

test("Achernus note frontmatter bridges Vault notes to native projects and tasks", () => {
  const native = buildNativeObjectGraph({
    tasks: [{ id: "task-1", title: "Prepare release", status: "todo", archivedAt: null }],
    projects: [{ id: "project-1", name: "Release", status: "active", archivedAt: null }]
  });
  const vault = buildVaultObjectGraph([{
    path: "Achernus/Notes/Release.md", title: "Release", folder: "Achernus/Notes", updatedAt: 1,
    links: [], achernusNoteId: "release-note", achernusProjectId: "project-1", achernusRelatedTaskIds: ["task-1", "missing"]
  }]);
  assert.equal(vault.edges.length, 3);
  assert.ok(vault.edges.some((edge) => edge.type === "explicit" && edge.target === "achernus:project:project-1"));
  assert.ok(vault.edges.some((edge) => edge.type === "explicit" && edge.target === "achernus:task:missing"));
  const hybrid = mergeObjectGraphSnapshots(native, vault);
  assert.ok(hybrid.edges.some((edge) => edge.type === "explicit" && edge.target === "achernus:project:project-1"));
  assert.ok(hybrid.edges.some((edge) => edge.type === "explicit" && edge.target === "achernus:task:task-1"));
  assert.equal(hybrid.edges.length, 2);
});

test("Hybrid merge recalculates counts while preserving native and Vault edges", () => {
  const native = buildNativeObjectGraph({ tasks: [{ id: "task-1", title: "Task", archivedAt: null }] });
  const vault = buildVaultObjectGraph([{ path: "Note.md", title: "Note", folder: "", updatedAt: 1, links: [], achernusNoteId: null, achernusProjectId: null, achernusRelatedTaskIds: [] }], native);
  const hybrid = mergeObjectGraphSnapshots(native, vault);
  assert.equal(hybrid.source, "hybrid");
  assert.equal(hybrid.counts.nodes, 2);
  assert.equal(hybrid.counts.byType.note, 1);
  assert.equal(hybrid.counts.byType.task, 1);
});
