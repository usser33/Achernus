import test from "node:test";
import assert from "node:assert/strict";
import { buildAnalyticsReport, resolvePeriod } from "../src/domain/analytics/analytics.mjs";
import { createPomodoroEntryNote } from "../src/domain/time-tracking/pomodoro.mjs";

const day = (year, month, date, hour = 0) => new Date(year, month - 1, date, hour).getTime();
const NOW = day(2026, 12, 11, 12);
const statuses = [
  { id: "todo", label: "To do", color: "#888", order: 0, isCompleted: false, isDefault: true },
  { id: "doing", label: "In progress", color: "#88f", order: 1, isCompleted: false, isDefault: true },
  { id: "done", label: "Completed", color: "#6c9", order: 2, isCompleted: true, isDefault: true },
  { id: "cancelled", label: "Cancelled", color: "#777", order: 3, isCompleted: false, isDefault: true }
];
const priorities = [
  { level: 0, label: "Low", color: "#789", order: 0 },
  { level: 1, label: "Normal", color: "#999", order: 1 },
  { level: 2, label: "High", color: "#ea8", order: 2 }
];
const projects = [
  { id: "p1", name: "Project One", color: "#827aff", archivedAt: null },
  { id: "p2", name: "Project Two", color: "#62c8a1", archivedAt: null }
];
const tasks = [
  { id: "t1", title: "Completed task", description: "", status: "done", priority: 2, projectId: "p1", createdAt: day(2026, 12, 4), completedAt: day(2026, 12, 6), archivedAt: null, estimatedMinutes: 60, actualMinutes: 60 },
  { id: "t2", title: "Active task", description: "", status: "doing", priority: 1, projectId: "p1", createdAt: day(2026, 12, 8), completedAt: null, dueAt: day(2026, 12, 9), archivedAt: null, estimatedMinutes: 30, actualMinutes: 0 },
  { id: "t3", title: "Other project", description: "", status: "todo", priority: 0, projectId: "p2", createdAt: day(2026, 11, 1), completedAt: null, archivedAt: null, estimatedMinutes: null, actualMinutes: 0 },
  { id: "t4", title: "Cancelled task", description: "", status: "cancelled", priority: 0, projectId: null, createdAt: day(2026, 12, 10), completedAt: null, archivedAt: null, estimatedMinutes: null, actualMinutes: 0 }
];
const entries = [
  { id: "e1", taskId: "t1", startedAt: day(2026, 12, 6, 9), endedAt: day(2026, 12, 6, 10), durationMinutes: 60, note: "" },
  { id: "e2", taskId: "t2", startedAt: day(2026, 12, 10, 9), endedAt: new Date(2026, 11, 10, 9, 45).getTime(), durationMinutes: 45, note: "" },
  { id: "e3", taskId: "t2", startedAt: day(2026, 12, 11, 10), endedAt: null, durationMinutes: null, note: "Active" },
  { id: "e4", taskId: "t3", startedAt: day(2026, 11, 20, 8), endedAt: day(2026, 11, 20, 9), durationMinutes: 60, note: "" }
];

test("7-day analytics totals count created and completed tasks within the local period", () => {
  const report = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "7d", now: NOW });
  assert.equal(report.current.createdTasks, 2);
  assert.equal(report.current.completedTasks, 1);
  assert.equal(report.current.activeTasks, 2);
  assert.equal(report.current.overdueTasks, 1);
});

test("time totals include completed and active sessions only up to now", () => {
  const report = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "7d", now: NOW });
  // 60 minutes on Dec 6 + 45 minutes on Dec 10 + 120 minutes in the active timer.
  assert.equal(Math.round(report.current.trackedMinutes), 225);
});

test("project filter excludes tasks and time entries from other projects", () => {
  const report = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "all", projectId: "p1", now: NOW });
  assert.equal(report.current.visibleTasks, 2);
  assert.equal(Math.round(report.current.trackedForEstimatedTasks), 225);
  assert.ok(report.projectRows.every((row) => row.id === "p1"));
});

test("unassigned task time is grouped as Personal / No project", () => {
  const personalTask = { id: "tp", title: "Personal", description: "", status: "todo", priority: 0, projectId: null, createdAt: day(2026, 12, 10), completedAt: null, archivedAt: null };
  const personalEntry = { id: "ep", taskId: "tp", startedAt: day(2026, 12, 10, 11), endedAt: new Date(2026, 11, 10, 11, 30).getTime(), durationMinutes: 30, note: "" };
  const report = buildAnalyticsReport({ tasks: [...tasks, personalTask], projects, entries: [...entries, personalEntry], statuses, priorities, period: "7d", now: NOW });
  assert.equal(report.projectRows.find((row) => row.id === "__personal__")?.minutes, 30);
});

test("estimate accuracy compares all tracked time for tasks that have estimates", () => {
  const report = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "7d", now: NOW });
  assert.equal(report.current.estimatedMinutes, 90);
  assert.equal(Math.round(report.current.trackedForEstimatedTasks), 225);
  assert.equal(Math.round(report.current.estimateAccuracy), 250);
});

test("status and priority distributions use currently visible tasks", () => {
  const report = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "30d", now: NOW });
  assert.equal(report.statusDistribution.reduce((sum, item) => sum + item.count, 0), 4);
  assert.equal(report.priorityDistribution.reduce((sum, item) => sum + item.count, 0), 4);
});

test("trend buckets are daily for 30 days and weekly for 90 days", () => {
  const daily = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "30d", now: NOW });
  const weekly = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "90d", now: NOW });
  assert.equal(daily.trend.length, 30);
  assert.equal(weekly.trend.length, 14);
});

test("all-time view exposes monthly trend for the last twelve months", () => {
  const report = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "all", now: NOW });
  assert.equal(report.period, "all");
  assert.equal(report.trend.length, 12);
});

test("comparison period is null for all time and defined for bounded ranges", () => {
  const all = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "all", now: NOW });
  const week = buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period: "7d", now: NOW });
  assert.equal(all.previous.createdTasks, null);
  assert.equal(typeof week.previous.createdTasks, "number");
});

test("empty workspace produces finite zero values rather than NaN", () => {
  const report = buildAnalyticsReport({ now: NOW });
  assert.equal(report.current.visibleTasks, 0);
  assert.equal(report.current.trackedMinutes, 0);
  assert.equal(report.current.completionRate, null);
  assert.ok(report.trend.every((item) => Number.isFinite(item.minutes)));
});

test("invalid period safely falls back to 30 days", () => {
  const range = resolvePeriod("custom", NOW, null);
  assert.equal(range.period, "30d");
});

test("archived tasks are excluded from current distributions but retained in historic task activity", () => {
  const archived = { ...tasks[0], id: "archived", createdAt: day(2026, 12, 5), completedAt: day(2026, 12, 7), archivedAt: day(2026, 12, 8) };
  const report = buildAnalyticsReport({ tasks: [...tasks, archived], projects, entries, statuses, priorities, period: "7d", now: NOW });
  assert.equal(report.current.completedTasks, 2);
  assert.equal(report.current.visibleTasks, 4);
});


test("7-day period uses seven local calendar days across daylight-saving transitions", () => {
  const range = resolvePeriod("7d", NOW, null);
  const expected = new Date(range.start);
  expected.setDate(expected.getDate() + 7);
  assert.equal(range.end, new Date(expected.getFullYear(), expected.getMonth(), expected.getDate()).getTime());
});


test("90-day trend clips the first partial week to the selected period boundaries", () => {
  const now = day(2026, 12, 11, 12);
  const start = resolvePeriod("90d", now).start;
  const beforeRange = new Date(start);
  beforeRange.setDate(beforeRange.getDate() - 3);
  const inRange = new Date(start);
  inRange.setHours(9, 0, 0, 0);
  const endInRange = new Date(inRange);
  endInRange.setHours(10, 0, 0, 0);
  const report = buildAnalyticsReport({
    tasks: [{ id: "range-task", title: "Range", status: "todo", priority: 0, projectId: null, createdAt: start, archivedAt: null }],
    entries: [
      { id: "outside", taskId: "range-task", startedAt: beforeRange.getTime(), endedAt: beforeRange.getTime() + 45 * 60000, durationMinutes: 45, note: "Outside period" },
      { id: "inside", taskId: "range-task", startedAt: inRange.getTime(), endedAt: endInRange.getTime(), durationMinutes: 60, note: "Inside period" }
    ],
    period: "90d", now
  });
  const trendTotal = report.trend.reduce((sum, item) => sum + item.minutes, 0);
  assert.equal(Math.round(report.current.trackedMinutes), 60);
  assert.equal(Math.round(trendTotal), 60);
});

test("analytics aggregates a 10,000-task and 10,000-session workspace", () => {
  const scaleProjects = Array.from({ length: 100 }, (_, index) => ({ id: `scale-project-${index}`, name: `Project ${index}`, color: "#827aff", archivedAt: null }));
  const scaleTasks = Array.from({ length: 10000 }, (_, index) => ({
    id: `scale-task-${index}`,
    title: `Task ${index}`,
    description: "Scale fixture",
    status: index % 2 === 0 ? "done" : "todo",
    priority: index % 4,
    projectId: `scale-project-${index % 100}`,
    createdAt: NOW - (index % 29) * 86400000,
    completedAt: index % 2 === 0 ? NOW - (index % 20) * 86400000 : null,
    archivedAt: null,
    estimatedMinutes: index % 3 === 0 ? 45 : null
  }));
  const scaleEntries = Array.from({ length: 10000 }, (_, index) => ({
    id: `scale-entry-${index}`,
    taskId: `scale-task-${index}`,
    startedAt: NOW - (index % 29) * 86400000 - 60 * 60000,
    endedAt: NOW - (index % 29) * 86400000 - 30 * 60000,
    durationMinutes: 30,
    note: "Scale fixture"
  }));
  const report = buildAnalyticsReport({ tasks: scaleTasks, projects: scaleProjects, entries: scaleEntries, statuses, priorities, period: "30d", now: NOW });
  assert.equal(report.current.visibleTasks, 10000);
  assert.equal(report.current.activeTasks, 5000);
  assert.equal(report.current.trackedMinutes, 300000);
  assert.equal(report.projectRows.length, 100);
  assert.equal(report.topTasks.length, 8);
});


test("Pomodoro minutes are included in tracked time and exposed as a separate Analytics breakdown", () => {
  const completedStart = day(2026, 12, 10, 8);
  const interruptedStart = day(2026, 12, 11, 9);
  const pomodoroEntries = [
    { id: "pomo-complete", taskId: "t2", startedAt: completedStart, endedAt: completedStart + 25 * 60000, durationMinutes: 25, note: createPomodoroEntryNote(25, "completed", "Deep work") },
    { id: "pomo-interrupted", taskId: "t2", startedAt: interruptedStart, endedAt: interruptedStart + 7 * 60000, durationMinutes: 7, note: createPomodoroEntryNote(25, "abandoned") }
  ];
  const report = buildAnalyticsReport({ tasks, projects, entries: [...entries, ...pomodoroEntries], statuses, priorities, period: "7d", now: NOW });
  assert.equal(report.current.pomodoroMinutes, 32);
  assert.equal(report.current.pomodoroSessions, 2);
  assert.equal(report.current.pomodoroCompletedSessions, 1);
  assert.equal(report.current.treesGrown, 1);
  assert.equal(report.current.trackedMinutes, 257);
  assert.equal(Math.round(report.current.lifetimePomodoroMinutes), 32);
  assert.equal(Math.round(report.trend.reduce((sum, item) => sum + item.pomodoroMinutes, 0)), 32);
});
