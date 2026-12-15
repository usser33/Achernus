import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getTaskCompletionSummary } from "../src/domain/tasks/task-completion-summary.mjs";

const task = (id, status, archivedAt = null) => ({ id, status, archivedAt });

test("sidebar summary calculates completed tasks over every non-archived workspace task", () => {
  const tasks = [task("1", "done"), task("2", "todo"), task("3", "in-progress"), task("4", "done")];
  assert.deepEqual(getTaskCompletionSummary(tasks, new Set(["done"])), {
    total: 4, completed: 2, remaining: 2, percentage: 50
  });
});

test("sidebar summary includes tasks without a project and subtasks because it counts the workspace task list", () => {
  const tasks = [
    { ...task("1", "done"), projectId: null, parentId: null },
    { ...task("2", "todo"), projectId: "project-a", parentId: "1" }
  ];
  assert.equal(getTaskCompletionSummary(tasks, new Set(["done"])).total, 2);
});

test("archived tasks are excluded from both the numerator and denominator", () => {
  const tasks = [task("1", "done"), task("2", "todo"), task("3", "done", 123)];
  assert.deepEqual(getTaskCompletionSummary(tasks, new Set(["done"])), {
    total: 2, completed: 1, remaining: 1, percentage: 50
  });
});

test("cancelled tasks stay in the total but are not counted as completed", () => {
  const tasks = [task("1", "done"), task("2", "cancelled"), task("3", "todo")];
  const summary = getTaskCompletionSummary(tasks, new Set(["done"]));
  assert.equal(summary.total, 3);
  assert.equal(summary.completed, 1);
  assert.equal(summary.remaining, 2);
  assert.equal(summary.percentage, 33);
});

test("an empty workspace reports zero percent without dividing by zero", () => {
  assert.deepEqual(getTaskCompletionSummary([], new Set(["done"])), {
    total: 0, completed: 0, remaining: 0, percentage: 0
  });
});

test("100 percent is shown only when every non-archived task has a completed status", () => {
  const tasks = [task("1", "done"), task("2", "done"), task("3", "archived", 10)];
  assert.equal(getTaskCompletionSummary(tasks, new Set(["done"])).percentage, 100);
});

test("completion percentage rounds to the nearest whole percent", () => {
  const tasks = [task("1", "done"), task("2", "todo"), task("3", "todo")];
  assert.equal(getTaskCompletionSummary(tasks, new Set(["done"])).percentage, 33);
});

test("sidebar renders an accessible clickable progress widget using the memoized workspace summary", async () => {
  const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
  assert.match(app, /getTaskCompletionSummary\(tasks, completedStatusIds\)/);
  assert.match(app, /tw-sidebar-task-progress/);
  assert.match(app, /role="progressbar"/);
  assert.match(app, /Open Task Manager/);
  const css = await readFile(new URL("../src/styles/layout.css", import.meta.url), "utf8");
  assert.match(css, /\.tw-sidebar-task-progress::before/);
  assert.match(css, /\.tw-sidebar-task-progress-wrap \{ display: block; width: 100%/);
  assert.match(css, /\.tw-sidebar-task-progress \{[\s\S]*?width: 100%; max-width: 100%/);
  assert.match(css, /\.tw-sidebar-task-progress-percent \{[\s\S]*?font-size: 36px/);
  assert.match(css, /\.tw-sidebar-task-progress-meta \{[\s\S]*?flex-direction: row/);
  assert.match(css, /\.tw-sidebar\.is-compact \.tw-sidebar-task-progress/);
});
