import { calculateDurationMinutes, findTimeEntryOverlap, validateTimeRange } from "./time-tracking.mjs";
import { createPomodoroEntryNote, parsePomodoroEntryNote, updatePomodoroEntryStatus } from "../time-tracking/pomodoro.mjs";

/** Coordinates persisted timer sessions and manually logged time. */
export class TimeTrackingService {
  constructor(persistence, events, clock = () => Date.now(), idFactory = createId, activity = null) {
    this.persistence = persistence;
    this.events = events;
    this.clock = clock;
    this.idFactory = idFactory;
    this.activity = activity;
    this.startInFlight = false;
  }

  async recordActivity(id, action, metadata = {}) {
    try { await this.activity?.record("time-entry", id, action, metadata); }
    catch (error) { console.warn("Achernus: activity history could not be written", error); }
  }

  listEntries() {
    return this.persistence.listTimeEntries();
  }

  async getActiveEntry() {
    return (await this.persistence.listTimeEntries()).find((entry) => entry.endedAt === null) ?? null;
  }

  async startTimer(taskId, note = "") {
    if (this.startInFlight) throw new Error("A timer start is already being processed.");
    this.startInFlight = true;
    try {
      const task = await this.persistence.getTask(taskId);
      if (!task || task.archivedAt != null) throw new Error("Choose an active task before starting the timer.");
      const entries = await this.persistence.listTimeEntries();
      const active = entries.find((entry) => entry.endedAt === null);
      if (active) throw new Error("A timer is already running. Stop it before starting another.");
      const now = this.clock();
      const overlap = findTimeEntryOverlap(entries, now, now + 1, null, now);
      if (overlap) throw new Error("This time overlaps an existing time entry. Review the timesheet first.");
      const entry = {
        id: this.idFactory(), taskId, startedAt: now, endedAt: null,
        durationMinutes: null, note: String(note ?? "").trim()
      };
      await this.persistence.startTimeEntry(entry);
      const pomodoro = parsePomodoroEntryNote(entry.note);
      await this.recordActivity(entry.id, "time-entry.started", {
        taskId,
        note: pomodoro ? `Pomodoro · ${pomodoro.durationMinutes} min${pomodoro.userNote ? ` · ${pomodoro.userNote}` : ""}` : entry.note,
        timerMode: pomodoro ? "pomodoro" : "stopwatch",
        pomodoroMinutes: pomodoro?.durationMinutes ?? null,
        startedAt: entry.startedAt
      });
      this.events?.emit({ type: "time-entries.changed", entryId: entry.id });
      return entry;
    } finally {
      this.startInFlight = false;
    }
  }

  async stopTimer(entryId = null) {
    const active = await this.getActiveEntry();
    if (!active) throw new Error("There is no running timer.");
    if (entryId && active.id !== entryId) throw new Error("The running timer has changed. Refresh and try again.");
    const endedAt = this.clock();
    if (endedAt <= active.startedAt) throw new Error("The timer has not run long enough to stop.");
    const updated = await this.persistence.stopTimeEntry(active.id, endedAt);
    await this.recordActivity(active.id, "time-entry.stopped", { taskId: active.taskId, startedAt: active.startedAt, endedAt, durationMinutes: updated.durationMinutes });
    this.events?.emit({ type: "time-entries.changed", entryId: active.id });
    return updated;
  }

  async startPomodoroTimer(taskId, durationMinutes = 25, note = "") {
    const pomodoroNote = createPomodoroEntryNote(durationMinutes, "running", note);
    return this.startTimer(taskId, pomodoroNote);
  }

  async completePomodoroTimer(entryId) {
    const entries = await this.persistence.listTimeEntries();
    const entry = entries.find((item) => item.id === entryId);
    if (!entry) throw new Error("The Pomodoro session no longer exists.");
    const metadata = parsePomodoroEntryNote(entry.note);
    if (!metadata) throw new Error("This timer is not a Pomodoro session.");
    if (metadata.status === "completed") return entry;
    if (metadata.status !== "running") throw new Error("This Pomodoro session was already interrupted.");
    const plannedEnd = entry.startedAt + metadata.durationMinutes * 60000;
    if (this.clock() < plannedEnd) throw new Error("The Pomodoro focus period has not finished yet.");

    let stopped = entry;
    if (entry.endedAt === null) {
      stopped = await this.persistence.stopTimeEntry(entry.id, plannedEnd);
    } else if (entry.endedAt < plannedEnd) {
      throw new Error("This Pomodoro session was stopped before completion.");
    }
    const completed = { ...stopped, note: updatePomodoroEntryStatus(stopped.note, "completed") };
    await this.persistence.saveTimeEntry(completed);
    await this.recordActivity(entry.id, "time-entry.pomodoro.completed", {
      taskId: entry.taskId, startedAt: entry.startedAt, endedAt: plannedEnd,
      durationMinutes: metadata.durationMinutes, treeGrown: true
    });
    this.events?.emit({ type: "time-entries.changed", entryId: entry.id });
    return completed;
  }

  async abandonPomodoroTimer(entryId) {
    const active = await this.getActiveEntry();
    if (!active || active.id !== entryId) throw new Error("The running Pomodoro session has changed. Refresh and try again.");
    const metadata = parsePomodoroEntryNote(active.note);
    if (!metadata || metadata.status !== "running") throw new Error("This is not an active Pomodoro session.");
    const endedAt = this.clock();
    if (endedAt <= active.startedAt) throw new Error("The Pomodoro session has not run long enough to stop.");
    const stopped = await this.persistence.stopTimeEntry(active.id, endedAt);
    const abandoned = { ...stopped, note: updatePomodoroEntryStatus(stopped.note, "abandoned") };
    await this.persistence.saveTimeEntry(abandoned);
    await this.recordActivity(active.id, "time-entry.pomodoro.interrupted", {
      taskId: active.taskId, startedAt: active.startedAt, endedAt,
      durationMinutes: stopped.durationMinutes, treeGrown: false
    });
    this.events?.emit({ type: "time-entries.changed", entryId: active.id });
    return abandoned;
  }

  async addManualEntry(input) {
    const task = await this.persistence.getTask(input.taskId);
    if (!task || task.archivedAt != null) throw new Error("Choose an active task for this time entry.");
    validateTimeRange(input.startedAt, input.endedAt);
    if (input.endedAt > this.clock()) throw new Error("Manual time entries cannot end in the future.");
    const entries = await this.persistence.listTimeEntries();
    const overlap = findTimeEntryOverlap(entries, input.startedAt, input.endedAt, null, this.clock());
    if (overlap) throw new Error(`This entry overlaps another session (${overlap.note || "tracked time"}).`);
    const entry = {
      id: this.idFactory(), taskId: input.taskId, startedAt: input.startedAt, endedAt: input.endedAt,
      durationMinutes: calculateDurationMinutes(input.startedAt, input.endedAt), note: String(input.note ?? "").trim()
    };
    await this.persistence.saveTimeEntry(entry);
    await this.recordActivity(entry.id, "time-entry.created", { taskId: entry.taskId, startedAt: entry.startedAt, endedAt: entry.endedAt, durationMinutes: entry.durationMinutes });
    this.events?.emit({ type: "time-entries.changed", entryId: entry.id });
    return entry;
  }

  async updateManualEntry(id, input) {
    const entries = await this.persistence.listTimeEntries();
    const current = entries.find((entry) => entry.id === id);
    if (!current) throw new Error("This time entry no longer exists.");
    if (current.endedAt === null) throw new Error("Stop the running timer before editing its entry.");
    const task = await this.persistence.getTask(input.taskId ?? current.taskId);
    if (!task || task.archivedAt != null) throw new Error("Choose an active task for this time entry.");
    const startedAt = input.startedAt ?? current.startedAt;
    const endedAt = input.endedAt ?? current.endedAt;
    validateTimeRange(startedAt, endedAt);
    if (endedAt > this.clock()) throw new Error("Manual time entries cannot end in the future.");
    const overlap = findTimeEntryOverlap(entries, startedAt, endedAt, id, this.clock());
    if (overlap) throw new Error("This entry overlaps another tracked session.");
    const updated = {
      ...current,
      taskId: input.taskId ?? current.taskId,
      startedAt,
      endedAt,
      durationMinutes: calculateDurationMinutes(startedAt, endedAt),
      note: input.note === undefined ? current.note : String(input.note).trim()
    };
    await this.persistence.saveTimeEntry(updated);
    await this.recordActivity(id, "time-entry.updated", { taskId: updated.taskId, startedAt: updated.startedAt, endedAt: updated.endedAt, durationMinutes: updated.durationMinutes });
    this.events?.emit({ type: "time-entries.changed", entryId: id });
    return updated;
  }

  async deleteEntry(id) {
    const entries = await this.persistence.listTimeEntries();
    const entry = entries.find((item) => item.id === id);
    if (!entry) return;
    if (entry.endedAt === null) throw new Error("Stop the running timer before deleting its entry.");
    await this.persistence.deleteTimeEntry(id);
    await this.recordActivity(id, "time-entry.deleted", { taskId: entry.taskId, startedAt: entry.startedAt, endedAt: entry.endedAt });
    this.events?.emit({ type: "time-entries.changed", entryId: id });
  }

  subscribe(listener) {
    return this.events?.subscribe((event) => {
      if (event.type === "time-entries.changed" || event.type === "workspace.restored") listener(event);
    }) ?? (() => undefined);
  }
}

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
