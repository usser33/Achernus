import test from "node:test";
import assert from "node:assert/strict";
import {
  createPomodoroEntryNote,
  parsePomodoroEntryNote,
  updatePomodoroEntryStatus,
  getPomodoroUserNote,
  summarizePomodoroEntries,
  splitPomodoroCountdown
} from "../src/domain/time-tracking/pomodoro.mjs";

const minute = 60000;

test("Pomodoro note metadata round-trips without exposing internal data as the user note", () => {
  const note = createPomodoroEntryNote(25, "running", "Draft the proposal");
  assert.deepEqual(parsePomodoroEntryNote(note), { durationMinutes: 25, status: "running", userNote: "Draft the proposal" });
  assert.equal(getPomodoroUserNote(note), "Draft the proposal");
  assert.deepEqual(parsePomodoroEntryNote(updatePomodoroEntryStatus(note, "completed")), { durationMinutes: 25, status: "completed", userNote: "Draft the proposal" });
});

test("Pomodoro duration and status metadata are validated", () => {
  assert.throws(() => createPomodoroEntryNote(0), /between 1 and 180/i);
  assert.throws(() => createPomodoroEntryNote(25, "paused"), /status is invalid/i);
  assert.equal(parsePomodoroEntryNote("normal work note"), null);
});

test("Pomodoro summary counts focus minutes for running and interrupted sessions but grows trees only for completed sessions", () => {
  const entries = [
    { id: "done", taskId: "t1", startedAt: 100 * minute, endedAt: 125 * minute, durationMinutes: 25, note: createPomodoroEntryNote(25, "completed") },
    { id: "abandoned", taskId: "t1", startedAt: 130 * minute, endedAt: 138 * minute, durationMinutes: 8, note: createPomodoroEntryNote(25, "abandoned") },
    { id: "running", taskId: "t1", startedAt: 140 * minute, endedAt: null, durationMinutes: null, note: createPomodoroEntryNote(25, "running") }
  ];
  const summary = summarizePomodoroEntries(entries, 100 * minute, 160 * minute, 145 * minute);
  assert.equal(summary.sessionsInRange, 3);
  assert.equal(summary.completedSessionsInRange, 1);
  assert.equal(summary.treesGrown, 1);
  assert.equal(summary.focusMinutes, 38);
  assert.equal(summary.lifetimeFocusMinutes, 38);
});


test("fullscreen Pomodoro countdown exposes days, hours, minutes and seconds", () => {
  assert.deepEqual(splitPomodoroCountdown(0), { days: 0, hours: 0, minutes: 0, seconds: 0 });
  assert.deepEqual(splitPomodoroCountdown(25 * 60 + 9), { days: 0, hours: 0, minutes: 25, seconds: 9 });
  assert.deepEqual(splitPomodoroCountdown(90061), { days: 1, hours: 1, minutes: 1, seconds: 1 });
  assert.deepEqual(splitPomodoroCountdown(-12), { days: 0, hours: 0, minutes: 0, seconds: 0 });
  assert.deepEqual(splitPomodoroCountdown(Number.NaN), { days: 0, hours: 0, minutes: 0, seconds: 0 });
});
