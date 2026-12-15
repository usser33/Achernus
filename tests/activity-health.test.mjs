import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

async function loadTypeScriptModule(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  const module = { exports: {} };
  new Function("exports", "require", "module", compiled)(module.exports, require, module);
  return module.exports;
}

const { ActivityHistoryService } = await loadTypeScriptModule("../src/domain/activity/ActivityHistoryService.ts");
const { DataHealthService } = await loadTypeScriptModule("../src/domain/health/DataHealthService.ts");

function emptySnapshot() {
  return {
    schemaVersion: 5, exportedAt: Date.now(), tasks: [], projects: [], boards: [], tags: [], taskTags: [], dependencies: [],
    statuses: [], priorities: [], fieldDefinitions: [], timeEntries: [], recurrenceRules: [], savedViews: [], dashboards: [],
    widgets: [], activityLog: [], syncChanges: [], projectGoals: [], projectMilestones: [], projectCrmRecords: [],
    projectCrmActivities: [], projectFields: [], projectMetrics: [], projectTeamMembers: [], projectTaskTypes: [], projectNotes: []
  };
}

test("Data Health returns a clean report for a consistent empty workspace", async () => {
  const service = new DataHealthService({ exportSnapshot: async () => emptySnapshot() });
  const report = await service.scan();
  assert.equal(report.findings.length, 0);
  assert.deepEqual(report.counts, { error: 0, warning: 0, info: 0 });
});

test("Data Health detects orphaned tasks and parent/dependency cycles", async () => {
  const snapshot = emptySnapshot();
  snapshot.statuses = [{ id: "todo" }];
  snapshot.tasks = [
    { id: "a", title: "A", status: "todo", priority: 1, projectId: "missing", parentId: "b", startAt: null, dueAt: null, createdAt: 1, updatedAt: 1, assigneeIds: [] },
    { id: "b", title: "B", status: "todo", priority: 1, projectId: null, parentId: "a", startAt: null, dueAt: null, createdAt: 1, updatedAt: 1, assigneeIds: [] }
  ];
  snapshot.dependencies = [{ taskId: "a", dependsOnTaskId: "b" }, { taskId: "b", dependsOnTaskId: "a" }];
  const report = await new DataHealthService({ exportSnapshot: async () => snapshot }).scan();
  assert.ok(report.findings.some((item) => item.category === "relationships"));
  assert.ok(report.findings.some((item) => item.category === "cycles"));
  assert.ok(report.counts.error > 0);
});

test("Data Health scans a 10,000-task parent cycle without recursive stack growth", async () => {
  const snapshot = emptySnapshot();
  snapshot.tasks = Array.from({ length: 10_000 }, (_, index) => ({
    id: `task-${index}`, title: `Task ${index}`, status: "todo", priority: 1, projectId: null,
    parentId: index === 0 ? "task-9999" : `task-${index - 1}`,
    startAt: null, dueAt: null, createdAt: 1, updatedAt: 1, assigneeIds: []
  }));
  const report = await new DataHealthService({ exportSnapshot: async () => snapshot }).scan();
  assert.ok(report.findings.some((item) => item.category === "cycles"));
  assert.equal(report.totalRecords, 10_000);
});

test("Activity History persists an event and bounds metadata values", async () => {
  const records = [];
  const service = new ActivityHistoryService({
    saveActivityRecord: async (record) => records.push(record),
    listActivityRecords: async () => records
  });
  await service.record("task", "task-1", "task.created", { title: "A".repeat(600), status: "todo", unsafe: { value: 1 } });
  assert.equal(records.length, 1);
  assert.equal(records[0].action, "task.created");
  assert.equal(records[0].metadata.title.length, 500);
  assert.equal("unsafe" in records[0].metadata, false);
});

test("Data Health reports overlapping sessions and multiple active timers without mutating the snapshot", async () => {
  const snapshot = emptySnapshot();
  snapshot.tasks = [{
    id: "task-1", title: "Tracked task", status: "todo", priority: 1, projectId: null, parentId: null,
    startAt: null, dueAt: null, createdAt: 1, updatedAt: 1, assigneeIds: []
  }];
  snapshot.timeEntries = [
    { id: "timer-a", taskId: "task-1", startedAt: 100, endedAt: null, durationMinutes: null, note: "A" },
    { id: "timer-b", taskId: "task-1", startedAt: 200, endedAt: null, durationMinutes: null, note: "B" },
    { id: "manual", taskId: "task-1", startedAt: 150, endedAt: 180, durationMinutes: 0.5, note: "Manual" }
  ];
  const before = structuredClone(snapshot);
  const report = await new DataHealthService({ exportSnapshot: async () => snapshot }).scan();
  assert.ok(report.findings.some((item) => item.category === "overlaps"));
  assert.ok(report.findings.some((item) => item.category === "timers"));
  assert.deepEqual(snapshot, before);
});

test("Data Health caps very large reports and marks them as truncated", async () => {
  const snapshot = emptySnapshot();
  snapshot.tasks = Array.from({ length: 2_050 }, (_, index) => ({
    id: `invalid-${index}`, title: `Invalid ${index}`, status: "todo", priority: 1, projectId: null, parentId: null,
    startAt: null, dueAt: null, createdAt: Number.NaN, updatedAt: Number.NaN, assigneeIds: []
  }));
  const report = await new DataHealthService({ exportSnapshot: async () => snapshot }).scan();
  assert.equal(report.findings.length, 2_000);
  assert.equal(report.counts.error, 2_000);
  assert.equal(report.truncated, true);
});

test("Activity History treats a failed audit write as best-effort and does not fail the caller", async () => {
  const originalWarn = console.warn;
  console.warn = () => undefined;
  try {
    const service = new ActivityHistoryService({ saveActivityRecord: async () => { throw new Error("storage unavailable"); } });
    await assert.doesNotReject(() => service.record("task", "task-1", "task.updated"));
  } finally {
    console.warn = originalWarn;
  }
});

test("Activity History accepts note-document events as a first-class entity", async () => {
  const records = [];
  const service = new ActivityHistoryService({
    saveActivityRecord: async (record) => records.push(record),
    listActivityRecords: async () => records
  });
  await service.record("note", "note-1", "note.content-modified", { title: "Research", projectId: "project-1" });
  assert.equal(records.length, 1);
  assert.equal(records[0].entityType, "note");
  assert.equal(records[0].action, "note.content-modified");
});

test("Data Health checks native Markdown note relationships, duplicate IDs and unindexed managed files without mutation", async () => {
  const snapshot = emptySnapshot();
  snapshot.projects = [{ id: "project-1", name: "Current project" }];
  snapshot.tasks = [{ id: "task-1", title: "Existing task", status: "todo", priority: 1, projectId: "project-1", parentId: null, startAt: null, dueAt: null, createdAt: 1, updatedAt: 1, assigneeIds: [] }];
  const noteIndex = {
    notes: [
      { id: "duplicate-note", projectId: "missing-project", title: "Orphaned note", relatedTaskIds: ["missing-task"], createdAt: 1, updatedAt: 2, filePath: "Achernus/Notes/Projects/Orphaned/Orphaned note.md", sizeBytes: 100 },
      { id: "duplicate-note", projectId: "project-1", title: "Duplicate note", relatedTaskIds: ["task-1"], createdAt: 1, updatedAt: 2, filePath: "Achernus/Notes/Projects/Current/Duplicate note.md", sizeBytes: 200 }
    ],
    unindexedFiles: [{ filePath: "Achernus/Notes/Projects/Current/Broken.md", reason: "missing-note-id" }]
  };
  const before = structuredClone(noteIndex);
  const service = new DataHealthService(
    { exportSnapshot: async () => snapshot },
    { inspectForHealth: async () => noteIndex }
  );
  const report = await service.scan();
  assert.equal(report.noteFilesScanned, 3);
  assert.equal(report.totalRecords, 5);
  assert.ok(report.findings.some((item) => item.title === "Markdown note references a missing project"));
  assert.ok(report.findings.some((item) => item.title === "Markdown note references a missing task"));
  assert.ok(report.findings.some((item) => item.title === "Duplicate Markdown note ID"));
  assert.ok(report.findings.some((item) => item.title === "Managed Markdown file is missing its note ID"));
  assert.deepEqual(noteIndex, before);
});

test("Data Health counts legacy project notes as pending Markdown migration", async () => {
  const snapshot = emptySnapshot();
  snapshot.projectNotes = [{ id: "legacy-1", projectId: "project-1", title: "Legacy note", content: "Old content", relatedTaskIds: [] }];
  const report = await new DataHealthService({ exportSnapshot: async () => snapshot }).scan();
  assert.ok(report.findings.some((item) => item.title === "Legacy project note is waiting for migration"));
});
