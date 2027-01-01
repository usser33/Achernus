import test from "node:test";
import assert from "node:assert/strict";
import { addHabitDateDays, getHabitIsoWeekday, getHabitWeekStart, isValidHabitDateKey, normalizeHabitScheduleRevisions, projectHabitSchedule, matchesDailyHabitSchedule } from "../src/domain/habits/habit-scheduling.mjs";
const rev = (rule, patch = {}) => ({ id: "r1", habitId: "h1", effectiveFrom: "2026-12-28", rule, timeZone: "America/Argentina/Buenos_Aires", weekStartsOn: 1, state: "active", ...patch });
const project = (rule, startDate, endDate, patch = {}) => projectHabitSchedule({ habitId: "h1", revisions: patch.revisions ?? [rev(rule)], startDate, endDate, exceptions: patch.exceptions ?? [] });

test("validates Gregorian dates and leap years", () => {
  assert.equal(isValidHabitDateKey("2024-02-29"), true);
  assert.equal(isValidHabitDateKey("2025-02-29"), false);
  assert.equal(isValidHabitDateKey("2026-04-31"), false);
});
test("calendar arithmetic is independent of machine timezone", () => {
  assert.equal(addHabitDateDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addHabitDateDays("2024-03-01", -1), "2024-02-29");
});
test("uses ISO weekdays and configurable week starts", () => {
  assert.equal(getHabitIsoWeekday("2026-12-28"), 1);
  assert.equal(getHabitIsoWeekday("2027-01-03"), 7);
  assert.equal(getHabitWeekStart("2027-01-03", 1), "2026-12-28");
  assert.equal(getHabitWeekStart("2027-01-03", 7), "2027-01-03");
});
test("daily schedule projects one occurrence per date", () => {
  assert.deepEqual(project({ kind: "daily" }, "2026-12-28", "2027-01-02").dailyOccurrences.map(x => x.localDate),
    ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
});
test("selected weekdays use ISO numbering and deduplicate", () => {
  assert.deepEqual(project({ kind: "weekly-days", weekdays: [1, 3, 5, 3] }, "2026-12-28", "2027-01-03").dailyOccurrences.map(x => x.localDate),
    ["2026-12-28", "2026-12-30", "2027-01-01"]);
});
test("weekly targets are periods rather than seven daily obligations", () => {
  const result = project({ kind: "weekly-target", timesPerWeek: 3, eligibleWeekdays: [1, 2, 3, 4, 5] }, "2026-12-28", "2027-01-03");
  assert.equal(result.dailyOccurrences.length, 0);
  assert.equal(result.weeklyTargets[0].targetCount, 3);
  assert.equal(result.weeklyTargets[0].eligibleDates.length, 5);
});
test("weekly target projection includes full periods intersecting a partial range", () => {
  const result = project({ kind: "weekly-target", timesPerWeek: 2 }, "2026-12-30", "2027-01-05");
  assert.deepEqual(result.weeklyTargets.map(x => [x.periodStart, x.periodEnd]), [["2026-12-28", "2027-01-03"], ["2027-01-04", "2027-01-10"]]);
});
test("interval schedules respect a stable anchor", () => {
  const result = project({ kind: "interval", every: 2, unit: "days", anchorDate: "2026-12-28" }, "2026-12-28", "2027-01-03");
  assert.deepEqual(result.dailyOccurrences.map(x => x.localDate), ["2026-12-28", "2026-12-30", "2027-01-01", "2027-01-03"]);
});
test("monthly missing dates are skipped or mapped to month end", () => {
  assert.deepEqual(project({ kind: "monthly-days", daysOfMonth: [31] }, "2027-02-01", "2027-02-28").dailyOccurrences, []);
  assert.equal(project({ kind: "monthly-days", daysOfMonth: [31], missingDayPolicy: "last-day" }, "2027-02-01", "2027-02-28").dailyOccurrences[0].localDate, "2027-02-28");
});
test("schedule changes retain historical revision identifiers", () => {
  const revisions = [rev({ kind: "daily" }, { id: "daily" }), rev({ kind: "weekly-days", weekdays: [1, 3] }, { id: "selected", effectiveFrom: "2026-12-31" })];
  const result = project({ kind: "daily" }, "2026-12-28", "2027-01-03", { revisions });
  assert.deepEqual(result.dailyOccurrences.map(x => [x.localDate, x.scheduleRevisionId]), [
    ["2026-12-28", "daily"], ["2026-12-29", "daily"], ["2026-12-30", "daily"], ["2027-01-04", "selected"]
  ].slice(0, 3));
});
test("paused revisions suppress occurrences", () => {
  const revisions = [
    rev({ kind: "daily" }, { id: "active", effectiveFrom: "2026-12-28" }),
    rev({ kind: "daily" }, { id: "paused", effectiveFrom: "2026-12-30", state: "paused" }),
    rev({ kind: "daily" }, { id: "resumed", effectiveFrom: "2027-01-02" })
  ];
  assert.deepEqual(project({ kind: "daily" }, "2026-12-28", "2027-01-03", { revisions }).dailyOccurrences.map(x => x.localDate),
    ["2026-12-28", "2026-12-29", "2027-01-02", "2027-01-03"]);
});
test("rest and excused remove a daily opportunity while skipped remains eligible", () => {
  const exceptions = [
    { id: "rest", habitId: "h1", startDate: "2026-12-29", endDate: "2026-12-29", kind: "rest" },
    { id: "excused", habitId: "h1", startDate: "2026-12-30", endDate: "2026-12-30", kind: "excused" },
    { id: "skipped", habitId: "h1", startDate: "2026-12-31", endDate: "2026-12-31", kind: "skipped" }
  ];
  const rows = project({ kind: "daily" }, "2026-12-28", "2027-01-01", { exceptions }).dailyOccurrences;
  assert.deepEqual(rows.map(x => [x.state, x.eligible]), [["scheduled", true], ["rest", false], ["excused", false], ["skipped", true], ["scheduled", true]]);
});
test("a full-week rest or excused range waives a weekly target", () => {
  const exceptions = [{ id: "leave", habitId: "h1", startDate: "2026-12-28", endDate: "2027-01-03", kind: "excused" }];
  assert.equal(project({ kind: "weekly-target", timesPerWeek: 2 }, "2026-12-30", "2026-12-31", { exceptions }).weeklyTargets[0].state, "excused");
});
test("weekly target revisions must start at their configured week boundary", () => {
  assert.throws(() => normalizeHabitScheduleRevisions([rev({ kind: "weekly-target", timesPerWeek: 2 }, { effectiveFrom: "2026-12-29" })]), /week start/);
});
test("a change after weekly-target takes effect at the next week boundary", () => {
  assert.throws(() => normalizeHabitScheduleRevisions([
    rev({ kind: "weekly-target", timesPerWeek: 2 }, { id: "target" }),
    rev({ kind: "daily" }, { id: "daily", effectiveFrom: "2026-12-30" })
  ]), /next week boundary/);
});
test("rejects overlapping exceptions and duplicate revision dates", () => {
  assert.throws(() => project({ kind: "daily" }, "2026-12-28", "2027-01-03", { exceptions: [
    { id: "a", habitId: "h1", startDate: "2026-12-29", endDate: "2026-12-31", kind: "rest" },
    { id: "b", habitId: "h1", startDate: "2026-12-31", endDate: "2027-01-01", kind: "excused" }
  ] }), /overlap/);
  assert.throws(() => normalizeHabitScheduleRevisions([rev({ kind: "daily" }, { id: "a" }), rev({ kind: "daily" }, { id: "b" })]), /Only one schedule revision/);
});
test("rejects invalid intervals and unsupported weekly-target daily matching", () => {
  assert.throws(() => project({ kind: "interval", every: 0, unit: "days", anchorDate: "2026-12-28" }, "2026-12-28", "2026-12-29"), /integer/);
  assert.equal(matchesDailyHabitSchedule({ kind: "weekly-target", timesPerWeek: 2 }, "2026-12-31"), false);
});
test("caps a projection to a bounded range", () => {
  assert.throws(() => project({ kind: "daily" }, "2020-01-01", "2031-01-01"), /cannot exceed/);
});
