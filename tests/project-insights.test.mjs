import test from "node:test";
import assert from "node:assert/strict";
import { getGoalProgress, getLinkedTaskProgress, getMetricProgress, getMilestoneTiming, getTaskStatusBreakdown, getMemberWorkload, getMetricTrend, getProjectTaskHealth } from "../src/domain/projects/project-insights.mjs";

const statuses = [
  { id: "todo", label: "To do", color: "#888", isCompleted: false },
  { id: "doing", label: "In progress", color: "#66aaff", isCompleted: false },
  { id: "done", label: "Done", color: "#55bb99", isCompleted: true }
];
const task = (id, status, assigneeIds = [], estimatedMinutes = 0, actualMinutes = 0, dueAt = null) => ({ id, status, assigneeIds, estimatedMinutes, actualMinutes, dueAt });

test("goal progress handles missing values and clamps over-target values", () => {
  assert.equal(getGoalProgress({ status: "active", currentValue: 25, targetValue: 100 }), 25);
  assert.equal(getGoalProgress({ status: "active", currentValue: 130, targetValue: 100 }), 100);
  assert.equal(getGoalProgress({ status: "active", currentValue: null, targetValue: 100 }), 0);
  assert.equal(getGoalProgress({ status: "completed", currentValue: 1, targetValue: 100 }), 100);
});

test("linked task progress is derived from the linked tasks and completion statuses", () => {
  assert.deepEqual(getLinkedTaskProgress([task("1", "done"), task("2", "doing"), task("3", "todo")], statuses), { total: 3, completed: 1, percent: 33 });
  assert.deepEqual(getLinkedTaskProgress([], statuses), { total: 0, completed: 0, percent: 0 });
});

test("metric progress returns null without a positive target", () => {
  assert.equal(getMetricProgress({ value: 60, targetValue: 120 }), 50);
  assert.equal(getMetricProgress({ value: 2, targetValue: 0 }), null);
});

test("milestone timing uses local calendar days", () => {
  const now = new Date(2026, 11, 11, 15).getTime();
  assert.equal(getMilestoneTiming({ status: "pending", dueAt: new Date(2026, 11, 10, 23).getTime() }, now), "overdue");
  assert.equal(getMilestoneTiming({ status: "pending", dueAt: new Date(2026, 11, 11, 8).getTime() }, now), "due-today");
  assert.equal(getMilestoneTiming({ status: "pending", dueAt: new Date(2026, 11, 12).getTime() }, now), "due-soon");
  assert.equal(getMilestoneTiming({ status: "completed", dueAt: null }, now), "completed");
  assert.equal(getMilestoneTiming({ status: "pending", dueAt: null }, now), "unscheduled");
});

test("task status breakdown only includes populated statuses and totals counts", () => {
  const result = getTaskStatusBreakdown([task("1", "todo"), task("2", "done"), task("3", "done")], statuses);
  assert.deepEqual(result.map((item) => [item.id, item.count, item.percent]), [["todo", 1, 33], ["done", 2, 67]]);
});

test("member workload compares this week's scheduled active estimates with weekly capacity", () => {
  const member = { id: "m1", weeklyCapacityHours: 5 };
  const now = new Date(2026, 11, 11, 12).getTime();
  const tasks = [
    { ...task("1", "todo", ["m1"], 120, 30), startAt: new Date(2026, 11, 11).getTime(), dueAt: new Date(2026, 11, 12).getTime() },
    { ...task("2", "done", ["m1"], 60, 80), startAt: new Date(2026, 11, 10).getTime(), dueAt: new Date(2026, 11, 12).getTime() },
    { ...task("3", "doing", ["m2"], 30, 10), startAt: new Date(2026, 11, 11).getTime(), dueAt: new Date(2026, 11, 13).getTime() },
    { ...task("4", "doing", ["m1"], 90, 0), startAt: new Date(2026, 11, 21).getTime(), dueAt: new Date(2026, 11, 22).getTime() }
  ];
  assert.deepEqual(getMemberWorkload(member, tasks, statuses, now), { assignedCount: 3, activeCount: 2, completedCount: 1, estimatedMinutes: 270, weeklyEstimatedMinutes: 120, actualMinutes: 110, capacityMinutes: 300, capacityPercent: 40 });
});

test("metric trend sorts points and calculates delta", () => {
  const result = getMetricTrend([{ id: "b", value: 15, recordedAt: 2, note: "" }, { id: "a", value: 10, recordedAt: 1, note: "" }]);
  assert.equal(result.direction, "up");
  assert.equal(result.delta, 5);
  assert.equal(result.percent, 50);
  assert.deepEqual(result.points.map((point) => point.id), ["a", "b"]);
});

test("project health counts active, completed, overdue and unassigned", () => {
  const now = new Date(2026, 11, 11, 14).getTime();
  const result = getProjectTaskHealth([
    task("1", "todo", [], 0, 0, new Date(2026, 11, 10).getTime()),
    task("2", "done", ["m1"]),
    task("3", "doing", ["m1"], 0, 0, new Date(2026, 11, 13).getTime())
  ], statuses, now);
  assert.deepEqual(result, { total: 3, active: 2, completed: 1, cancelled: 0, overdue: 1, unassigned: 1 });
});


test("weekly workload prorates multi-week task estimates across the days in the schedule", () => {
  const member = { id: "m1", weeklyCapacityHours: 2 };
  const now = new Date(2026, 11, 9, 12).getTime(); // Wednesday
  const taskStart = new Date(2026, 11, 7, 9).getTime(); // Monday
  const taskEnd = new Date(2026, 11, 20, 17).getTime(); // Sunday next week
  const result = getMemberWorkload(member, [{ ...task("long", "doing", ["m1"], 1400), startAt: taskStart, dueAt: taskEnd }], statuses, now);
  assert.equal(result.weeklyEstimatedMinutes, 700);
  assert.equal(result.capacityPercent, 583);
});

test("team workload percentage reports over-capacity values without clipping the metric", () => {
  const member = { id: "m1", weeklyCapacityHours: 1 };
  const now = new Date(2026, 11, 11, 12).getTime();
  const taskStart = new Date(2026, 11, 11, 9).getTime();
  const result = getMemberWorkload(member, [{ ...task("large", "todo", ["m1"], 180), startAt: taskStart, dueAt: taskStart }], statuses, now);
  assert.equal(result.capacityPercent, 300);
});

test("cancelled tasks are not counted as completed project work", () => {
  const result = getProjectTaskHealth([task("1", "cancelled"), task("2", "done"), task("3", "todo")], statuses, new Date(2026, 11, 11).getTime());
  assert.deepEqual(result, { total: 3, active: 1, completed: 1, cancelled: 1, overdue: 0, unassigned: 1 });
});
