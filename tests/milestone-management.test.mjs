import test from "node:test";
import assert from "node:assert/strict";
import {
  getMilestoneProgress,
  getMilestoneTiming,
  getMilestoneTimelineRange,
  getMilestoneTimelineSegment
} from "../src/domain/projects/project-insights.mjs";
import { normalizeMilestoneDependencies, getProjectDeliverySignals } from "../src/domain/projects/project-operations.mjs";
import { normalizeProjectWorkspaceData } from "../src/domain/projects/project-workspace-validation.mjs";

const day = (year, month, date, hour = 12) => new Date(year, month - 1, date, hour).getTime();
const statuses = [
  { id: "todo", isCompleted: false },
  { id: "doing", isCompleted: false },
  { id: "done", isCompleted: true }
];

test("legacy milestones normalize to pending, normal priority and a safe manual progress source", () => {
  const [milestone] = normalizeMilestoneDependencies([{ id: "m1", title: "Legacy", dueAt: null }]);
  assert.equal(milestone.status, "pending");
  assert.equal(milestone.startAt, null);
  assert.equal(milestone.priority, "normal");
  assert.equal(milestone.progress, 0);
  assert.equal(milestone.progressMode, "manual");
});

test("milestone normalization preserves enhanced fields and clamps manual progress", () => {
  const [milestone] = normalizeMilestoneDependencies([{
    id: "m1", title: "Release", status: "in-progress", priority: "critical", startAt: day(2026, 12, 10), dueAt: day(2026, 12, 20), progress: 125, progressMode: "manual"
  }]);
  assert.equal(milestone.status, "in-progress");
  assert.equal(milestone.priority, "critical");
  assert.equal(milestone.progress, 100);
  assert.equal(milestone.progressMode, "manual");
});

test("milestone normalization rejects an inverted start and due date range", () => {
  assert.throws(() => normalizeMilestoneDependencies([{
    id: "m1", title: "Invalid schedule", status: "pending", startAt: day(2026, 12, 20), dueAt: day(2026, 12, 10)
  }]), /starts after its target date/);
});

test("project workspace keeps older milestone records and supplies extended defaults", () => {
  const normalized = normalizeProjectWorkspaceData("p1", { milestones: [{ id: "m1", title: "Existing", status: "pending", linkedTaskIds: ["t1"] }] });
  assert.equal(normalized.milestones[0].progressMode, "tasks");
  assert.equal(normalized.milestones[0].priority, "normal");
  assert.equal(normalized.milestones[0].progress, 0);
});

test("milestone progress derives from linked task completion when task mode is enabled", () => {
  const progress = getMilestoneProgress({ status: "in-progress", progressMode: "tasks" }, [
    { id: "a", status: "done" }, { id: "b", status: "doing" }, { id: "c", status: "todo" }
  ], statuses);
  assert.equal(progress.percent, 33);
  assert.equal(progress.source, "tasks");
  assert.equal(progress.label, "1/3 linked tasks complete");
});

test("milestone progress uses manual value when selected or when no task links exist", () => {
  assert.equal(getMilestoneProgress({ status: "in-progress", progressMode: "manual", progress: 42 }, [], statuses).percent, 42);
  assert.equal(getMilestoneProgress({ status: "pending", progressMode: "tasks", progress: 25 }, [], statuses).percent, 25);
});

test("completed milestones always report 100 percent", () => {
  assert.equal(getMilestoneProgress({ status: "completed", progress: 17 }, [], statuses).percent, 100);
});

test("milestone timing distinguishes cancelled, due today, due soon, upcoming and overdue", () => {
  const now = day(2026, 12, 12, 9);
  assert.equal(getMilestoneTiming({ status: "cancelled", dueAt: day(2026, 12, 1) }, now), "cancelled");
  assert.equal(getMilestoneTiming({ status: "pending", dueAt: day(2026, 12, 12) }, now), "due-today");
  assert.equal(getMilestoneTiming({ status: "in-progress", dueAt: day(2026, 12, 18) }, now), "due-soon");
  assert.equal(getMilestoneTiming({ status: "pending", dueAt: day(2026, 12, 24) }, now), "upcoming");
  assert.equal(getMilestoneTiming({ status: "in-progress", dueAt: day(2026, 12, 11) }, now), "overdue");
});

test("milestone timeline uses project dates and returns bounded schedule positions", () => {
  const milestones = [
    { id: "a", startAt: day(2026, 12, 1), dueAt: day(2026, 12, 10) },
    { id: "b", startAt: day(2026, 12, 11), dueAt: day(2026, 12, 20) }
  ];
  const range = getMilestoneTimelineRange(milestones, { startAt: day(2026, 12, 1), dueAt: day(2026, 12, 20) });
  assert.equal(range.startAt, day(2026, 12, 1));
  assert.equal(range.endAt, day(2026, 12, 20));
  const segment = getMilestoneTimelineSegment(milestones[0], range);
  assert.equal(segment.left, 0);
  assert.ok(segment.width > 40 && segment.width < 60);
  assert.equal(getMilestoneTimelineSegment({ id: "c", startAt: null, dueAt: null }, range), null);
});

test("cancelled milestones are excluded from delivery risk counts", () => {
  const now = day(2026, 12, 12);
  const result = getProjectDeliverySignals({
    project: { dueAt: null },
    milestones: [
      { id: "cancelled", status: "cancelled", dueAt: day(2026, 12, 1), dependsOnMilestoneIds: [] },
      { id: "overdue", status: "in-progress", dueAt: day(2026, 12, 1), dependsOnMilestoneIds: [] }
    ],
    now
  });
  assert.equal(result.overdueMilestones, 1);
});
