import assert from "node:assert/strict";
import test from "node:test";
import { buildNativeObjectGraph, getObjectGraphConnections, getObjectGraphLabelNodeIds, layoutGraphNodes, getObjectGraphTypeLabel } from "../src/domain/object-graph/object-graph.mjs";
import { DEFAULT_OBJECT_GRAPH_SETTINGS, normalizeObjectGraphSettings } from "../src/domain/object-graph/object-graph-settings.mjs";

test("Qubit Graph settings default to disabled and normalize invalid values", () => {
  assert.equal(DEFAULT_OBJECT_GRAPH_SETTINGS.enabled, false);
  assert.deepEqual(normalizeObjectGraphSettings(undefined), { enabled: false, includeArchived: false, visibleNodeLimit: 180, layoutMode: "cluster", vaultEnabled: false, vaultScope: "none", vaultFolders: [] });
  assert.deepEqual(normalizeObjectGraphSettings({ enabled: true, includeArchived: true, visibleNodeLimit: 999 }), { enabled: true, includeArchived: true, visibleNodeLimit: 300, layoutMode: "cluster", vaultEnabled: false, vaultScope: "none", vaultFolders: [] });
  assert.equal(normalizeObjectGraphSettings({ visibleNodeLimit: 2 }).visibleNodeLimit, 60);
  assert.equal(normalizeObjectGraphSettings({ layoutMode: "classic" }).layoutMode, "classic");
  assert.equal(normalizeObjectGraphSettings({ layoutMode: "unknown" }).layoutMode, "cluster");
  assert.equal(normalizeObjectGraphSettings({ enabled: false, vaultEnabled: true, vaultScope: "vault" }).vaultEnabled, false);
});

test("native graph joins existing records with namespaced nodes and relationships", () => {
  const graph = buildNativeObjectGraph({
    tasks: [
      { id: "t1", issueKey: "UVO-1", title: "Draft", status: "todo", projectId: "p1", parentId: null, archivedAt: null, updatedAt: 1 },
      { id: "t2", title: "Review", status: "doing", projectId: null, parentId: null, archivedAt: null, updatedAt: 2 },
      { id: "t3", title: "Archived", status: "done", projectId: null, parentId: null, archivedAt: 3, updatedAt: 3 }
    ],
    projects: [{ id: "p1", name: "Launch", status: "active", color: "#7788aa", archivedAt: null, updatedAt: 1 }],
    habits: [{ id: "h1", name: "Write", status: "active", linkedProjectIds: ["p1"], linkedGlobalGoalIds: ["g1"], updatedAt: 1 }],
    goals: [{ id: "g1", title: "Publish", status: "active", linkedProjectIds: ["p1"], linkedProjectGoalIds: ["pg1"], linkedTaskIds: ["t2"], updatedAt: 1 }],
    projectGoals: [{ id: "pg1", projectId: "p1", title: "Project outcome", status: "active", linkedTaskIds: ["t1"], updatedAt: 1 }],
    milestones: [{ id: "m1", projectId: "p1", title: "Checkpoint", status: "pending", linkedTaskIds: ["t2"], dependsOnMilestoneIds: [], updatedAt: 1 }],
    crmContacts: [{ id: "c1", name: "Alex Contact", role: "Lead", lifecycleStage: "lead", companyId: "co1", projectIds: ["p1"], linkedTaskIds: ["t1"] }],
    crmCompanies: [{ id: "co1", name: "Northstar", industry: "Technology", projectIds: ["p1"] }],
    crmDeals: [{ id: "d1", title: "Workspace contract", companyId: "co1", contactId: "c1", projectId: "p1", linkedTaskIds: ["t2"], stage: "proposal", value: 5000, currency: "USD" }],
    crmActivities: [{ id: "a1", title: "Discovery call", type: "call", contactId: "c1", companyId: "co1", dealId: "d1", projectId: "p1", taskId: "t1" }],
    boards: [{ id: "b1", name: "Flow", filters: { projectId: "p1" }, updatedAt: 1 }],
    dependencies: [{ taskId: "t2", dependsOnTaskId: "t1", relationType: "depends-on" }]
  });
  assert.equal(graph.source, "native");
  assert.equal(graph.nodes.length, 12);
  assert.equal(graph.counts.byType.task, 2);
  assert.equal(graph.counts.byType["project-goal"], 1);
  assert.equal(graph.counts.byType.milestone, 1);
  assert.equal(graph.counts.byType["crm-contact"], 1);
  assert.equal(graph.counts.byType["crm-company"], 1);
  assert.equal(graph.counts.byType["crm-deal"], 1);
  assert.equal(graph.counts.byType["crm-activity"], 1);
  assert.ok(graph.nodes.some((node) => node.id === "achernus:task:t1"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:task:t1" && edge.target === "achernus:project:p1" && edge.relation === "belongs-to"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:task:t2" && edge.target === "achernus:task:t1" && edge.relation === "depends-on"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:habit:h1" && edge.target === "achernus:goal:g1"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:goal:g1" && edge.target === "achernus:project-goal:pg1" && edge.relation === "supports-project-goal"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:project-goal:pg1" && edge.target === "achernus:project:p1" && edge.relation === "belongs-to"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:project-goal:pg1" && edge.target === "achernus:task:t1" && edge.relation === "supports-task"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:milestone:m1" && edge.target === "achernus:task:t2" && edge.relation === "tracks-task"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:crm-contact:c1" && edge.target === "achernus:crm-company:co1" && edge.relation === "works-with"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:crm-deal:d1" && edge.target === "achernus:crm-contact:c1" && edge.relation === "owned-by-contact"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:crm-deal:d1" && edge.target === "achernus:task:t2" && edge.relation === "supports-deal"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:crm-activity:a1" && edge.target === "achernus:crm-deal:d1" && edge.relation === "about-deal"));
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:board:b1" && edge.target === "achernus:project:p1"));
});

test("milestones connect to prerequisite milestones", () => {
  const graph = buildNativeObjectGraph({
    milestones: [
      { id: "m1", projectId: "p1", title: "Foundation", status: "completed", dependsOnMilestoneIds: [] },
      { id: "m2", projectId: "p1", title: "Launch", status: "pending", dependsOnMilestoneIds: ["m1"] }
    ],
    projects: [{ id: "p1", name: "Project", archivedAt: null }]
  });
  assert.ok(graph.edges.some((edge) => edge.source === "achernus:milestone:m2" && edge.target === "achernus:milestone:m1" && edge.relation === "depends-on-milestone"));
});

test("boards connect to active tasks matching project, priority and tag filters", () => {
  const graph = buildNativeObjectGraph({
    tasks: [
      { id: "match", title: "Matching task", projectId: null, priority: 2, archivedAt: null },
      { id: "wrong-project", title: "Wrong project", projectId: "p1", priority: 2, archivedAt: null },
      { id: "wrong-priority", title: "Wrong priority", projectId: null, priority: 1, archivedAt: null },
      { id: "wrong-tag", title: "Wrong tag", projectId: null, priority: 2, archivedAt: null },
      { id: "archived", title: "Archived match", projectId: null, priority: 2, archivedAt: 10 }
    ],
    boards: [{ id: "b1", name: "Filtered board", filters: { projectId: "unassigned", priority: 2, tagId: "tag-work" } }],
    taskTags: [{ taskId: "match", tagId: "tag-work" }, { taskId: "wrong-project", tagId: "tag-work" }, { taskId: "wrong-priority", tagId: "tag-work" }, { taskId: "archived", tagId: "tag-work" }]
  }, { includeArchived: true });
  const boardEdges = graph.edges.filter((edge) => edge.source === "achernus:board:b1");
  assert.deepEqual(boardEdges.map((edge) => edge.target), ["achernus:task:match"]);
  assert.equal(boardEdges[0].relation, "filters-task");
});

test("archived objects are filtered by default and relation targets must exist", () => {
  const graph = buildNativeObjectGraph({
    tasks: [{ id: "t1", title: "Archived task", archivedAt: 1 }],
    projects: [],
    dependencies: [{ taskId: "t1", dependsOnTaskId: "missing", relationType: "depends-on" }]
  }, { includeArchived: true });
  assert.equal(graph.nodes.length, 1);
  assert.equal(graph.edges.length, 0);
});

test("connection inspector returns incoming and outgoing neighbors in stable order", () => {
  const graph = buildNativeObjectGraph({
    tasks: [
      { id: "t1", title: "Write", projectId: "p1", parentId: null, archivedAt: null },
      { id: "t2", title: "Review", projectId: "p1", parentId: null, archivedAt: null }
    ],
    projects: [{ id: "p1", name: "Project", archivedAt: null }],
    dependencies: [{ taskId: "t2", dependsOnTaskId: "t1", relationType: "depends-on" }]
  });
  const connections = getObjectGraphConnections(graph, "achernus:task:t1");
  assert.deepEqual(connections.map((item) => [item.node.id, item.direction, item.edge.relation]), [
    ["achernus:project:p1", "outgoing", "belongs-to"],
    ["achernus:task:t2", "incoming", "depends-on"]
  ]);
  assert.deepEqual(getObjectGraphConnections(graph, "missing"), []);
  assert.deepEqual(getObjectGraphConnections(null, "achernus:task:t1"), []);
});

test("dense graph labels thin crowded categories but keep selected and sparse nodes", () => {
  const tasks = Array.from({ length: 20 }, (_, index) => ({ id: `t${index}`, title: `Task ${index}`, archivedAt: null }));
  const projects = Array.from({ length: 3 }, (_, index) => ({ id: `p${index}`, name: `Project ${index}`, archivedAt: null }));
  const graph = buildNativeObjectGraph({ tasks, projects });
  const labels = getObjectGraphLabelNodeIds(graph.nodes, "achernus:task:t19");
  assert.ok(labels.has("achernus:task:t0"));
  assert.ok(labels.has("achernus:task:t19"));
  assert.equal([...labels].filter((id) => id.startsWith("achernus:task:")).length, 8);
  assert.equal([...labels].filter((id) => id.startsWith("achernus:project:")).length, 3);
  assert.deepEqual(getObjectGraphLabelNodeIds([], "missing"), new Set());
});

test("layout is deterministic and labels cover native object types", () => {
  const graph = buildNativeObjectGraph({ tasks: [{ id: "t1", title: "Task", archivedAt: null }], projects: [{ id: "p1", name: "Project", archivedAt: null }] });
  const first = layoutGraphNodes(graph.nodes);
  assert.deepEqual(first, layoutGraphNodes(graph.nodes));
  assert.equal(first.length, 2);
  assert.equal(getObjectGraphTypeLabel("project"), "Projects");
});

test("Vault scope requires a separate enable action and selected folders", () => {
  assert.deepEqual(normalizeObjectGraphSettings({
    enabled: true, vaultScope: "folders", vaultFolders: ["Projects", "Projects", "Notes"]
  }), {
    enabled: true, includeArchived: false, visibleNodeLimit: 180, layoutMode: "cluster",
    vaultEnabled: false, vaultScope: "folders", vaultFolders: ["Projects", "Notes"]
  });
  assert.equal(normalizeObjectGraphSettings({
    enabled: true, vaultEnabled: true, vaultScope: "folders", vaultFolders: []
  }).vaultEnabled, false);
  assert.equal(normalizeObjectGraphSettings({
    enabled: true, vaultEnabled: true, vaultScope: "vault"
  }).vaultEnabled, true);
});


test("Classic Graph restores the original type-specific radial layout", () => {
  const nodes = [
    { id: "project", type: "project", title: "Project" },
    { id: "task-a", type: "task", title: "Task A" },
    { id: "task-b", type: "task", title: "Task B" },
    { id: "note", type: "note", title: "Note" }
  ];
  const positions = layoutGraphNodes(nodes, 1000, 800);
  const byId = new Map(positions.map((point) => [point.node.id, point]));

  assert.deepEqual(positions.map((point) => point.node.id), ["task-a", "task-b", "project", "note"]);
  assert.equal(byId.get("project").x, 500);
  assert.equal(byId.get("project").y, 315);
  assert.ok(Math.abs(byId.get("task-a").x - (500 + Math.cos(Math.PI / 6) * 390)) < 1e-9);
  assert.ok(Math.abs(byId.get("task-a").y - (400 + Math.sin(Math.PI / 6) * 390)) < 1e-9);
  assert.equal(byId.get("note").x, 500);
  assert.equal(byId.get("note").y, 790);
  assert.ok(positions.every((point) => !("clusterId" in point)));
  assert.deepEqual(positions, layoutGraphNodes(nodes, 1000, 800));
});
