import test from "node:test";
import assert from "node:assert/strict";
import { buildWorkspaceTelemetry, updateWorkspaceTelemetryClock, getLocalWeekBounds, getLocalDayBounds } from "../src/domain/overview/workspace-telemetry.mjs";
import { normalizeWorkspaceTelemetrySettings } from "../src/domain/overview/workspace-telemetry-settings.mjs";

function at(year, month, day, hour = 12) { return new Date(year, month, day, hour, 0, 0, 0).getTime(); }

test("workspace telemetry aggregates task completion events, delivery, milestones, goals and focus", () => {
  const now = at(2026, 11, 16); // Wednesday, local time.
  const week = getLocalWeekBounds(now);
  const tasks = [
    { id: "t1", title: "Ship", status: "done", dueAt: at(2026, 11, 16), completedAt: at(2026, 11, 16), archivedAt: null },
    { id: "t2", title: "Review", status: "todo", dueAt: at(2026, 11, 18), completedAt: null, archivedAt: null },
    { id: "t3", title: "Archived", status: "todo", dueAt: at(2026, 11, 17), completedAt: null, archivedAt: at(2026, 11, 15) },
    { id: "t4", title: "No due date", status: "todo", dueAt: null, completedAt: null, archivedAt: null }
  ];
  const projects = [
    { id: "p1", name: "Achernus", status: "active", archivedAt: null },
    { id: "p2", name: "Old project", status: "active", archivedAt: at(2026, 11, 1) }
  ];
  const milestones = [
    { id: "m1", projectId: "p1", title: "Foundation", dueAt: at(2026, 11, 15), status: "completed" },
    { id: "m2", projectId: "p1", title: "Release", dueAt: at(2026, 11, 18), status: "pending" },
    { id: "m3", projectId: "p1", title: "Cancelled", dueAt: at(2026, 11, 17), status: "cancelled" },
    { id: "m4", projectId: "p2", title: "Archived project milestone", dueAt: at(2026, 11, 19), status: "pending" }
  ];
  const activityRecords = [{ entityType: "task", entityId: "t1", action: "task.status-changed", timestamp: at(2026, 11, 16, 10), metadata: { previousStatus: "todo", status: "done" } }];
  const timeEntries = [{ id: "focus-1", taskId: "t1", startedAt: at(2026, 11, 16, 9), endedAt: at(2026, 11, 16, 9) + 25 * 60_000, note: "[[ACHERNUS_POMODORO:v1;minutes=25;status=completed]]" }];
  const result = buildWorkspaceTelemetry({
    now, tasks, projects, milestones,
    globalGoals: [
      { id: "g1", status: "active", currentValue: 40, targetValue: 100 },
      { id: "g2", status: "completed", currentValue: 1, targetValue: 1 }
    ],
    activityRecords, timeEntries, completedStatusIds: new Set(["done"])
  });

  assert.equal(result.weekStart, week.start);
  assert.equal(result.completedThisWeek, 1);
  assert.equal(result.completedToday, 1);
  assert.ok(Math.abs(result.averageTasksPerDay - (1 / 3)) < 0.0001);
  assert.equal(result.scheduledTasks, 2);
  assert.equal(result.completedScheduledTasks, 1);
  assert.equal(result.weeklyDelivery, 50);
  assert.equal(result.activeProjects, 1);
  assert.equal(result.completedMilestones, 1);
  assert.equal(result.totalMilestones, 2);
  assert.equal(result.milestoneProgress, 50);
  assert.equal(result.nextMilestone.id, "m2");
  assert.equal(result.nextMilestoneDays, 2);
  assert.equal(result.globalGoalProgress, 70);
  assert.equal(result.pomodoro.completedSessions, 1);
  assert.equal(result.pomodoro.treesGrown, 1);
  assert.equal(result.pomodoro.focusMinutes, 25);
  assert.ok(result.weekProgress > 0 && result.weekProgress < 100);
});

test("legacy completed task without activity history falls back to completedAt exactly once", () => {
  const now = at(2026, 11, 16);
  const result = buildWorkspaceTelemetry({
    now,
    tasks: [{ id: "legacy", status: "done", archivedAt: null, completedAt: at(2026, 11, 16) }],
    completedStatusIds: new Set(["done"])
  });
  assert.equal(result.completedToday, 1);
  assert.equal(result.completedThisWeek, 1);
});

test("future and previous week navigation never presents future elapsed progress as live", () => {
  const now = at(2026, 11, 16);
  const past = buildWorkspaceTelemetry({ now, weekOffset: -1 });
  const future = buildWorkspaceTelemetry({ now, weekOffset: 1 });
  assert.equal(past.weekProgress, 100);
  assert.equal(future.weekProgress, 0);
  assert.equal(past.weekOffset, -1);
  assert.equal(future.weekOffset, 1);
});

test("local day bounds preserve calendar-day semantics", () => {
  const start = at(2026, 11, 16, 0);
  const bounds = getLocalDayBounds(at(2026, 11, 16, 19));
  assert.equal(bounds.start, start);
  assert.equal(new Date(bounds.end).getDate(), 17);
});

test("telemetry settings normalize separate floating gauge preferences and migrate the former shared switch", () => {
  const defaults = { mode: "auto", gaugesMinimized: false, weeklyGaugeMinimized: false, milestoneGaugeMinimized: false };
  assert.deepEqual(normalizeWorkspaceTelemetrySettings(), defaults);
  assert.deepEqual(normalizeWorkspaceTelemetrySettings({ mode: "expanded" }), { ...defaults, mode: "expanded" });
  assert.deepEqual(normalizeWorkspaceTelemetrySettings({ mode: "unsupported" }), defaults);
  assert.deepEqual(normalizeWorkspaceTelemetrySettings({ mode: "compact", gaugesMinimized: true }), { mode: "compact", gaugesMinimized: true, weeklyGaugeMinimized: true, milestoneGaugeMinimized: true });
  assert.deepEqual(normalizeWorkspaceTelemetrySettings({ weeklyGaugeMinimized: true }), { ...defaults, gaugesMinimized: false, weeklyGaugeMinimized: true });
  assert.deepEqual(normalizeWorkspaceTelemetrySettings({ weeklyGaugeMinimized: true, milestoneGaugeMinimized: true }), { ...defaults, gaugesMinimized: true, weeklyGaugeMinimized: true, milestoneGaugeMinimized: true });
});


test("weekly delivery respects the due-day deadline when reviewing historical weeks", () => {
  const now = at(2026, 11, 30); // A later week than the task deadlines.
  const due = at(2026, 11, 16);
  const deadline = getLocalDayBounds(due).end;
  const tasks = [
    { id: "on-time", status: "todo", dueAt: due, completedAt: null, archivedAt: null },
    { id: "late", status: "done", dueAt: at(2026, 11, 17), completedAt: at(2026, 11, 20), archivedAt: null }
  ];
  const activityRecords = [
    { entityType: "task", entityId: "on-time", action: "task.status-changed", timestamp: deadline - 60_000, metadata: { previousStatus: "todo", status: "done" } },
    { entityType: "task", entityId: "late", action: "task.status-changed", timestamp: getLocalDayBounds(at(2026, 11, 17)).end + 60_000, metadata: { previousStatus: "todo", status: "done" } }
  ];
  const result = buildWorkspaceTelemetry({ now, weekOffset: -2, tasks, activityRecords, completedStatusIds: new Set(["done"]) });
  assert.equal(result.scheduledTasks, 2);
  assert.equal(result.completedScheduledTasks, 1);
  assert.equal(result.weeklyDelivery, 50);
});

test("goal rollups do not double count linked project goals or invent progress for unmeasured goals", () => {
  const now = at(2026, 11, 16);
  const projects = [{ id: "p1", name: "Project", status: "active", archivedAt: null }];
  const projectGoals = [
    { id: "pg-linked", projectId: "p1", title: "Linked", status: "active", currentValue: 50, targetValue: 100, linkedTaskIds: [] },
    { id: "pg-independent", projectId: "p1", title: "Independent", status: "active", currentValue: 80, targetValue: 100, linkedTaskIds: [] }
  ];
  const globalGoals = [
    { id: "g-rollup", status: "active", linkedProjectGoalIds: ["pg-linked"], linkedTaskIds: [] },
    { id: "g-unmeasured", status: "active", linkedProjectGoalIds: [], linkedTaskIds: [] }
  ];
  const result = buildWorkspaceTelemetry({ now, projects, projectGoals, globalGoals });
  assert.equal(result.measurableGoalCount, 2);
  assert.equal(result.globalGoalProgress, 65);
});

test("milestone markers retain local calendar dates for every weekday including Sunday", () => {
  const now = at(2026, 11, 16);
  const week = getLocalWeekBounds(now);
  const sunday = new Date(week.start);
  sunday.setDate(sunday.getDate() + 6);
  const result = buildWorkspaceTelemetry({
    now,
    projects: [{ id: "p1", name: "Project", status: "active", archivedAt: null }],
    milestones: [{ id: "sunday", projectId: "p1", title: "Sunday milestone", dueAt: at(sunday.getFullYear(), sunday.getMonth(), sunday.getDate()), status: "pending" }]
  });
  assert.equal(result.milestoneMarkers.length, 1);
  assert.equal(result.milestoneMarkers[0].date, getLocalDayBounds(sunday.getTime()).start);
  assert.equal(getLocalDateBoundsDayIndex(result.milestoneMarkers[0].date, week.start), 6);
});

function getLocalDateBoundsDayIndex(value, weekStart) {
  const a = new Date(value);
  const b = new Date(weekStart);
  return Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86_400_000);
}


test("live clock updates week progress and a running Pomodoro without rebuilding aggregates", () => {
  const snapshotAt = at(2026, 11, 16, 10);
  const later = at(2026, 11, 16, 10) + 60 * 60_000;
  const entry = { id: "active-focus", startedAt: snapshotAt - 5 * 60_000, endedAt: null, note: "[[ACHERNUS_POMODORO:v1;minutes=25;status=running]]" };
  const snapshot = buildWorkspaceTelemetry({ now: snapshotAt, timeEntries: [entry] });
  const updated = updateWorkspaceTelemetryClock(snapshot, [entry], later);
  assert.equal(updated.pomodoro.focusMinutes, snapshot.pomodoro.focusMinutes + 60);
  assert.equal(updated.pomodoro.todayFocusMinutes, snapshot.pomodoro.todayFocusMinutes + 60);
  assert.ok(updated.weekProgress > snapshot.weekProgress);
  assert.equal(updated.completedThisWeek, snapshot.completedThisWeek);
});

test("live clock advances to a new local day without carrying yesterday's Today marker", () => {
  const mondayNight = at(2026, 11, 14, 23);
  const tuesdayMorning = at(2026, 11, 15, 1);
  const snapshot = buildWorkspaceTelemetry({ now: mondayNight });
  const updated = updateWorkspaceTelemetryClock(snapshot, [], tuesdayMorning);
  assert.equal(updated.dayRows.find((day) => day.isToday)?.label, "TUE");
  assert.equal(updated.dayRows.filter((day) => day.isToday).length, 1);
});
