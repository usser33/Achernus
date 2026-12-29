import test from "node:test";
import assert from "node:assert/strict";
import { buildAuraMetrics } from "../src/domain/overview/aura-metrics.mjs";

const local = (year, month, day, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute).getTime();
const task = (id, overrides = {}) => ({
  id, title: `Task ${id}`, status: "todo", archivedAt: null, dueAt: null, completedAt: null, ...overrides
});

test("Aura uses one point per currently completed task and retains archived completed work", () => {
  const tasks = [
    task("done-1", { status: "done" }),
    task("done-2", { status: "done" }),
    task("active"),
    task("archived", { status: "done", archivedAt: 1 })
  ];
  const result = buildAuraMetrics({ tasks, completedStatusIds: new Set(["done"]), now: local(2026, 5, 31) });
  assert.equal(result.auraTotal, 3);
  assert.equal(result.auraLevel, 1);
  assert.equal(result.auraLevelProgress, 3);
});

test("100 Aura points advance the level and reset level progress", () => {
  const tasks = Array.from({ length: 101 }, (_, index) => task(String(index), { status: "done" }));
  const result = buildAuraMetrics({ tasks, completedStatusIds: ["done"], now: local(2026, 5, 31) });
  assert.equal(result.auraTotal, 101);
  assert.equal(result.auraLevel, 2);
  assert.equal(result.auraLevelProgress, 1);
});

test("today Aura counts tasks completed within the local calendar day", () => {
  const tasks = [
    task("today", { status: "done", completedAt: local(2026, 5, 31, 8) }),
    task("yesterday", { status: "done", completedAt: local(2026, 5, 30, 23, 59) }),
    task("no-date", { status: "done", completedAt: null })
  ];
  const result = buildAuraMetrics({ tasks, completedStatusIds: ["done"], now: local(2026, 5, 31, 12) });
  assert.equal(result.auraToday, 1);
});

test("Today Tasks includes pending and completed tasks due on the current local day", () => {
  const tasks = [
    task("pending", { dueAt: local(2026, 5, 31, 9) }),
    task("completed", { status: "done", dueAt: local(2026, 5, 31, 13) }),
    task("yesterday", { dueAt: local(2026, 5, 30, 23, 59) }),
    task("tomorrow", { dueAt: local(2026, 6, 1, 0, 1) }),
    task("no-date"),
    task("cancelled", { status: "cancelled", dueAt: local(2026, 5, 31, 10) }),
    task("archived", { dueAt: local(2026, 5, 31, 11), archivedAt: local(2026, 5, 30) })
  ];
  const result = buildAuraMetrics({ tasks, completedStatusIds: ["done"], now: local(2026, 5, 31, 12) });
  assert.equal(result.todayTasksCount, 2);
  assert.equal(result.todayTasksPendingCount, 1);
  assert.equal(result.todayTasksCompletedCount, 1);
  assert.deepEqual(result.visibleTodayTasks.map((item) => item.id), ["pending", "completed"]);
});

test("Today Tasks caps visible markers and reports the remaining count", () => {
  const tasks = Array.from({ length: 75 }, (_, index) => task(String(index), { dueAt: local(2026, 5, 31, 8) + index * 60_000 }));
  const result = buildAuraMetrics({ tasks, completedStatusIds: [], now: local(2026, 5, 31), maxVisibleToday: 60 });
  assert.equal(result.todayTasksCount, 75);
  assert.equal(result.visibleTodayTasks.length, 60);
  assert.equal(result.todayTasksOverflow, 15);
});

test("week indicators are Monday-first and mark elapsed local days", () => {
  const result = buildAuraMetrics({ tasks: [], completedStatusIds: [], now: local(2026, 5, 31) }); // Sunday
  assert.deepEqual(result.weekDays.map((day) => day.label), ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
  assert.equal(result.weekElapsedDays, 7);
  assert.ok(result.weekDays.every((day) => day.elapsed));
  assert.equal(result.weekDays[6].isToday, true);
});

test("month and year bars represent calendar time elapsed", () => {
  const result = buildAuraMetrics({ tasks: [], completedStatusIds: [], now: local(2026, 5, 31) });
  assert.equal(result.monthProgress, 100);
  assert.equal(result.yearProgress, 41);
  assert.equal(result.dayOfYear, 151);
  assert.equal(result.yearDays, 365);
});

test("leap-year year progress uses 366 calendar days", () => {
  const result = buildAuraMetrics({ tasks: [], completedStatusIds: [], now: local(2024, 12, 31) });
  assert.equal(result.yearDays, 366);
  assert.equal(result.yearProgress, 100);
  assert.equal(result.dayOfYear, 366);
});

test("invalid options fall back safely to an empty workspace", () => {
  const result = buildAuraMetrics({ tasks: null, completedStatusIds: null, now: Number.NaN });
  assert.equal(result.auraTotal, 0);
  assert.equal(result.todayTasksCount, 0);
  assert.equal(result.auraLevel, 1);
  assert.equal(result.weekDays.length, 7);
});

test("the reference image date produces the reference calendar values", () => {
  const result = buildAuraMetrics({ tasks: [], completedStatusIds: [], now: local(2026, 5, 31) });
  assert.equal(result.dateLabel, "May 31, 2026");
  assert.equal(result.monthProgress, 100);
  assert.equal(result.yearProgress, 41);
});


test("week indicators leave future weekdays dim on a Tuesday", () => {
  const result = buildAuraMetrics({ tasks: [], completedStatusIds: [], now: local(2026, 6, 2) });
  assert.equal(result.weekElapsedDays, 2);
  assert.deepEqual(result.weekDays.map((day) => day.elapsed), [true, true, false, false, false, false, false]);
  assert.equal(result.weekDays[1].isToday, true);
});

test("week completion markers count task completions on each local day", () => {
  const tasks = [
    task("mon", { status: "done", completedAt: local(2026, 6, 1, 9) }),
    task("mon-2", { status: "done", completedAt: local(2026, 6, 1, 11) }),
    task("tue", { status: "done", completedAt: local(2026, 6, 2, 10) })
  ];
  const result = buildAuraMetrics({ tasks, completedStatusIds: ["done"], now: local(2026, 6, 2, 12) });
  assert.equal(result.weekDays[0].completedCount, 2);
  assert.equal(result.weekDays[1].completedCount, 1);
  assert.equal(result.weekDays[2].completedCount, 0);
});

test("completed archived tasks count for Aura but are excluded from Today Tasks", () => {
  const tasks = [
    task("archived-completed", { status: "done", archivedAt: local(2026, 5, 30) }),
    task("archived-active", { dueAt: local(2026, 5, 20), archivedAt: local(2026, 5, 30) })
  ];
  const result = buildAuraMetrics({ tasks, completedStatusIds: ["done"], now: local(2026, 5, 31) });
  assert.equal(result.auraTotal, 1);
  assert.equal(result.todayTasksCount, 0);
});
