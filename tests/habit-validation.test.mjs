import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeHabitTrackingConfig,
  normalizeHabitTrackingRevisions,
  resolveHabitTrackingRevision,
  validateHabitEntryAgainstTracking
} from "../src/domain/habits/habit-validation.mjs";

const binary = { mode: "binary" };
const measurable = { mode: "measurable", metric: "duration", unit: "minutes", targetValue: 30, targetOperator: "at-least", aggregation: "sum" };
const revision = (id, effectiveFrom, config = binary, habitId = "h1") => ({
  id, habitId, effectiveFrom, config, createdAt: 1_800_000_000_000
});
const entry = (patch = {}) => ({
  id: "e1", habitId: "h1", localDate: "2026-12-31", trackingRevisionId: "r1",
  recordedAt: 1_800_000_000_000, value: null, unitSnapshot: null, note: "",
  source: "manual", sourceId: null, createdAt: 1_800_000_000_000, updatedAt: 1_800_000_000_000,
  ...patch
});

test("normalizes valid binary and measurable tracking configurations", () => {
  assert.deepEqual(normalizeHabitTrackingConfig(binary), binary);
  assert.deepEqual(normalizeHabitTrackingConfig({ ...measurable, unit: " minutes " }), { ...measurable, unit: "minutes" });
});

test("rejects missing, unknown and malformed tracking configurations", () => {
  assert.throws(() => normalizeHabitTrackingConfig(null), /configuration is required/);
  assert.throws(() => normalizeHabitTrackingConfig({ mode: "unknown" }), /Unsupported habit tracking mode/);
  assert.throws(() => normalizeHabitTrackingConfig({ ...measurable, unit: " " }), /unit/);
  assert.throws(() => normalizeHabitTrackingConfig({ ...measurable, unit: "x".repeat(25) }), /unit/);
  assert.throws(() => normalizeHabitTrackingConfig({ ...measurable, targetValue: NaN }), /Target/);
  assert.throws(() => normalizeHabitTrackingConfig({ ...measurable, targetValue: -1 }), /Target/);
  assert.throws(() => normalizeHabitTrackingConfig({ ...measurable, aggregation: "average" }), /aggregation/);
});

test("tracking revisions must be valid, unique and owned by one habit", () => {
  assert.throws(() => normalizeHabitTrackingRevisions([], "h1"), /At least one/);
  assert.throws(() => normalizeHabitTrackingRevisions([revision("r1", "2026-02-30")], "h1"), /invalid/);
  assert.throws(() => normalizeHabitTrackingRevisions([revision("r1", "2026-12-01"), revision("r1", "2026-12-02")], "h1"), /Duplicate tracking revision id/);
  assert.throws(() => normalizeHabitTrackingRevisions([revision("r1", "2026-12-01"), revision("r2", "2026-12-01")], "h1"), /Only one tracking revision/);
  assert.throws(() => normalizeHabitTrackingRevisions([revision("r1", "2026-12-01", binary, "h2")], "h1"), /same habit/);
});

test("resolves the latest tracking revision effective on a local date", () => {
  const rows = [revision("r1", "2026-01-01"), revision("r2", "2026-12-31", measurable)];
  assert.equal(resolveHabitTrackingRevision(rows, "h1", "2026-12-30").id, "r1");
  assert.equal(resolveHabitTrackingRevision(rows, "h1", "2026-12-31").id, "r2");
  assert.throws(() => resolveHabitTrackingRevision(rows, "h1", "2025-12-31"), /No tracking revision/);
});

test("binary entries require the revision effective on the entry date and null values", () => {
  const rows = [revision("r1", "2026-12-01")];
  assert.equal(validateHabitEntryAgainstTracking(entry(), rows).id, "r1");
  assert.throws(() => validateHabitEntryAgainstTracking(entry({ value: 1 }), rows), /Binary/);
  assert.throws(() => validateHabitEntryAgainstTracking(entry({ trackingRevisionId: "missing" }), rows), /effective on its local date/);
  assert.throws(() => validateHabitEntryAgainstTracking(entry({ localDate: "2026-02-30" }), rows), /valid YYYY-MM-DD/);
});

test("measurable entries require finite non-negative values and the active revision", () => {
  const rows = [revision("r1", "2026-12-01", measurable)];
  assert.equal(validateHabitEntryAgainstTracking(entry({ trackingRevisionId: "r1", value: 10 }), rows).id, "r1");
  assert.throws(() => validateHabitEntryAgainstTracking(entry({ trackingRevisionId: "r1", value: -2 }), rows), /non-negative/);
  assert.throws(() => validateHabitEntryAgainstTracking(entry({ trackingRevisionId: "r1", value: Infinity }), rows), /non-negative/);
  assert.throws(() => validateHabitEntryAgainstTracking(entry({ trackingRevisionId: "r1", value: null }), rows), /non-negative/);
});

test("entries reject invalid timestamps and unsupported sources", () => {
  const rows = [revision("r1", "2026-12-01")];
  assert.throws(() => validateHabitEntryAgainstTracking(entry({ recordedAt: -1 }), rows), /timestamp/);
  assert.throws(() => validateHabitEntryAgainstTracking(entry({ source: "imported" }), rows), /source/);
});
