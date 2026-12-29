import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidLocalDateInput, projectFieldValueToInput, parseProjectFieldInput,
  isProjectFieldValueEmpty, convertProjectFieldValue, getCalendarDayDifference
} from "../src/domain/projects/project-fields.mjs";

test("date fields round-trip local calendar dates without UTC day shifts", () => {
  const input = "2026-12-11";
  assert.equal(isValidLocalDateInput(input), true);
  const parsed = parseProjectFieldInput("date", input);
  assert.equal(parsed.ok, true);
  assert.equal(projectFieldValueToInput("date", parsed.value), input);
});

test("date fields reject impossible dates instead of rolling into another month", () => {
  assert.equal(isValidLocalDateInput("2026-02-30"), false);
  assert.deepEqual(parseProjectFieldInput("date", "2026-02-30"), { ok: false, error: "Enter a valid calendar date." });
});

test("required checkboxes and multi-selects treat unchecked or empty as empty", () => {
  assert.equal(isProjectFieldValueEmpty("checkbox", false), true);
  assert.equal(isProjectFieldValueEmpty("checkbox", true), false);
  assert.equal(isProjectFieldValueEmpty("multi-select", []), true);
  assert.equal(isProjectFieldValueEmpty("multi-select", ["a"]), false);
});

test("numeric, rating, select, email and URL project fields validate values", () => {
  assert.deepEqual(parseProjectFieldInput("number", "12.5"), { ok: true, value: 12.5 });
  assert.equal(parseProjectFieldInput("number", "Infinity").ok, false);
  assert.equal(parseProjectFieldInput("rating", "6").ok, false);
  assert.deepEqual(parseProjectFieldInput("select", "Ready", ["Ready", "Blocked"]), { ok: true, value: "Ready" });
  assert.equal(parseProjectFieldInput("select", "Other", ["Ready", "Blocked"]).ok, false);
  assert.equal(parseProjectFieldInput("email", "not-an-email").ok, false);
  assert.equal(parseProjectFieldInput("url", "javascript:alert(1)").ok, false);
});

test("changing field types converts compatible values and refuses lossy select changes", () => {
  assert.deepEqual(convertProjectFieldValue("42", "text", "number"), { ok: true, value: 42 });
  assert.equal(convertProjectFieldValue("not a number", "text", "number").ok, false);
  assert.equal(convertProjectFieldValue("Legacy", "text", "select", ["New", "Current"]).ok, false);
  assert.deepEqual(convertProjectFieldValue("2026-12-11", "text", "date").ok, true);
});

test("calendar day difference follows local civil dates across DST boundaries", () => {
  const before = new Date(2026, 2, 7, 12).getTime();
  const after = new Date(2026, 2, 9, 12).getTime();
  assert.equal(getCalendarDayDifference(after, before), 2);
});

test("project date ranges reject an end date earlier than the start date", async () => {
  const { parseProjectDateRange } = await import("../src/domain/projects/project-fields.mjs");
  assert.equal(parseProjectDateRange("2026-12-12", "2026-12-11").ok, false);
  assert.deepEqual(parseProjectDateRange("2026-12-11", "2026-12-11").ok, true);
  assert.deepEqual(parseProjectDateRange("", "2026-12-11"), { ok: true, startAt: null, dueAt: new Date(2026, 11, 11, 12).getTime() });
});

test("manual project progress accepts only values between zero and one hundred", async () => {
  const { parseManualProgress } = await import("../src/domain/projects/project-fields.mjs");
  assert.deepEqual(parseManualProgress(""), { ok: true, value: null });
  assert.deepEqual(parseManualProgress("32.5"), { ok: true, value: 32.5 });
  assert.equal(parseManualProgress("-1").ok, false);
  assert.equal(parseManualProgress("101").ok, false);
  assert.equal(parseManualProgress("Infinity").ok, false);
});

test("optional non-negative numeric fields reject invalid or negative capacity", async () => {
  const { parseOptionalNonNegativeNumber } = await import("../src/domain/projects/project-fields.mjs");
  assert.deepEqual(parseOptionalNonNegativeNumber("", "Capacity"), { ok: true, value: null });
  assert.deepEqual(parseOptionalNonNegativeNumber("37.5", "Capacity"), { ok: true, value: 37.5 });
  assert.equal(parseOptionalNonNegativeNumber("-1", "Capacity").ok, false);
  assert.equal(parseOptionalNonNegativeNumber("NaN", "Capacity").ok, false);
});

test("project service timestamp validation rejects invalid ranges before persistence", async () => {
  const { validateProjectTimestampRange } = await import("../src/domain/projects/project-fields.mjs");
  assert.deepEqual(validateProjectTimestampRange(null, null), { ok: true });
  assert.deepEqual(validateProjectTimestampRange(10, 20), { ok: true });
  const start = new Date(2026, 11, 12, 12).getTime();
  const due = new Date(2026, 11, 11, 12).getTime();
  assert.equal(validateProjectTimestampRange(start, due).ok, false);
  assert.equal(validateProjectTimestampRange(Number.NaN, null).ok, false);
  assert.equal(validateProjectTimestampRange(null, Number.POSITIVE_INFINITY).ok, false);
});

test("project date ranges compare local calendar days rather than clock times", async () => {
  const { validateProjectTimestampRange } = await import("../src/domain/projects/project-fields.mjs");
  const start = new Date(2026, 11, 11, 18, 30).getTime();
  const dueSameDay = new Date(2026, 11, 11, 12, 0).getTime();
  const duePreviousDay = new Date(2026, 11, 10, 23, 59).getTime();
  assert.deepEqual(validateProjectTimestampRange(start, dueSameDay), { ok: true });
  assert.equal(validateProjectTimestampRange(start, duePreviousDay).ok, false);
});
