import test from "node:test";
import assert from "node:assert/strict";
import { buildTimeTrackingDashboard, resolveTimeTrackingRange, shiftTimeTrackingAnchor } from "../src/domain/time-tracking/time-dashboard.mjs";
import { createPomodoroEntryNote } from "../src/domain/time-tracking/pomodoro.mjs";

const local = (y,m,d,h=0,min=0) => new Date(y,m-1,d,h,min).getTime();
const NOW = local(2026,12,11,12);
const tasks = [
  { id:"t1", title:"Build dashboard", status:"done", priority:2, projectId:"p1", archivedAt:null, createdAt:local(2026,12,3), completedAt:local(2026,12,10,16), dueAt:null, estimatedMinutes:120 },
  { id:"t2", title:"Review reports", status:"in-progress", priority:1, projectId:"p1", archivedAt:null, createdAt:local(2026,12,5), completedAt:null, dueAt:local(2026,12,9), estimatedMinutes:60 },
  { id:"t3", title:"Write notes", status:"todo", priority:0, projectId:null, archivedAt:null, createdAt:local(2026,12,8), completedAt:null, dueAt:local(2026,12,14), estimatedMinutes:null },
  { id:"t4", title:"Cancelled", status:"cancelled", priority:0, projectId:"p2", archivedAt:null, createdAt:local(2026,12,1), completedAt:null, dueAt:local(2026,12,8), estimatedMinutes:null }
];
const projects = [
  { id:"p1", name:"Alpha", color:"#8877ff", archivedAt:null },
  { id:"p2", name:"Beta", color:"#5caa88", archivedAt:null }
];
const statuses = [
  { id:"todo", label:"To do", color:"#888", order:0, isCompleted:false },
  { id:"in-progress", label:"In progress", color:"#88f", order:1, isCompleted:false },
  { id:"done", label:"Completed", color:"#6c9", order:2, isCompleted:true },
  { id:"cancelled", label:"Cancelled", color:"#777", order:3, isCompleted:false }
];
const priorities = [
  { level:0, label:"Low", color:"#789", order:0 },
  { level:1, label:"Normal", color:"#999", order:1 },
  { level:2, label:"High", color:"#ea8", order:2 }
];
const entries = [
  { id:"e1", taskId:"t1", startedAt:local(2026,12,10,9), endedAt:local(2026,12,10,11), durationMinutes:120, note:"Build work" },
  { id:"e2", taskId:"t2", startedAt:local(2026,12,10,13), endedAt:local(2026,12,10,13,45), durationMinutes:45, note:"Review" },
  { id:"e3", taskId:"t2", startedAt:local(2026,12,11,10), endedAt:null, durationMinutes:null, note:"Running" },
  { id:"e4", taskId:"t3", startedAt:local(2026,11,30,22), endedAt:local(2026,12,1,1), durationMinutes:180, note:"Cross midnight" }
];

test("monthly time-tracking report totals only the selected local month and clips running timers at now", () => {
  const report = buildTimeTrackingDashboard({ tasks, projects, entries, statuses, priorities, period:"month", anchor:NOW, projectId:"all", now:NOW });
  assert.equal(report.trackedMinutes, 345);
  assert.equal(report.doneTasks.length, 1);
  assert.equal(report.overdueTasks.length, 1);
  assert.equal(report.openTasks.length, 2);
});

test("project filtering limits tasks, sessions and project rows consistently", () => {
  const report = buildTimeTrackingDashboard({ tasks, projects, entries, statuses, priorities, period:"month", anchor:NOW, projectId:"p1", now:NOW });
  assert.equal(report.trackedMinutes, 285);
  assert.equal(report.projectRows.length, 1);
  assert.equal(report.projectRows[0].id, "p1");
  assert.equal(report.tasksInScope, 2);
});

test("personal tasks are grouped separately from projects", () => {
  const report = buildTimeTrackingDashboard({ tasks, projects, entries, statuses, priorities, period:"all", anchor:NOW, now:NOW });
  assert.ok(report.projectRows.some((item) => item.id === "__personal__"));
});

test("active days and streak count local days, including sessions crossing midnight", () => {
  const report = buildTimeTrackingDashboard({ tasks, projects, entries, statuses, priorities, period:"all", anchor:NOW, now:NOW });
  assert.ok(report.activeDays >= 3);
  assert.equal(report.currentStreak, 2);
  assert.equal(report.longestStreak, 2);
});

test("current period comparison is against an equally elapsed previous period", () => {
  const report = buildTimeTrackingDashboard({ tasks, projects, entries, statuses, priorities, period:"month", anchor:NOW, now:NOW });
  assert.ok(report.previousTrackedMinutes !== null);
  assert.equal(report.previousEnd, report.start);
});

test("all-time period has no previous comparison and starts at earliest workspace activity", () => {
  const range = resolveTimeTrackingRange("all", NOW, entries, tasks, NOW);
  assert.equal(range.previousStart, null);
  assert.equal(range.start, local(2026,11,30));
});

test("daily buckets cover each day of a short month range", () => {
  const report = buildTimeTrackingDashboard({ tasks, projects, entries, statuses, priorities, period:"month", anchor:NOW, now:NOW });
  assert.equal(report.dayBuckets.length, 11);
});

test("period navigation preserves week and moves quarter/year boundaries", () => {
  assert.equal(new Date(shiftTimeTrackingAnchor(local(2026,12,11), "month", -1)).getMonth(), 10);
  assert.equal(new Date(shiftTimeTrackingAnchor(local(2026,12,11), "season", -1)).getMonth(), 8);
  assert.equal(new Date(shiftTimeTrackingAnchor(local(2026,12,11), "year", 1)).getFullYear(), 2027);
});

test("future periods return zero elapsed days and no misleading previous comparison", () => {
  const future = local(2027,1,5);
  const report = buildTimeTrackingDashboard({ tasks, projects, entries, statuses, priorities, period:"month", anchor:future, now:NOW });
  assert.equal(report.daysInRange, 0);
  assert.equal(report.trackedMinutes, 0);
  assert.equal(report.previousTrackedMinutes, null);
});

test("daily average uses active days, not all calendar days", () => {
  const report = buildTimeTrackingDashboard({ tasks, projects, entries, statuses, priorities, period:"month", anchor:NOW, now:NOW });
  assert.equal(report.activeDays, 3);
  assert.equal(report.dailyAverageMinutes, 115);
});


test("tasks completed in the selected period count even when no time was logged", () => {
  const untracked = {
    id: "t5", title: "Quick follow-up", status: "done", priority: 1, projectId: null,
    archivedAt: null, createdAt: local(2026, 12, 10), completedAt: local(2026, 12, 11, 9), dueAt: null,
    estimatedMinutes: null
  };
  const report = buildTimeTrackingDashboard({
    tasks: [...tasks, untracked], projects, entries, statuses, priorities,
    period: "month", anchor: NOW, now: NOW
  });
  assert.equal(report.doneTasks.length, 2);
  assert.ok(report.doneTasks.some((task) => task.id === "t5"));
});

test("large time-tracking workspaces aggregate without losing task or session totals", () => {
  const manyTasks = Array.from({ length: 10000 }, (_, index) => ({
    id: `bulk-${index}`, title: `Task ${index}`, status: index % 5 === 0 ? "done" : "todo",
    priority: index % 3, projectId: index % 2 ? "p1" : null, archivedAt: null,
    createdAt: local(2026, 1, 1) + index * 1000,
    completedAt: index % 5 === 0 ? local(2026, 12, 10, 12) : null,
    dueAt: null, estimatedMinutes: 30
  }));
  const manyEntries = manyTasks.map((task, index) => ({
    id: `bulk-entry-${index}`, taskId: task.id,
    startedAt: local(2026, 12, 10, 8) + (index % 8) * 60 * 60000,
    endedAt: local(2026, 12, 10, 8) + (index % 8) * 60 * 60000 + 15 * 60000,
    durationMinutes: 15, note: "bulk"
  }));
  const report = buildTimeTrackingDashboard({
    tasks: manyTasks, projects, entries: manyEntries, statuses, priorities,
    period: "all", anchor: NOW, now: NOW
  });
  assert.equal(report.entriesInRange.length, 10000);
  assert.equal(report.trackedMinutes, 150000);
  assert.equal(report.tasksInScope, 10000);
  assert.equal(report.topTasks.length, 8);
});


test("Pomodoro focus entries flow into the same Time Tracking totals and task rows", () => {
  const pomodoroStart = local(2026,12,11,8);
  const pomodoro = { id:"forest-session", taskId:"t2", startedAt:pomodoroStart, endedAt:pomodoroStart + 25 * 60000, durationMinutes:25, note:createPomodoroEntryNote(25,"completed") };
  const report = buildTimeTrackingDashboard({ tasks, projects, entries:[...entries,pomodoro], statuses, priorities, period:"month", anchor:NOW, projectId:"p1", now:NOW });
  assert.equal(report.trackedMinutes, 310);
  assert.equal(report.entriesInRange.find((entry) => entry.id === "forest-session")?.minutesInRange, 25);
  assert.equal(report.topTasks.find((task) => task.id === "t2")?.minutes, 190);
});
