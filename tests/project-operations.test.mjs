import test from "node:test";
import assert from "node:assert/strict";
import {
  assertMilestoneDependencyGraph,
  getCrmFollowUpState,
  getCrmPipelineSummary,
  getGoalOutcomeProgress,
  getMilestoneBlockers,
  getProjectDeliverySignals,
  normalizeGoalKeyResults,
  normalizeMilestoneDependencies,
  parseGoalKeyResultsJson
} from "../src/domain/projects/project-operations.mjs";
import { normalizeProjectWorkspaceData } from "../src/domain/projects/project-workspace-validation.mjs";

const day = (year, month, date, hour = 12) => new Date(year, month - 1, date, hour).getTime();

test("goal key results normalize IDs, numbers and ignore a completely blank editor row", () => {
  const rows = parseGoalKeyResultsJson(JSON.stringify([
    { id: "kr1", title: "New customers", currentValue: "25", targetValue: "100", unit: "users" },
    { id: "blank", title: "", currentValue: 0, targetValue: 0, unit: "" }
  ]));
  assert.deepEqual(rows, [{ id: "kr1", title: "New customers", currentValue: 25, targetValue: 100, unit: "users" }]);
});

test("key results reject invalid target and duplicate IDs", () => {
  assert.throws(() => normalizeGoalKeyResults([{ id: "a", title: "Outcome", currentValue: 1, targetValue: 0 }]), /target greater than zero/);
  assert.throws(() => normalizeGoalKeyResults([{ id: "a", title: "A", currentValue: 0, targetValue: 1 }, { id: "a", title: "B", currentValue: 0, targetValue: 2 }]), /IDs must be unique/);
});

test("goal progress averages key-result completion and takes precedence over legacy numeric fields", () => {
  const goal = { status: "active", currentValue: 99, targetValue: 100, keyResults: [
    { id: "a", title: "A", currentValue: 50, targetValue: 100 },
    { id: "b", title: "B", currentValue: 25, targetValue: 50 }
  ] };
  const progress = getGoalOutcomeProgress(goal);
  assert.equal(progress.percent, 50);
  assert.equal(progress.source, "key-results");
  assert.equal(progress.label, "0/2 key results complete");
});

test("goal progress falls back to linked task completion and then numeric goal value", () => {
  assert.equal(getGoalOutcomeProgress({ status: "active" }, [{ status: "done" }, { status: "todo" }], [{ id: "done", isCompleted: true }]).percent, 50);
  assert.equal(getGoalOutcomeProgress({ status: "active", currentValue: 4, targetValue: 8 }).percent, 50);
});

test("milestone dependency graph normalizes missing/self references and reports blockers", () => {
  const rows = normalizeMilestoneDependencies([
    { id: "a", status: "pending", dependsOnMilestoneIds: ["missing", "a"] },
    { id: "b", status: "pending", dependsOnMilestoneIds: ["a"] }
  ]);
  assert.deepEqual(rows[0].dependsOnMilestoneIds, []);
  assert.deepEqual(getMilestoneBlockers(rows[1], rows).map((item) => item.id), ["a"]);
});

test("milestone dependency cycles are rejected", () => {
  assert.throws(() => assertMilestoneDependencyGraph([
    { id: "a", dependsOnMilestoneIds: ["b"] },
    { id: "b", dependsOnMilestoneIds: ["c"] },
    { id: "c", dependsOnMilestoneIds: ["a"] }
  ]), /cycle/);
});

test("CRM follow-up state compares local calendar days, not exact hours", () => {
  const now = day(2026, 12, 11, 16);
  assert.equal(getCrmFollowUpState({ nextFollowUpAt: day(2026, 12, 11, 8) }, now), "today");
  assert.equal(getCrmFollowUpState({ nextFollowUpAt: day(2026, 12, 10, 23) }, now), "overdue");
  assert.equal(getCrmFollowUpState({ nextFollowUpAt: day(2026, 12, 12, 0) }, now), "upcoming");
  assert.equal(getCrmFollowUpState({ nextFollowUpAt: null }, now), "none");
});

test("CRM pipeline counts lifecycle stages and scheduled follow-ups", () => {
  const now = day(2026, 12, 11);
  const summary = getCrmPipelineSummary([
    { lifecycleStage: "lead", nextFollowUpAt: day(2026, 12, 10) },
    { lifecycleStage: "customer", nextFollowUpAt: day(2026, 12, 11) },
    { lifecycleStage: "customer", nextFollowUpAt: day(2026, 12, 15) },
    { lifecycleStage: "invalid", nextFollowUpAt: null }
  ], now);
  assert.equal(summary.counts.lead, 2);
  assert.equal(summary.counts.customer, 2);
  assert.equal(summary.overdueFollowUps, 1);
  assert.equal(summary.dueToday, 1);
  assert.equal(summary.upcoming, 1);
});

test("delivery signals identify overdue tasks, blocked milestones, unassigned tasks and overdue goals", () => {
  const now = day(2026, 12, 11);
  const result = getProjectDeliverySignals({
    project: { dueAt: null },
    tasks: [
      { id: "t1", status: "todo", dueAt: day(2026, 12, 10), assigneeIds: [] },
      { id: "t2", status: "done", dueAt: day(2026, 12, 10), assigneeIds: ["m1"] }
    ],
    statuses: [{ id: "done", isCompleted: true }],
    milestones: [
      { id: "m1", status: "pending", dueAt: day(2026, 12, 20), dependsOnMilestoneIds: [] },
      { id: "m2", status: "pending", dueAt: day(2026, 12, 20), dependsOnMilestoneIds: ["m1"] }
    ],
    goals: [{ id: "g1", status: "active", dueAt: day(2026, 12, 9) }],
    members: [],
    now
  });
  assert.equal(result.overdueTasks, 1);
  assert.equal(result.unassignedTasks, 1);
  assert.equal(result.blockedMilestones, 1);
  assert.equal(result.atRiskGoals, 1);
  assert.ok(result.signals.some((item) => item.id === "overdue-tasks"));
});

test("project workspace normalization preserves legacy records and adds advanced defaults", () => {
  const normalized = normalizeProjectWorkspaceData("p1", {
    goals: [{ id: "g1", title: "Legacy goal" }],
    milestones: [{ id: "m1", title: "A" }, { id: "m2", title: "B", dependsOnMilestoneIds: ["m1", "missing"] }],
    crmRecords: [{ id: "c1", type: "contact", name: "Sam" }],
    notes: [{ id: "n1", relatedTaskIds: ["t1", "t1", ""] }]
  });
  assert.deepEqual(normalized.goals[0].keyResults, []);
  assert.deepEqual(normalized.milestones[1].dependsOnMilestoneIds, ["m1"]);
  assert.equal(normalized.crmRecords[0].lifecycleStage, "lead");
  assert.equal(normalized.crmRecords[0].nextFollowUpAt, null);
  assert.deepEqual(normalized.notes[0].relatedTaskIds, ["t1"]);
});
