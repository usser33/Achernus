import test from "node:test";
import assert from "node:assert/strict";
import { buildSanctuarySnapshot } from "../src/domain/overview/sanctuary.mjs";

function local(year, month, day, hour = 12, minute = 0) {
  return new Date(year, month, day, hour, minute).getTime();
}

test("Sanctuary reports weekly completions, total remaining tasks, Pomodoro trees and tracked focus time", () => {
  const now = local(2026, 11, 13, 12);
  const weekStart = local(2026, 11, 7, 0);
  const tasks = [
    { id: "legacy-done", title: "Legacy completion", status: "done", completedAt: local(2026, 11, 8, 15), archivedAt: null, dueAt: local(2026, 11, 9) },
    { id: "event-done", title: "History completion", status: "done", completedAt: local(2026, 11, 9, 15), archivedAt: null, dueAt: local(2026, 11, 10) },
    { id: "open-one", title: "Open task", status: "todo", completedAt: null, archivedAt: null, dueAt: null },
    { id: "open-two", title: "Another task", status: "in-progress", completedAt: null, archivedAt: null, dueAt: local(2026, 11, 15) },
    { id: "cancelled", title: "Cancelled", status: "cancelled", completedAt: null, archivedAt: null, dueAt: local(2026, 11, 11) },
    { id: "archived", title: "Archived", status: "todo", completedAt: null, archivedAt: local(2026, 11, 10), dueAt: local(2026, 11, 11) }
  ];
  const timeEntries = [
    { id: "pom-1", taskId: "open-one", startedAt: local(2026, 11, 8, 10), endedAt: local(2026, 11, 8, 10, 25), note: "[[ACHERNUS_POMODORO:v1;minutes=25;status=completed]]" },
    { id: "pom-2", taskId: "open-one", startedAt: local(2026, 11, 10, 10), endedAt: local(2026, 11, 10, 10, 25), note: "[[ACHERNUS_POMODORO:v1;minutes=25;status=completed]]" },
    { id: "manual-1", taskId: "open-two", startedAt: local(2026, 11, 11, 10), endedAt: local(2026, 11, 11, 10, 30), note: "Planning" },
    { id: "manual-2", taskId: "open-two", startedAt: local(2026, 11, 12, 10), endedAt: local(2026, 11, 12, 11), note: "Deep work" },
    { id: "running", taskId: "open-two", startedAt: local(2026, 11, 13, 9), endedAt: null, note: "Focus" }
  ];
  const milestones = [
    { id: "done-milestone", projectId: "p1", title: "Delivered", status: "completed", completedAt: local(2026, 11, 9), dueAt: local(2026, 11, 9), linkedTaskIds: [] },
    { id: "next-milestone", projectId: "p1", title: "Release", status: "pending", completedAt: null, dueAt: local(2026, 11, 14), linkedTaskIds: [], progress: 40 }
  ];
  const snapshot = buildSanctuarySnapshot({
    now,
    tasks,
    projects: [{ id: "p1", name: "Achernus", status: "active", archivedAt: null }],
    milestones,
    activityRecords: [{ id: "event-1", entityType: "task", entityId: "event-done", action: "task.status-changed", timestamp: local(2026, 11, 9, 14), metadata: { previousStatus: "todo", status: "done" } }],
    timeEntries,
    statuses: [{ id: "done", isCompleted: true }, { id: "todo", isCompleted: false }, { id: "in-progress", isCompleted: false }],
    completedStatusIds: new Set(["done"])
  });

  assert.equal(snapshot.weekStart, weekStart);
  assert.equal(snapshot.completedTasks, 2);
  assert.equal(snapshot.remainingTasks, 2);
  assert.equal(snapshot.treesGrown, 2);
  assert.equal(snapshot.focusMinutes, 320);
  assert.equal(snapshot.focusStreakDays, 4);
  assert.equal(snapshot.milestonesCompletedThisWeek, 1);
  assert.equal(snapshot.weeklyScore, 11);
  assert.equal(snapshot.overdueTasks, 0);
  assert.equal(snapshot.nextItem.kind, "milestone");
  assert.equal(snapshot.nextItem.title, "Release");
  assert.equal(snapshot.nextItem.projectName, "Achernus");
  assert.equal(snapshot.nextItem.daysUntil, 1);
  assert.equal(snapshot.nextItem.progress, 40);
});

test("Sanctuary falls back to the next dated open task when no milestone is scheduled", () => {
  const now = local(2026, 11, 13, 12);
  const snapshot = buildSanctuarySnapshot({
    now,
    tasks: [
      { id: "later", title: "Later", status: "todo", completedAt: null, archivedAt: null, dueAt: local(2026, 11, 18) },
      { id: "soon", title: "Soon", status: "todo", completedAt: null, archivedAt: null, dueAt: local(2026, 11, 14) }
    ],
    projects: [], milestones: [], timeEntries: [], statuses: [{ id: "done", isCompleted: true }], completedStatusIds: new Set(["done"])
  });
  assert.equal(snapshot.remainingTasks, 2);
  assert.equal(snapshot.nextItem.kind, "task");
  assert.equal(snapshot.nextItem.id, "soon");
  assert.equal(snapshot.nextItem.daysUntil, 1);
});

test("Sanctuary returns a calm empty state without fabricated tasks, trees or focus time", () => {
  const snapshot = buildSanctuarySnapshot({ now: local(2026, 11, 13), tasks: [], projects: [], milestones: [], timeEntries: [], statuses: [] });
  assert.equal(snapshot.completedTasks, 0);
  assert.equal(snapshot.remainingTasks, 0);
  assert.equal(snapshot.treesGrown, 0);
  assert.equal(snapshot.focusMinutes, 0);
  assert.equal(snapshot.focusStreakDays, 0);
  assert.equal(snapshot.weeklyScore, 0);
  assert.equal(snapshot.nextItem, null);
});
