import test from "node:test";
import assert from "node:assert/strict";
import { TimeTrackingService } from "../src/domain/tasks/TimeTrackingService.mjs";
import {
  calculateDurationMinutes,
  findTimeEntryOverlap,
  formatDuration,
  formatMinutes,
  getLocalDayBounds,
  getMinutesInRange,
  getWeekStart,
  summarizeEntries,
  validateTimeRange
} from "../src/domain/tasks/time-tracking.mjs";

class MemoryEvents {
  listeners = new Set();
  emit(event) { for (const listener of this.listeners) listener(event); }
  subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
}

class MemoryPersistence {
  tasks = new Map([[
    "task-1",
    { id: "task-1", title: "Write report", actualMinutes: 0, archivedAt: null }
  ], [
    "task-2",
    { id: "task-2", title: "Review design", actualMinutes: 0, archivedAt: null }
  ]]);
  entries = new Map();
  async getTask(id) { return this.tasks.get(id); }
  async listTimeEntries() { return [...this.entries.values()].sort((a, b) => b.startedAt - a.startedAt); }
  async startTimeEntry(entry) {
    if ([...this.entries.values()].some((item) => item.endedAt === null)) throw new Error("A timer is already running.");
    this.entries.set(entry.id, { ...entry });
  }
  async stopTimeEntry(id, endedAt) {
    const current = this.entries.get(id);
    if (!current || current.endedAt !== null) throw new Error("Timer unavailable.");
    const updated = { ...current, endedAt, durationMinutes: Math.max(0.01, Math.round(((endedAt - current.startedAt) / 60000) * 100) / 100) };
    this.entries.set(id, updated);
    await this.recalculate(current.taskId);
    return updated;
  }
  async saveTimeEntry(entry) {
    const previous = this.entries.get(entry.id);
    this.entries.set(entry.id, { ...entry });
    if (previous && previous.taskId !== entry.taskId) await this.recalculate(previous.taskId);
    await this.recalculate(entry.taskId);
  }
  async deleteTimeEntry(id) {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    await this.recalculate(entry.taskId);
  }
  async recalculate(taskId) {
    const total = [...this.entries.values()].filter((entry) => entry.taskId === taskId && entry.endedAt !== null)
      .reduce((sum, entry) => sum + entry.durationMinutes, 0);
    const task = this.tasks.get(taskId);
    if (task) this.tasks.set(taskId, { ...task, actualMinutes: Math.round(total * 100) / 100 });
  }
}

function setup(start = new Date(2026, 0, 5, 9, 0).getTime()) {
  const persistence = new MemoryPersistence();
  const events = new MemoryEvents();
  let clock = start;
  let nextId = 0;
  const service = new TimeTrackingService(persistence, events, () => clock, () => `entry-${++nextId}`);
  return { persistence, events, service, setNow: (value) => { clock = value; } };
}

test("starts a persisted timer and restores it through a new service instance", async () => {
  const context = setup();
  const entry = await context.service.startTimer("task-1", "Drafting");
  assert.equal(entry.endedAt, null);
  assert.equal((await context.service.getActiveEntry())?.id, entry.id);
  const reopenedService = new TimeTrackingService(context.persistence, context.events, () => Date.now());
  assert.equal((await reopenedService.getActiveEntry())?.taskId, "task-1");
});

test("allows only one concurrent timer start", async () => {
  const { service } = setup();
  const results = await Promise.allSettled([service.startTimer("task-1"), service.startTimer("task-2")]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
});

test("stops timer, records duration and emits a change event", async () => {
  const context = setup();
  const entry = await context.service.startTimer("task-1");
  let eventCount = 0;
  context.service.subscribe(() => { eventCount += 1; });
  context.setNow(entry.startedAt + 90 * 60000);
  const stopped = await context.service.stopTimer(entry.id);
  assert.equal(stopped.durationMinutes, 90);
  assert.equal(context.persistence.tasks.get("task-1").actualMinutes, 90);
  assert.equal(eventCount, 1);
});

test("rejects a second timer while one is running", async () => {
  const { service } = setup();
  await service.startTimer("task-1");
  await assert.rejects(() => service.startTimer("task-2"), /already running/i);
});

test("manual entries validate task, range and overlap", async () => {
  const { service } = setup(new Date(2026, 0, 5, 12, 0).getTime());
  const start = new Date(2026, 0, 5, 10, 0).getTime();
  const end = new Date(2026, 0, 5, 11, 30).getTime();
  const first = await service.addManualEntry({ taskId: "task-1", startedAt: start, endedAt: end, note: "Research" });
  assert.equal(first.durationMinutes, 90);
  await assert.rejects(() => service.addManualEntry({ taskId: "task-2", startedAt: start + 30 * 60000, endedAt: end + 30 * 60000 }), /overlaps/i);
  await assert.rejects(() => service.addManualEntry({ taskId: "task-1", startedAt: end, endedAt: start }), /later than start/i);
  await assert.rejects(() => service.addManualEntry({ taskId: "missing", startedAt: start, endedAt: end }), /active task/i);
});

test("manual entry edits recalculate the original and destination task totals", async () => {
  const context = setup(new Date(2026, 0, 5, 12, 0).getTime());
  const start = new Date(2026, 0, 5, 10, 0).getTime();
  const end = new Date(2026, 0, 5, 11, 0).getTime();
  const entry = await context.service.addManualEntry({ taskId: "task-1", startedAt: start, endedAt: end });
  const updated = await context.service.updateManualEntry(entry.id, {
    taskId: "task-2", startedAt: start, endedAt: end + 30 * 60000, note: "Transferred"
  });
  assert.equal(updated.durationMinutes, 90);
  assert.equal(context.persistence.tasks.get("task-1").actualMinutes, 0);
  assert.equal(context.persistence.tasks.get("task-2").actualMinutes, 90);
});

test("cannot edit or delete a running timer", async () => {
  const { service } = setup();
  const entry = await service.startTimer("task-1");
  await assert.rejects(() => service.updateManualEntry(entry.id, { note: "Change" }), /stop the running timer/i);
  await assert.rejects(() => service.deleteEntry(entry.id), /stop the running timer/i);
});

test("deleting a completed entry recalculates task actual time", async () => {
  const context = setup(new Date(2026, 0, 5, 12, 0).getTime());
  const start = new Date(2026, 0, 5, 10, 0).getTime();
  const end = new Date(2026, 0, 5, 11, 0).getTime();
  const entry = await context.service.addManualEntry({ taskId: "task-1", startedAt: start, endedAt: end });
  assert.equal(context.persistence.tasks.get("task-1").actualMinutes, 60);
  await context.service.deleteEntry(entry.id);
  assert.equal(context.persistence.tasks.get("task-1").actualMinutes, 0);
});

test("time overlap helper correctly handles boundaries and open sessions", () => {
  const entries = [{ id: "a", startedAt: 1000, endedAt: 2000 }, { id: "b", startedAt: 3000, endedAt: null }];
  assert.equal(findTimeEntryOverlap(entries, 2000, 2500, null, 4000), null);
  assert.equal(findTimeEntryOverlap(entries, 1500, 2500, null, 4000)?.id, "a");
  assert.equal(findTimeEntryOverlap(entries, 3500, 4500, null, 4000)?.id, "b");
});

test("range aggregation splits a session at the requested boundaries", () => {
  const entry = { id: "x", taskId: "task-1", startedAt: 0, endedAt: 120 * 60000, durationMinutes: 120, note: "" };
  assert.equal(getMinutesInRange(entry, 30 * 60000, 90 * 60000), 60);
  assert.equal(summarizeEntries([entry], 0, 60 * 60000), 60);
});

test("local day bounds follow local calendar boundaries instead of fixed 24-hour arithmetic", () => {
  const date = new Date(2026, 0, 5, 12, 0);
  const bounds = getLocalDayBounds(date);
  assert.equal(new Date(bounds.start).getHours(), 0);
  assert.equal(new Date(bounds.end).getHours(), 0);
  assert.equal(new Date(bounds.end).getDate(), 6);
});

test("week start is Monday and duration formatters are stable", () => {
  const sunday = new Date(2026, 0, 11, 13, 0);
  const monday = getWeekStart(sunday);
  assert.equal(monday.getDay(), 1);
  assert.equal(monday.getDate(), 5);
  assert.equal(formatDuration(65.5), "1h 05m");
  assert.equal(formatMinutes(125), "2h 5m");
});

test("duration validation rejects invalid and zero-length ranges", () => {
  assert.equal(calculateDurationMinutes(0, 90000), 1.5);
  assert.throws(() => validateTimeRange(100, 100), /later than start/i);
  assert.throws(() => validateTimeRange(Number.NaN, 100), /valid dates/i);
});

test("manual sessions can cross midnight and are split accurately between local days", async () => {
  const context = setup(new Date(2026, 0, 6, 2, 0).getTime());
  const startedAt = new Date(2026, 0, 5, 23, 30).getTime();
  const endedAt = new Date(2026, 0, 6, 1, 0).getTime();
  const entry = await context.service.addManualEntry({ taskId: "task-1", startedAt, endedAt, note: "Night shift" });
  assert.equal(entry.durationMinutes, 90);
  const firstDay = getLocalDayBounds(new Date(2026, 0, 5, 12));
  const secondDay = getLocalDayBounds(new Date(2026, 0, 6, 12));
  assert.equal(getMinutesInRange(entry, firstDay.start, firstDay.end), 30);
  assert.equal(getMinutesInRange(entry, secondDay.start, secondDay.end), 60);
});

test("manual time entries cannot end in the future", async () => {
  const { service } = setup(new Date(2026, 0, 5, 9, 0).getTime());
  await assert.rejects(() => service.addManualEntry({
    taskId: "task-1",
    startedAt: new Date(2026, 0, 5, 9, 0).getTime(),
    endedAt: new Date(2026, 0, 5, 10, 0).getTime()
  }), /cannot end in the future/i);
});

test("very short timer sessions receive a positive minimum duration", async () => {
  const context = setup();
  const entry = await context.service.startTimer("task-1");
  context.setNow(entry.startedAt + 100);
  const stopped = await context.service.stopTimer(entry.id);
  assert.equal(stopped.durationMinutes, 0.01);
});

test("completed Pomodoro stores exactly its planned focus duration and grows one tree", async () => {
  const context = setup();
  const entry = await context.service.startPomodoroTimer("task-1", 25, "Write the brief");
  assert.equal(entry.endedAt, null);
  context.setNow(entry.startedAt + 25 * 60000 + 30000);
  const completed = await context.service.completePomodoroTimer(entry.id);
  assert.equal(completed.durationMinutes, 25);
  assert.equal(completed.endedAt, entry.startedAt + 25 * 60000);
  const metadata = (await import("../src/domain/time-tracking/pomodoro.mjs")).parsePomodoroEntryNote(completed.note);
  assert.equal(metadata.status, "completed");
  assert.equal(metadata.userNote, "Write the brief");
  assert.equal(context.persistence.tasks.get("task-1").actualMinutes, 25);
});

test("interrupted Pomodoro records real tracked time but does not grow a tree", async () => {
  const context = setup();
  const entry = await context.service.startPomodoroTimer("task-1", 25);
  context.setNow(entry.startedAt + 7 * 60000);
  const interrupted = await context.service.abandonPomodoroTimer(entry.id);
  assert.equal(interrupted.durationMinutes, 7);
  const metadata = (await import("../src/domain/time-tracking/pomodoro.mjs")).parsePomodoroEntryNote(interrupted.note);
  assert.equal(metadata.status, "abandoned");
  assert.equal(context.persistence.tasks.get("task-1").actualMinutes, 7);
});

test("Pomodoro cannot be completed before its target duration", async () => {
  const context = setup();
  const entry = await context.service.startPomodoroTimer("task-1", 25);
  context.setNow(entry.startedAt + 24 * 60000);
  await assert.rejects(() => context.service.completePomodoroTimer(entry.id), /has not finished yet/i);
});
