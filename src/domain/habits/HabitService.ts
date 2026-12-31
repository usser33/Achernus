import type { Habit, HabitEntry, HabitException, HabitScheduleRevision, HabitTrackingRevision, HabitTrackingConfig } from "../../core/models/entities";
import { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { ActivityHistoryService } from "../activity/ActivityHistoryService";
import { addHabitDateDays, getHabitWeekStart, isValidHabitDateKey, normalizeHabitException, normalizeHabitExceptions, normalizeHabitScheduleRevision, normalizeHabitScheduleRevisions, projectHabitSchedule } from "./habit-scheduling.mjs";
import { normalizeHabitTrackingConfig, normalizeHabitTrackingRevisions, resolveHabitTrackingRevision, validateHabitEntryAgainstTracking } from "./habit-validation.mjs";

export type CreateHabitInput = {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  category?: string;
  tracking: HabitTrackingConfig;
  schedule: Omit<HabitScheduleRevision, "id" | "habitId" | "createdAt"> & { id?: string };
  linkedGlobalGoalIds?: string[];
  linkedProjectIds?: string[];
  order?: number;
};
export type HabitEntryInput = Omit<HabitEntry, "id" | "createdAt" | "updatedAt"> & { id?: string };

export class HabitService {
  private readonly activity: ActivityHistoryService;
  constructor(private readonly persistence: PersistenceAdapter, private readonly events: EventBus, activity?: ActivityHistoryService) {
    this.activity = activity ?? new ActivityHistoryService(persistence);
  }
  subscribe(listener: () => void): () => void {
    return this.events.subscribe((event) => {
      if (event.type.startsWith("habits.") || event.type === "workspace.restored" || event.type === "projects.deleted" || event.type === "global-goals.deleted") listener();
    });
  }
  async list(options: { includeArchived?: boolean } = {}): Promise<Habit[]> {
    const rows = await this.persistence.listHabits();
    return options.includeArchived ? rows : rows.filter((habit) => habit.status !== "archived");
  }
  async get(id: string): Promise<Habit | undefined> { return this.persistence.getHabit(id); }
  async getDefinition(id: string): Promise<{ habit: Habit; tracking: HabitTrackingRevision; schedule: HabitScheduleRevision }> {
    const habit = await this.requireHabit(id);
    const [trackingRows, scheduleRows] = await Promise.all([
      this.persistence.listHabitTrackingRevisions(id),
      this.persistence.listHabitScheduleRevisions(id)
    ]);
    const tracking = trackingRows.find((row) => row.id === habit.currentTrackingRevisionId);
    const schedule = scheduleRows.find((row) => row.id === habit.currentScheduleRevisionId);
    if (!tracking || !schedule) throw new Error("Habit configuration history is incomplete.");
    return { habit, tracking, schedule };
  }
  async getTrackingRevisionForDate(id: string, localDate: string): Promise<HabitTrackingRevision> {
    const date = validDate(localDate);
    const rows = await this.persistence.listHabitTrackingRevisions(id);
    return resolveHabitTrackingRevision(rows, id, date);
  }
  async listEntries(id: string, startDate?: string, endDate?: string): Promise<HabitEntry[]> {
    await this.requireHabit(id);
    if (startDate) validDate(startDate);
    if (endDate) validDate(endDate);
    if (startDate && endDate && endDate < startDate) throw new RangeError("endDate must not be before startDate.");
    return this.persistence.listHabitEntries(id, startDate, endDate);
  }
  async listExceptions(id: string): Promise<HabitException[]> {
    await this.requireHabit(id);
    return this.persistence.listHabitExceptions(id);
  }
  async listTrackingRevisions(id: string): Promise<HabitTrackingRevision[]> {
    await this.requireHabit(id);
    return normalizeHabitTrackingRevisions(await this.persistence.listHabitTrackingRevisions(id), id);
  }
  async create(input: CreateHabitInput): Promise<Habit> {
    if (!input || !input.schedule) throw new TypeError("A habit definition and schedule are required.");
    const now = Date.now();
    const habitId = createId();
    const effectiveFrom = validDate(input.schedule.effectiveFrom);
    const tracking: HabitTrackingRevision = { id: createId(), habitId, effectiveFrom, config: normalizeHabitTrackingConfig(input.tracking), createdAt: now };
    const schedule = normalizeHabitScheduleRevision({ ...input.schedule, effectiveFrom, id: input.schedule.id ?? createId(), habitId, createdAt: now });
    if (tracking.effectiveFrom !== schedule.effectiveFrom) throw new Error("Tracking and schedule revisions must start on the same local date.");
    const habit: Habit = {
      id: habitId, name: requiredText(input.name, "Habit name", 120), description: text(input.description, 1000),
      icon: text(input.icon, 32) || "◈", color: normalizeColor(input.color), category: text(input.category, 60),
      status: "active", currentTrackingRevisionId: tracking.id, currentScheduleRevisionId: schedule.id,
      linkedGlobalGoalIds: uniqueIds(input.linkedGlobalGoalIds), linkedProjectIds: uniqueIds(input.linkedProjectIds),
      order: Number.isFinite(input.order) ? Number(input.order) : now, createdAt: now, updatedAt: now, archivedAt: null
    };
    await this.validateLinks(habit);
    await this.persistence.createHabitBundle(habit, tracking, schedule);
    await this.activity.record("habit", habit.id, "habit.created", { name: habit.name });
    this.events.emit({ type: "habits.changed", habitId });
    return habit;
  }
  async update(id: string, patch: Partial<Pick<Habit, "name" | "description" | "icon" | "color" | "category" | "order" | "linkedGlobalGoalIds" | "linkedProjectIds">>): Promise<Habit> {
    const current = await this.requireHabit(id);
    if (patch.order !== undefined && !Number.isFinite(patch.order)) throw new RangeError("Habit order must be a finite number.");
    const next: Habit = {
      ...current, ...patch, name: patch.name === undefined ? current.name : requiredText(patch.name, "Habit name", 120),
      description: patch.description === undefined ? current.description : text(patch.description, 1000),
      icon: patch.icon === undefined ? current.icon : text(patch.icon, 32) || current.icon,
      color: patch.color === undefined ? current.color : normalizeColor(patch.color),
      category: patch.category === undefined ? current.category : text(patch.category, 60),
      linkedGlobalGoalIds: patch.linkedGlobalGoalIds === undefined ? current.linkedGlobalGoalIds : uniqueIds(patch.linkedGlobalGoalIds),
      linkedProjectIds: patch.linkedProjectIds === undefined ? current.linkedProjectIds : uniqueIds(patch.linkedProjectIds),
      updatedAt: Date.now()
    };
    await this.validateLinks(next);
    await this.persistence.saveHabit(next);
    await this.events.emit({ type: "habits.changed", habitId: id });
    return next;
  }
  async setStatus(id: string, status: "active" | "paused" | "archived", effectiveFrom: string): Promise<Habit> {
    const habit = await this.requireHabit(id);
    if (!["active", "paused", "archived"].includes(status)) throw new TypeError("Unsupported habit status.");
    const requestedDate = validDate(effectiveFrom);
    if (habit.status === status) return habit;

    const revisions = normalizeHabitScheduleRevisions(await this.persistence.listHabitScheduleRevisions(id));
    const current = revisions[revisions.length - 1];
    if (!current || current.id !== habit.currentScheduleRevisionId) {
      throw new Error("Habit schedule history is missing or its current revision pointer is out of date.");
    }
    const expectedCurrentState = habit.status === "active" ? "active" : "paused";
    if (current.state !== expectedCurrentState) throw new Error("Habit status and current schedule revision are inconsistent.");
    const nextState = status === "active" ? "active" : "paused";
    const timestamp = Date.now();
    let appliedEffectiveFrom = current.effectiveFrom;
    const next: Habit = {
      ...habit,
      status,
      archivedAt: status === "archived" ? timestamp : null,
      updatedAt: timestamp
    };

    // Archiving an already-paused habit does not need another schedule revision.
    if (current.state === nextState) {
      await this.persistence.saveHabit(next);
    } else {
      appliedEffectiveFrom = resolveStatusEffectiveDate(requestedDate, current);
      const nextRevision = normalizeHabitScheduleRevision({
        ...current, id: createId(), effectiveFrom: appliedEffectiveFrom,
        state: nextState, createdAt: timestamp
      });
      normalizeHabitScheduleRevisions([...revisions, nextRevision]);
      next.currentScheduleRevisionId = nextRevision.id;
      await this.persistence.saveHabitWithScheduleRevision(next, nextRevision);
    }

    const action = status === "archived" ? "habit.archived" : status === "paused" ? "habit.paused" : "habit.resumed";
    await this.activity.record("habit", id, action, { requestedEffectiveFrom: requestedDate, effectiveFrom: appliedEffectiveFrom });
    this.events.emit({ type: "habits.changed", habitId: id });
    return next;
  }
  async changeTracking(id: string, config: HabitTrackingConfig, effectiveFrom: string): Promise<HabitTrackingRevision> {
    const habit = await this.requireHabit(id);
    const date = validDate(effectiveFrom);
    const rows = normalizeHabitTrackingRevisions(await this.persistence.listHabitTrackingRevisions(id), id);
    if (rows[rows.length - 1].id !== habit.currentTrackingRevisionId) {
      throw new Error("Habit tracking history is missing or its current revision pointer is out of date.");
    }
    if (rows.some((row) => row.effectiveFrom >= date)) throw new Error("Tracking changes must be added after the latest revision.");
    const revision: HabitTrackingRevision = {
      id: createId(), habitId: id, effectiveFrom: date,
      config: normalizeHabitTrackingConfig(config), createdAt: Date.now()
    };
    normalizeHabitTrackingRevisions([...rows, revision], id);
    const next = { ...habit, currentTrackingRevisionId: revision.id, updatedAt: Date.now() };
    await this.persistence.saveHabitWithTrackingRevision(next, revision);
    this.events.emit({ type: "habits.changed", habitId: id });
    return revision;
  }
  async changeSchedule(id: string, schedule: Omit<HabitScheduleRevision, "id" | "habitId" | "createdAt">): Promise<HabitScheduleRevision> {
    const habit = await this.requireHabit(id);
    const rows = normalizeHabitScheduleRevisions(await this.persistence.listHabitScheduleRevisions(id));
    if (rows[rows.length - 1].id !== habit.currentScheduleRevisionId) {
      throw new Error("Habit schedule history is missing or its current revision pointer is out of date.");
    }
    const revision = normalizeHabitScheduleRevision({
      ...schedule,
      effectiveFrom: validDate(schedule.effectiveFrom),
      state: habit.status === "active" ? "active" : "paused",
      id: createId(), habitId: id, createdAt: Date.now()
    });
    normalizeHabitScheduleRevisions([...rows, revision]);
    const next = { ...habit, currentScheduleRevisionId: revision.id, updatedAt: Date.now() };
    await this.persistence.saveHabitWithScheduleRevision(next, revision);
    this.events.emit({ type: "habits.changed", habitId: id });
    return revision;
  }
  async log(input: HabitEntryInput): Promise<HabitEntry> {
    if (!input) throw new TypeError("A habit entry is required.");
    const habit = await this.requireHabit(input.habitId);
    if (habit.status !== "active") throw new Error("Only active habits can receive new entries.");
    const date = validDate(input.localDate);
    const existing = input.id ? await this.persistence.getHabitEntry(input.id) : undefined;
    if (existing && existing.habitId !== habit.id) throw new Error("A habit entry cannot be moved between habits.");
    const revisions = normalizeHabitTrackingRevisions(await this.persistence.listHabitTrackingRevisions(habit.id), habit.id);
    const candidate = {
      habitId: habit.id, localDate: date, trackingRevisionId: input.trackingRevisionId,
      recordedAt: input.recordedAt, value: input.value,
      source: input.source ?? "manual", sourceId: input.sourceId ?? null
    };
    const tracking = validateHabitEntryAgainstTracking(candidate, revisions);
    const timestamp = Date.now();
    const entry: HabitEntry = {
      ...input, id: input.id ?? createId(), habitId: habit.id, localDate: date,
      value: input.value,
      unitSnapshot: tracking.config.mode === "measurable" ? tracking.config.unit : null,
      note: text(input.note, 500), source: input.source ?? "manual", sourceId: input.sourceId ?? null,
      createdAt: existing?.createdAt ?? timestamp, updatedAt: timestamp
    };
    await this.persistence.saveHabitEntry(entry);
    await this.activity.record("habit", habit.id, "habit.entry-recorded", { localDate: date, value: entry.value });
    this.events.emit({ type: "habits.entries.changed", habitId: habit.id, entryId: entry.id });
    return entry;
  }
  async deleteEntry(id: string): Promise<void> {
    const entry = await this.persistence.getHabitEntry(id);
    if (!entry) return;
    await this.persistence.deleteHabitEntry(id);
    this.events.emit({ type: "habits.entries.changed", habitId: entry.habitId, entryId: id });
  }
  async addException(input: HabitException): Promise<HabitException> {
    await this.requireHabit(input.habitId);
    const exception = normalizeHabitException(input);
    const rows = await this.persistence.listHabitExceptions(input.habitId);
    normalizeHabitExceptions([...rows.filter((row) => row.id !== exception.id), exception], input.habitId);
    await this.persistence.saveHabitException(exception);
    this.events.emit({ type: "habits.changed", habitId: input.habitId });
    return exception;
  }
  async removeException(id: string, habitId: string): Promise<void> {
    await this.requireHabit(habitId);
    const exception = (await this.persistence.listHabitExceptions(habitId)).find((row) => row.id === id);
    if (!exception) return;
    await this.persistence.deleteHabitException(id);
    this.events.emit({ type: "habits.changed", habitId });
  }
  async getProjection(id: string, startDate: string, endDate: string) {
    const habit = await this.requireHabit(id);
    const [revisions, exceptions] = await Promise.all([this.persistence.listHabitScheduleRevisions(id), this.persistence.listHabitExceptions(id)]);
    return projectHabitSchedule({ habitId: habit.id, revisions, startDate, endDate, exceptions });
  }
  async archive(id: string): Promise<void> { await this.setStatus(id, "archived", localToday()); }
  async delete(id: string): Promise<void> {
    const habit = await this.persistence.getHabit(id);
    if (!habit) return;
    await this.persistence.deleteHabit(id);
    await this.activity.record("habit", id, "habit.deleted", { name: habit.name });
    this.events.emit({ type: "habits.deleted", habitId: id });
  }
  private async requireHabit(id: string): Promise<Habit> {
    const habit = await this.persistence.getHabit(id);
    if (!habit) throw new Error("This habit no longer exists.");
    return habit;
  }
  private async validateLinks(habit: Habit): Promise<void> {
    const goals = new Set((await this.persistence.listGlobalGoals()).map((row) => row.id));
    for (const id of habit.linkedGlobalGoalIds) if (!goals.has(id)) throw new Error("Linked global goal " + id + " no longer exists.");
    const projects = new Set((await this.persistence.listProjects()).map((row) => row.id));
    for (const id of habit.linkedProjectIds) if (!projects.has(id)) throw new Error("Linked project " + id + " no longer exists.");
  }
}
function requiredText(value: string, label: string, max: number): string {
  const result = text(value, max);
  if (!result) throw new Error(label + " is required.");
  return result;
}
function text(value: unknown, max: number): string { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function normalizeColor(value?: string): string { return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#827aff"; }
function uniqueIds(values?: string[]): string[] {
  if (values === undefined) return [];
  if (!Array.isArray(values) || values.some((value) => typeof value !== "string" || !value.trim())) {
    throw new TypeError("Linked entity ids must be a list of non-empty strings.");
  }
  return [...new Set(values.map((value) => value.trim()))];
}
function validDate(value: string): string {
  if (!isValidHabitDateKey(value)) throw new RangeError("A valid YYYY-MM-DD date is required.");
  return value;
}
function resolveStatusEffectiveDate(requestedDate: string, current: HabitScheduleRevision): string {
  let candidate = requestedDate > current.effectiveFrom ? requestedDate : addHabitDateDays(current.effectiveFrom, 1);
  if (current.rule.kind === "weekly-target") {
    const weekStart = getHabitWeekStart(candidate, current.weekStartsOn);
    candidate = weekStart < candidate ? addHabitDateDays(weekStart, 7) : weekStart;
    if (candidate <= current.effectiveFrom) candidate = addHabitDateDays(current.effectiveFrom, 7);
  }
  return candidate;
}
function localToday(): string {
  const date = new Date(); const pad = (n: number) => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}
function createId(): string { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); }
