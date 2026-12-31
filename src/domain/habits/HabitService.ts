import type { Habit, HabitEntry, HabitException, HabitScheduleRevision, HabitTrackingRevision, HabitTrackingConfig } from "../../core/models/entities";
import { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { ActivityHistoryService } from "../activity/ActivityHistoryService";
import { normalizeHabitException, normalizeHabitExceptions, normalizeHabitScheduleRevision, normalizeHabitScheduleRevisions, projectHabitSchedule } from "./habit-scheduling.mjs";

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
  async create(input: CreateHabitInput): Promise<Habit> {
    const now = Date.now();
    const habitId = createId();
    const tracking: HabitTrackingRevision = { id: createId(), habitId, effectiveFrom: input.schedule.effectiveFrom, config: normalizeTrackingConfig(input.tracking), createdAt: now };
    const schedule = normalizeHabitScheduleRevision({ ...input.schedule, id: input.schedule.id ?? createId(), habitId, createdAt: now });
    if (tracking.effectiveFrom !== schedule.effectiveFrom) throw new Error("Tracking and schedule revisions must start on the same local date.");
    const habit: Habit = {
      id: habitId, name: requiredText(input.name, "Habit name", 120), description: text(input.description, 1000),
      icon: text(input.icon, 32) || "◈", color: normalizeColor(input.color), category: text(input.category, 60),
      status: "active", currentTrackingRevisionId: tracking.id, currentScheduleRevisionId: schedule.id,
      linkedGlobalGoalIds: uniqueIds(input.linkedGlobalGoalIds), linkedProjectIds: uniqueIds(input.linkedProjectIds),
      order: Number.isFinite(input.order) ? Number(input.order) : now, createdAt: now, updatedAt: now, archivedAt: null
    };
    await this.validateLinks(habit);
    await this.persistence.saveHabit(habit);
    await this.persistence.saveHabitTrackingRevision(tracking);
    await this.persistence.saveHabitScheduleRevision(schedule);
    await this.activity.record("habit", habit.id, "habit.created", { name: habit.name });
    this.events.emit({ type: "habits.changed", habitId });
    return habit;
  }
  async update(id: string, patch: Partial<Pick<Habit, "name" | "description" | "icon" | "color" | "category" | "order" | "linkedGlobalGoalIds" | "linkedProjectIds">>): Promise<Habit> {
    const current = await this.requireHabit(id);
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
    if (status === "archived") {
      const next = { ...habit, status, archivedAt: Date.now(), updatedAt: Date.now() };
      await this.persistence.saveHabit(next);
      await this.activity.record("habit", id, "habit.archived", {});
      this.events.emit({ type: "habits.changed", habitId: id });
      return next;
    }
    const revisions = await this.persistence.listHabitScheduleRevisions(id);
    const current = revisions[revisions.length - 1];
    if (!current) throw new Error("Habit schedule history is missing.");
    const nextRevision = normalizeHabitScheduleRevision({ ...current, id: createId(), effectiveFrom, state: status, createdAt: Date.now() });
    normalizeHabitScheduleRevisions([...revisions, nextRevision]);
    await this.persistence.saveHabitScheduleRevision(nextRevision);
    const next = { ...habit, status, archivedAt: null, currentScheduleRevisionId: nextRevision.id, updatedAt: Date.now() };
    await this.persistence.saveHabit(next);
    await this.activity.record("habit", id, status === "paused" ? "habit.paused" : "habit.resumed", { effectiveFrom });
    this.events.emit({ type: "habits.changed", habitId: id });
    return next;
  }
  async changeTracking(id: string, config: HabitTrackingConfig, effectiveFrom: string): Promise<HabitTrackingRevision> {
    const habit = await this.requireHabit(id);
    const rows = await this.persistence.listHabitTrackingRevisions(id);
    if (rows.some((row) => row.effectiveFrom >= effectiveFrom)) throw new Error("Tracking changes must be added after the latest revision.");
    const revision: HabitTrackingRevision = { id: createId(), habitId: id, effectiveFrom: validDate(effectiveFrom), config: normalizeTrackingConfig(config), createdAt: Date.now() };
    await this.persistence.saveHabitTrackingRevision(revision);
    await this.persistence.saveHabit({ ...habit, currentTrackingRevisionId: revision.id, updatedAt: Date.now() });
    this.events.emit({ type: "habits.changed", habitId: id });
    return revision;
  }
  async changeSchedule(id: string, schedule: Omit<HabitScheduleRevision, "id" | "habitId" | "createdAt">): Promise<HabitScheduleRevision> {
    const habit = await this.requireHabit(id);
    const rows = await this.persistence.listHabitScheduleRevisions(id);
    const revision = normalizeHabitScheduleRevision({ ...schedule, id: createId(), habitId: id, createdAt: Date.now() });
    normalizeHabitScheduleRevisions([...rows, revision]);
    await this.persistence.saveHabitScheduleRevision(revision);
    await this.persistence.saveHabit({ ...habit, currentScheduleRevisionId: revision.id, updatedAt: Date.now() });
    this.events.emit({ type: "habits.changed", habitId: id });
    return revision;
  }
  async log(input: HabitEntryInput): Promise<HabitEntry> {
    const habit = await this.requireHabit(input.habitId);
    if (habit.status !== "active") throw new Error("Only active habits can receive new entries.");
    const date = validDate(input.localDate);
    const tracking = (await this.persistence.listHabitTrackingRevisions(habit.id)).find((row) => row.id === input.trackingRevisionId);
    if (!tracking) throw new Error("The selected tracking revision does not belong to this habit.");
    const value = input.value;
    if (tracking.config.mode === "binary" && value !== null) throw new Error("Binary habit entries cannot contain a numeric value.");
    if (tracking.config.mode === "measurable" && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) throw new Error("Measured entries require a finite non-negative value.");
    const entry: HabitEntry = {
      ...input, id: input.id ?? createId(), localDate: date,
      value: value === null ? null : Number(value),
      unitSnapshot: tracking.config.mode === "measurable" ? tracking.config.unit : null,
      note: text(input.note, 500), source: input.source ?? "manual", sourceId: input.sourceId ?? null,
      createdAt: input.id ? (await this.persistence.getHabitEntry(input.id))?.createdAt ?? Date.now() : Date.now(),
      updatedAt: Date.now()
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
function normalizeTrackingConfig(config: HabitTrackingConfig): HabitTrackingConfig {
  if (!config || config.mode === "binary") return { mode: "binary" };
  if (config.mode !== "measurable") throw new TypeError("Unsupported habit tracking mode.");
  if (!["duration", "quantity", "numeric"].includes(config.metric)) throw new TypeError("Unsupported measurable metric.");
  if (!["sum", "latest", "max"].includes(config.aggregation)) throw new TypeError("Unsupported aggregation.");
  if (!["at-least", "at-most", "exact"].includes(config.targetOperator)) throw new TypeError("Unsupported target operator.");
  if (typeof config.unit !== "string" || !config.unit.trim() || config.unit.length > 24) throw new TypeError("A measurable habit requires a short unit.");
  if (config.targetValue !== null && (!Number.isFinite(config.targetValue) || config.targetValue < 0)) throw new RangeError("Target must be a non-negative finite number.");
  return { ...config, unit: config.unit.trim() };
}
function requiredText(value: string, label: string, max: number): string {
  const result = text(value, max);
  if (!result) throw new Error(label + " is required.");
  return result;
}
function text(value: unknown, max: number): string { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function normalizeColor(value?: string): string { return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#827aff"; }
function uniqueIds(values?: string[]): string[] { return [...new Set((values ?? []).filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim()))]; }
function validDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new RangeError("A valid YYYY-MM-DD date is required.");
  return value;
}
function localToday(): string {
  const date = new Date(); const pad = (n: number) => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}
function createId(): string { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); }
