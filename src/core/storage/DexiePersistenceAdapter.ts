import type { Table } from "dexie";
import type {
  ActivityRecord,
  Habit,
  HabitTrackingRevision,
  HabitScheduleRevision,
  HabitEntry,
  HabitException,
  ReviewCard,
  ReviewLog,
  ReviewDeck,
  ReviewMediaFile,
  CrmActivity,
  CrmCompany,
  CrmContact,
  CrmDeal,
  GlobalGoal,
  Board,
  Dashboard,
  DashboardWidget,
  PriorityDefinition,
  Project,
  ProjectGoal,
  ProjectMilestone,
  ProjectCrmActivity,
  ProjectNote,
  ProjectWorkspaceData,
  RecurrenceRule,
  SavedView,
  SyncChange,
  Tag,
  Task,
  TaskDependency,
  TaskFieldDefinition,
  TaskStatusDefinition,
  TaskTag,
  TimeEntry,
  WorkspaceSnapshot
} from "../models/entities";
import { DEFAULT_PRIORITIES, DEFAULT_STATUSES } from "../models/entities";
import type { PersistenceAdapter } from "./PersistenceAdapter";
import { WorkspaceDatabase } from "./WorkspaceDatabase";
import { normalizeTaskRecord } from "../../domain/tasks/task-record.mjs";
import { normalizeHabitExceptions, normalizeHabitScheduleRevisions } from "../../domain/habits/habit-scheduling.mjs";
import { normalizeHabitTrackingRevisions, validateHabitEntryAgainstTracking } from "../../domain/habits/habit-validation.mjs";
import { formatTaskIssueKey, getNextTaskIssueNumber, normalizeTaskIssueKeys, parseTaskIssueNumber, selectStableTaskIssueKey, TASK_ISSUE_PREFIX, TASK_ISSUE_SEQUENCE_ID } from "../../domain/tasks/task-issue-keys.mjs";

export class DexiePersistenceAdapter implements PersistenceAdapter {
  private readonly db: WorkspaceDatabase;

  constructor(databaseName: string) {
    this.db = new WorkspaceDatabase(databaseName);
  }

  async initialize(): Promise<void> {
    await this.db.open();
    if (await this.db.statuses.count() === 0) await this.db.statuses.bulkPut(DEFAULT_STATUSES);
    if (await this.db.priorities.count() === 0) await this.db.priorities.bulkPut(DEFAULT_PRIORITIES);
  }

  async listActivityRecords(limit = 1000): Promise<ActivityRecord[]> {
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(5000, Math.floor(limit))) : 1000;
    return this.db.activityLog.orderBy("timestamp").reverse().limit(safeLimit).toArray();
  }

  async listTaskStatusChangeRecords(limit = 5000): Promise<ActivityRecord[]> {
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(5000, Math.floor(limit))) : 5000;
    const rows = await this.db.activityLog.where("action").equals("task.status-changed").toArray();
    return rows.sort((a, b) => b.timestamp - a.timestamp).slice(0, safeLimit);
  }

  async saveActivityRecord(record: ActivityRecord): Promise<void> {
    await this.db.activityLog.put(record);
  }

  async listTasks(): Promise<Task[]> {
    return (await this.db.tasks.orderBy("updatedAt").reverse().toArray()).map(normalizeTaskRecord);
  }

  async getTask(id: string): Promise<Task | undefined> {
    const task = await this.db.tasks.get(id);
    return task ? normalizeTaskRecord(task) : undefined;
  }

  async listCrmContacts(): Promise<CrmContact[]> { return this.db.crmContacts.orderBy("updatedAt").reverse().toArray(); }
  async getCrmContact(id: string): Promise<CrmContact | undefined> { return this.db.crmContacts.get(id); }
  async saveCrmContact(contact: CrmContact): Promise<void> {
    await this.db.transaction("rw", [this.db.crmContacts, this.db.syncChanges], async () => {
      await this.db.crmContacts.put(contact);
      await this.db.syncChanges.add({ id: createId(), entityType: "crm-contact", entityId: contact.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: contact });
    });
  }
  async deleteCrmContact(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.crmContacts, this.db.crmDeals, this.db.crmActivities, this.db.syncChanges], async () => {
      await this.db.crmContacts.delete(id);
      const deals = await this.db.crmDeals.where("contactId").equals(id).toArray();
      const activities = await this.db.crmActivities.where("contactId").equals(id).toArray();
      for (const deal of deals) {
        const updated = { ...deal, contactId: null, updatedAt: Date.now() };
        await this.db.crmDeals.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-deal", entityId: deal.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      for (const activity of activities) {
        const updated = { ...activity, contactId: null };
        await this.db.crmActivities.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-activity", entityId: activity.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      await this.db.syncChanges.add({ id: createId(), entityType: "crm-contact", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }
  async listCrmCompanies(): Promise<CrmCompany[]> { return this.db.crmCompanies.orderBy("updatedAt").reverse().toArray(); }
  async getCrmCompany(id: string): Promise<CrmCompany | undefined> { return this.db.crmCompanies.get(id); }
  async saveCrmCompany(company: CrmCompany): Promise<void> {
    await this.db.transaction("rw", [this.db.crmCompanies, this.db.syncChanges], async () => {
      await this.db.crmCompanies.put(company);
      await this.db.syncChanges.add({ id: createId(), entityType: "crm-company", entityId: company.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: company });
    });
  }
  async deleteCrmCompany(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.crmCompanies, this.db.crmContacts, this.db.crmDeals, this.db.crmActivities, this.db.syncChanges], async () => {
      await this.db.crmCompanies.delete(id);
      const contacts = await this.db.crmContacts.where("companyId").equals(id).toArray();
      const deals = await this.db.crmDeals.where("companyId").equals(id).toArray();
      const activities = await this.db.crmActivities.where("companyId").equals(id).toArray();
      for (const contact of contacts) {
        const updated = { ...contact, companyId: null, updatedAt: Date.now() };
        await this.db.crmContacts.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-contact", entityId: contact.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      for (const deal of deals) {
        const updated = { ...deal, companyId: null, updatedAt: Date.now() };
        await this.db.crmDeals.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-deal", entityId: deal.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      for (const activity of activities) {
        const updated = { ...activity, companyId: null };
        await this.db.crmActivities.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-activity", entityId: activity.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      await this.db.syncChanges.add({ id: createId(), entityType: "crm-company", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }
  async listCrmDeals(): Promise<CrmDeal[]> { return this.db.crmDeals.orderBy("updatedAt").reverse().toArray(); }
  async getCrmDeal(id: string): Promise<CrmDeal | undefined> { return this.db.crmDeals.get(id); }
  async saveCrmDeal(deal: CrmDeal): Promise<void> {
    await this.db.transaction("rw", [this.db.crmDeals, this.db.syncChanges], async () => {
      await this.db.crmDeals.put(deal);
      await this.db.syncChanges.add({ id: createId(), entityType: "crm-deal", entityId: deal.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: deal });
    });
  }
  async deleteCrmDeal(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.crmDeals, this.db.crmActivities, this.db.syncChanges], async () => {
      await this.db.crmDeals.delete(id);
      const activities = await this.db.crmActivities.where("dealId").equals(id).toArray();
      for (const activity of activities) {
        const updated = { ...activity, dealId: null };
        await this.db.crmActivities.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-activity", entityId: activity.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      await this.db.syncChanges.add({ id: createId(), entityType: "crm-deal", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }
  async listCrmActivities(): Promise<CrmActivity[]> { return this.db.crmActivities.orderBy("occurredAt").reverse().toArray(); }
  async saveCrmActivity(activity: CrmActivity): Promise<void> {
    await this.db.transaction("rw", [this.db.crmActivities, this.db.syncChanges], async () => {
      await this.db.crmActivities.put(activity);
      await this.db.syncChanges.add({ id: createId(), entityType: "crm-activity", entityId: activity.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: activity });
    });
  }
  async deleteCrmActivity(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.crmActivities, this.db.syncChanges], async () => {
      await this.db.crmActivities.delete(id);
      await this.db.syncChanges.add({ id: createId(), entityType: "crm-activity", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }


  async getReviewCardBySourceKey(sourceKey: string): Promise<ReviewCard | undefined> {
    return this.db.reviewCards.where("sourceKey").equals(sourceKey).first();
  }
  async listReviewDecks(): Promise<ReviewDeck[]> {
    return this.db.reviewDecks.orderBy("importedAt").reverse().toArray();
  }
  async getReviewDeck(id: string): Promise<ReviewDeck | undefined> {
    return this.db.reviewDecks.get(id);
  }
  async saveReviewDeck(deck: ReviewDeck): Promise<void> {
    await this.db.reviewDecks.put(deck);
  }
  async importReviewDeck(deck: ReviewDeck, cards: ReviewCard[], mediaFiles: ReviewMediaFile[]): Promise<void> {
    await this.db.transaction("rw", [this.db.reviewDecks, this.db.reviewCards, this.db.reviewMediaFiles], async () => {
      await this.db.reviewDecks.put(deck);
      // A newer package may remove or rename media entries; replace only this deck's media index.
      await this.db.reviewMediaFiles.where("deckId").equals(deck.id).delete();
      if (cards.length) await this.db.reviewCards.bulkPut(cards);
      if (mediaFiles.length) await this.db.reviewMediaFiles.bulkPut(mediaFiles);
    });
  }
  async deleteReviewDeck(id: string): Promise<ReviewMediaFile[]> {
    return this.db.transaction("rw", [this.db.reviewDecks, this.db.reviewCards, this.db.reviewLogs, this.db.reviewMediaFiles], async () => {
      const mediaFiles = await this.db.reviewMediaFiles.where("deckId").equals(id).toArray();
      const cards = await this.db.reviewCards.where("sourceDeckId").equals(id).toArray();
      const cardIds = cards.map((card) => card.id);
      if (cardIds.length) {
        await this.db.reviewCards.bulkDelete(cardIds);
        await this.db.reviewLogs.where("cardId").anyOf(cardIds).delete();
      }
      await this.db.reviewMediaFiles.where("deckId").equals(id).delete();
      await this.db.reviewDecks.delete(id);
      return mediaFiles;
    });
  }
  async listReviewMediaFiles(deckId?: string): Promise<ReviewMediaFile[]> {
    return deckId
      ? this.db.reviewMediaFiles.where("deckId").equals(deckId).toArray()
      : this.db.reviewMediaFiles.toArray();
  }

  async listReviewCards(): Promise<ReviewCard[]> {
    return this.db.reviewCards.orderBy("createdAt").reverse().toArray();
  }
  async getReviewCard(id: string): Promise<ReviewCard | undefined> {
    return this.db.reviewCards.get(id);
  }
  async saveReviewCard(card: ReviewCard): Promise<void> {
    await this.db.reviewCards.put(card);
  }
  async recordReview(card: ReviewCard, log: ReviewLog): Promise<void> {
    await this.db.transaction("rw", [this.db.reviewCards, this.db.reviewLogs], async () => {
      await this.db.reviewCards.put(card);
      await this.db.reviewLogs.add(log);
    });
  }
  async deleteReviewCard(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.reviewCards, this.db.reviewLogs], async () => {
      await this.db.reviewCards.delete(id);
      await this.db.reviewLogs.where("cardId").equals(id).delete();
    });
  }
  async listReviewLogs(limit = 5000): Promise<ReviewLog[]> {
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(20000, Math.floor(limit))) : 5000;
    return this.db.reviewLogs.orderBy("reviewedAt").reverse().limit(safeLimit).toArray();
  }

  async listAllReviewLogs(): Promise<ReviewLog[]> {
    return this.db.reviewLogs.orderBy("reviewedAt").toArray();
  }

  async listHabits(): Promise<Habit[]> { return this.db.habits.orderBy("order").toArray(); }
  async getHabit(id: string): Promise<Habit | undefined> { return this.db.habits.get(id); }
  async saveHabit(habit: Habit): Promise<void> {
    await this.db.transaction("rw", [this.db.habits, this.db.syncChanges], async () => {
      await this.db.habits.put(habit);
      await this.db.syncChanges.add({ id: createId(), entityType: "habit", entityId: habit.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: habit });
    });
  }
  async createHabitBundle(habit: Habit, tracking: HabitTrackingRevision, schedule: HabitScheduleRevision): Promise<void> {
    await this.db.transaction("rw", [this.db.habits, this.db.habitTrackingRevisions, this.db.habitScheduleRevisions, this.db.syncChanges], async () => {
      await this.db.habits.add(habit);
      await this.db.habitTrackingRevisions.add(tracking);
      await this.db.habitScheduleRevisions.add(schedule);
      const timestamp = Date.now();
      await this.db.syncChanges.bulkAdd([
        { id: createId(), entityType: "habit", entityId: habit.id, operation: "upsert", localUpdatedAt: timestamp, syncStatus: "pending", payload: habit },
        { id: createId(), entityType: "habit-tracking-revision", entityId: tracking.id, operation: "upsert", localUpdatedAt: timestamp, syncStatus: "pending", payload: tracking },
        { id: createId(), entityType: "habit-schedule-revision", entityId: schedule.id, operation: "upsert", localUpdatedAt: timestamp, syncStatus: "pending", payload: schedule }
      ]);
    });
  }
  async saveHabitWithTrackingRevision(habit: Habit, revision: HabitTrackingRevision): Promise<void> {
    if (revision.habitId !== habit.id || habit.currentTrackingRevisionId !== revision.id) {
      throw new Error("The tracking revision and habit pointer must belong to the same habit.");
    }
    await this.db.transaction("rw", [this.db.habits, this.db.habitTrackingRevisions, this.db.syncChanges], async () => {
      const storedHabit = await this.db.habits.get(habit.id);
      if (!storedHabit) throw new Error("Cannot revise a habit that no longer exists.");
      const rows = await this.db.habitTrackingRevisions.where("habitId").equals(habit.id).toArray();
      const orderedRows = rows.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
      const latest = orderedRows[orderedRows.length - 1];
      if (!latest || storedHabit.currentTrackingRevisionId !== latest.id) throw new Error("Habit tracking was changed by another operation. Reload and try again.");
      normalizeHabitTrackingRevisions([...rows, revision], habit.id);
      await this.db.habitTrackingRevisions.add(revision);
      await this.db.habits.put(habit);
      const timestamp = Date.now();
      await this.db.syncChanges.bulkAdd([
        { id: createId(), entityType: "habit-tracking-revision", entityId: revision.id, operation: "upsert", localUpdatedAt: timestamp, syncStatus: "pending", payload: revision },
        { id: createId(), entityType: "habit", entityId: habit.id, operation: "upsert", localUpdatedAt: timestamp, syncStatus: "pending", payload: habit }
      ]);
    });
  }

  async saveHabitWithScheduleRevision(habit: Habit, revision: HabitScheduleRevision): Promise<void> {
    const expectedState = habit.status === "active" ? "active" : "paused";
    if (revision.habitId !== habit.id || habit.currentScheduleRevisionId !== revision.id || revision.state !== expectedState) {
      throw new Error("The schedule revision, habit status and current revision pointer must agree.");
    }
    await this.db.transaction("rw", [this.db.habits, this.db.habitScheduleRevisions, this.db.syncChanges], async () => {
      const storedHabit = await this.db.habits.get(habit.id);
      if (!storedHabit) throw new Error("Cannot revise a habit that no longer exists.");
      const rows = await this.db.habitScheduleRevisions.where("habitId").equals(habit.id).toArray();
      const orderedRows = rows.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
      const latest = orderedRows[orderedRows.length - 1];
      if (!latest || storedHabit.currentScheduleRevisionId !== latest.id) throw new Error("Habit schedule was changed by another operation. Reload and try again.");
      normalizeHabitScheduleRevisions([...rows, revision]);
      await this.db.habitScheduleRevisions.add(revision);
      await this.db.habits.put(habit);
      const timestamp = Date.now();
      await this.db.syncChanges.bulkAdd([
        { id: createId(), entityType: "habit-schedule-revision", entityId: revision.id, operation: "upsert", localUpdatedAt: timestamp, syncStatus: "pending", payload: revision },
        { id: createId(), entityType: "habit", entityId: habit.id, operation: "upsert", localUpdatedAt: timestamp, syncStatus: "pending", payload: habit }
      ]);
    });
  }
  async deleteHabit(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.habits, this.db.habitTrackingRevisions, this.db.habitScheduleRevisions, this.db.habitEntries, this.db.habitExceptions, this.db.syncChanges], async () => {
      await this.db.habits.delete(id);
      const [tracking, schedules, entries, exceptions] = await Promise.all([
        this.db.habitTrackingRevisions.where("habitId").equals(id).toArray(),
        this.db.habitScheduleRevisions.where("habitId").equals(id).toArray(),
        this.db.habitEntries.where("habitId").equals(id).toArray(),
        this.db.habitExceptions.where("habitId").equals(id).toArray()
      ]);
      await Promise.all([
        this.db.habitTrackingRevisions.where("habitId").equals(id).delete(),
        this.db.habitScheduleRevisions.where("habitId").equals(id).delete(),
        this.db.habitEntries.where("habitId").equals(id).delete(),
        this.db.habitExceptions.where("habitId").equals(id).delete()
      ]);
      const timestamp = Date.now();
      for (const entity of [
        ...tracking.map((row) => ["habit-tracking-revision", row.id] as const),
        ...schedules.map((row) => ["habit-schedule-revision", row.id] as const),
        ...entries.map((row) => ["habit-entry", row.id] as const),
        ...exceptions.map((row) => ["habit-exception", row.id] as const),
        ["habit", id] as const
      ]) await this.db.syncChanges.add({ id: createId(), entityType: entity[0], entityId: entity[1], operation: "delete", localUpdatedAt: timestamp, syncStatus: "pending", payload: null });
    });
  }
  async listHabitTrackingRevisions(habitId: string): Promise<HabitTrackingRevision[]> {
    return (await this.db.habitTrackingRevisions.where("habitId").equals(habitId).toArray()).sort((a,b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  }
  async saveHabitTrackingRevision(revision: HabitTrackingRevision): Promise<void> {
    await this.db.transaction("rw", [this.db.habitTrackingRevisions, this.db.syncChanges], async () => {
      const rows = await this.db.habitTrackingRevisions.where("habitId").equals(revision.habitId).toArray();
      if (rows.some((row) => row.effectiveFrom === revision.effectiveFrom || row.id === revision.id)) throw new Error("Tracking revisions are immutable and require a unique effective date.");
      await this.db.habitTrackingRevisions.put(revision);
      await this.db.syncChanges.add({ id: createId(), entityType: "habit-tracking-revision", entityId: revision.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: revision });
    });
  }
  async listHabitScheduleRevisions(habitId: string): Promise<HabitScheduleRevision[]> {
    return (await this.db.habitScheduleRevisions.where("habitId").equals(habitId).toArray()).sort((a,b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  }
  async saveHabitScheduleRevision(revision: HabitScheduleRevision): Promise<void> {
    await this.db.transaction("rw", [this.db.habitScheduleRevisions, this.db.syncChanges], async () => {
      const rows = await this.db.habitScheduleRevisions.where("habitId").equals(revision.habitId).toArray();
      if (rows.some((row) => row.effectiveFrom === revision.effectiveFrom || row.id === revision.id)) throw new Error("Schedule revisions are immutable and require a unique effective date.");
      await this.db.habitScheduleRevisions.put(revision);
      await this.db.syncChanges.add({ id: createId(), entityType: "habit-schedule-revision", entityId: revision.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: revision });
    });
  }
  async listHabitEntries(habitId: string, startDate?: string, endDate?: string): Promise<HabitEntry[]> {
    const rows = await this.db.habitEntries.where("habitId").equals(habitId).toArray();
    return rows.filter((row) => (!startDate || row.localDate >= startDate) && (!endDate || row.localDate <= endDate)).sort((a,b) => a.recordedAt - b.recordedAt);
  }
  async getHabitEntry(id: string): Promise<HabitEntry | undefined> { return this.db.habitEntries.get(id); }
  async saveHabitEntry(entry: HabitEntry): Promise<void> {
    await this.db.transaction("rw", [this.db.habits, this.db.habitEntries, this.db.habitTrackingRevisions, this.db.syncChanges], async () => {
      if (!(await this.db.habits.get(entry.habitId))) throw new Error("Cannot record an entry for a habit that no longer exists.");
      const revisions = await this.db.habitTrackingRevisions.where("habitId").equals(entry.habitId).toArray();
      const tracking = validateHabitEntryAgainstTracking(entry, revisions);
      const existing = await this.db.habitEntries.get(entry.id);
      if (existing && existing.habitId !== entry.habitId) throw new Error("A habit entry cannot be moved between habits.");
      if (tracking.config.mode === "binary") {
        const sameDay = await this.db.habitEntries.where("[habitId+localDate]").equals([entry.habitId, entry.localDate]).toArray();
        if (sameDay.some((row) => row.id !== entry.id)) {
          throw new Error("This binary habit is already completed for the selected date.");
        }
      }
      await this.db.habitEntries.put(entry);
      await this.db.syncChanges.add({ id: createId(), entityType: "habit-entry", entityId: entry.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: entry });
    });
  }
  async deleteHabitEntry(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.habitEntries, this.db.syncChanges], async () => {
      await this.db.habitEntries.delete(id);
      await this.db.syncChanges.add({ id: createId(), entityType: "habit-entry", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }
  async listHabitExceptions(habitId: string): Promise<HabitException[]> {
    return (await this.db.habitExceptions.where("habitId").equals(habitId).toArray()).sort((a,b) => a.startDate.localeCompare(b.startDate));
  }
  async saveHabitException(exception: HabitException): Promise<void> {
    await this.db.transaction("rw", [this.db.habits, this.db.habitExceptions, this.db.syncChanges], async () => {
      if (!(await this.db.habits.get(exception.habitId))) throw new Error("Cannot add an exception for a habit that no longer exists.");
      const existing = await this.db.habitExceptions.get(exception.id);
      if (existing && existing.habitId !== exception.habitId) throw new Error("A habit exception cannot be moved between habits.");
      const rows = await this.db.habitExceptions.where("habitId").equals(exception.habitId).toArray();
      normalizeHabitExceptions([...rows.filter((row) => row.id !== exception.id), exception], exception.habitId);
      await this.db.habitExceptions.put(exception);
      await this.db.syncChanges.add({ id: createId(), entityType: "habit-exception", entityId: exception.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: exception });
    });
  }
  async deleteHabitException(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.habitExceptions, this.db.syncChanges], async () => {
      await this.db.habitExceptions.delete(id);
      await this.db.syncChanges.add({ id: createId(), entityType: "habit-exception", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }

  async listGlobalGoals(): Promise<GlobalGoal[]> { return this.db.globalGoals.orderBy("updatedAt").reverse().toArray(); }
  async getGlobalGoal(id: string): Promise<GlobalGoal | undefined> { return this.db.globalGoals.get(id); }
  async saveGlobalGoal(goal: GlobalGoal): Promise<void> {
    await this.db.transaction("rw", [this.db.globalGoals, this.db.syncChanges], async () => {
      await this.db.globalGoals.put(goal);
      await this.db.syncChanges.add({ id: createId(), entityType: "global-goal", entityId: goal.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: goal });
    });
  }
  async deleteGlobalGoal(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.globalGoals, this.db.syncChanges], async () => {
      await this.db.globalGoals.delete(id);
      await this.db.syncChanges.add({ id: createId(), entityType: "global-goal", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }

  async listBoards(): Promise<Board[]> {
    return this.db.boards.orderBy("updatedAt").reverse().toArray();
  }

  async getBoard(id: string): Promise<Board | undefined> {
    return this.db.boards.get(id);
  }

  async saveBoard(board: Board): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "board", entityId: board.id, operation: "upsert",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: board
    };
    await this.db.transaction("rw", [this.db.boards, this.db.syncChanges], async () => {
      await this.db.boards.put(board);
      await this.db.syncChanges.add(change);
    });
  }

  async deleteBoard(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.boards, this.db.syncChanges], async () => {
      await this.db.boards.delete(id);
      await this.db.syncChanges.add({ id: createId(), entityType: "board", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }

  async listDashboards(): Promise<Dashboard[]> {
    return this.db.dashboards.orderBy("updatedAt").reverse().toArray();
  }

  async getDashboard(id: string): Promise<Dashboard | undefined> {
    return this.db.dashboards.get(id);
  }

  async saveDashboard(dashboard: Dashboard): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "dashboard", entityId: dashboard.id, operation: "upsert",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: dashboard
    };
    await this.db.transaction("rw", [this.db.dashboards, this.db.syncChanges], async () => {
      await this.db.dashboards.put(dashboard);
      await this.db.syncChanges.add(change);
    });
  }

  async deleteDashboard(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.dashboards, this.db.widgets, this.db.syncChanges], async () => {
      const linkedWidgets = await this.db.widgets.where("dashboardId").equals(id).toArray();
      await this.db.widgets.where("dashboardId").equals(id).delete();
      await this.db.dashboards.delete(id);
      const now = Date.now();
      const changes: SyncChange[] = [
        { id: createId(), entityType: "dashboard", entityId: id, operation: "delete", localUpdatedAt: now, syncStatus: "pending", payload: null },
        ...linkedWidgets.map((widget) => ({ id: createId(), entityType: "dashboard-widget" as const, entityId: widget.id, operation: "delete" as const, localUpdatedAt: now, syncStatus: "pending" as const, payload: null }))
      ];
      await this.db.syncChanges.bulkAdd(changes);
    });
  }

  async listDashboardWidgets(dashboardId: string): Promise<DashboardWidget[]> {
    return this.db.widgets.where("dashboardId").equals(dashboardId).sortBy("order");
  }

  async saveDashboardWidget(widget: DashboardWidget): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "dashboard-widget", entityId: widget.id, operation: "upsert",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: widget
    };
    await this.db.transaction("rw", [this.db.dashboards, this.db.widgets, this.db.syncChanges], async () => {
      if (!(await this.db.dashboards.get(widget.dashboardId))) throw new Error("The selected dashboard no longer exists.");
      await this.db.widgets.put(widget);
      await this.db.syncChanges.add(change);
    });
  }

  async deleteDashboardWidget(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.widgets, this.db.syncChanges], async () => {
      const existing = await this.db.widgets.get(id);
      if (!existing) return;
      await this.db.widgets.delete(id);
      await this.db.syncChanges.add({ id: createId(), entityType: "dashboard-widget", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }

  async listSavedViews(module: string): Promise<SavedView[]> {
    return this.db.savedViews.where("module").equals(module).sortBy("updatedAt");
  }

  async saveSavedView(view: SavedView): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "saved-view", entityId: view.id, operation: "upsert",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: view
    };
    await this.db.transaction("rw", [this.db.savedViews, this.db.syncChanges], async () => {
      await this.db.savedViews.put(view);
      await this.db.syncChanges.add(change);
    });
  }

  async deleteSavedView(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.savedViews, this.db.syncChanges], async () => {
      const existing = await this.db.savedViews.get(id);
      if (!existing) return;
      await this.db.savedViews.delete(id);
      await this.db.syncChanges.add({ id: createId(), entityType: "saved-view", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
    });
  }

  async listProjects(): Promise<Project[]> {
    return this.db.projects.orderBy("updatedAt").reverse().toArray();
  }

  async getProject(id: string): Promise<Project | undefined> {
    return this.db.projects.get(id);
  }

  async saveProject(project: Project): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "project", entityId: project.id, operation: "upsert",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: project
    };
    await this.db.transaction("rw", [this.db.projects, this.db.syncChanges], async () => {
      await this.db.projects.put(project);
      await this.db.syncChanges.add(change);
    });
  }

  async deleteProject(id: string): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "project", entityId: id, operation: "delete",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: null
    };
    await this.db.transaction("rw", [
      this.db.projects, this.db.tasks, this.db.syncChanges, this.db.projectGoals, this.db.projectMilestones,
      this.db.projectCrmRecords, this.db.projectCrmActivities, this.db.projectFields, this.db.projectMetrics,
      this.db.projectTeamMembers, this.db.projectTaskTypes, this.db.projectNotes,
      this.db.crmContacts, this.db.crmCompanies, this.db.crmDeals, this.db.crmActivities, this.db.globalGoals,
      this.db.habits, this.db.habitTrackingRevisions, this.db.habitScheduleRevisions, this.db.habitEntries, this.db.habitExceptions,
      this.db.reviewCards, this.db.reviewLogs, this.db.reviewDecks, this.db.reviewMediaFiles
    ], async () => {
      const removedProjectGoals = await this.db.projectGoals.where("projectId").equals(id).toArray();
      const removedGoalIds = new Set(removedProjectGoals.map((goal) => goal.id));
      const linkedTasks = (await this.db.tasks.where("projectId").equals(id).toArray()).map(normalizeTaskRecord);
      for (const task of linkedTasks) {
        const updated = { ...task, projectId: null, taskTypeId: null, assigneeIds: [], updatedAt: Date.now() };
        await this.db.tasks.put(updated);
        await this.db.syncChanges.add({
          id: createId(), entityType: "task", entityId: task.id, operation: "upsert",
          localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated
        });
      }
      const crmContacts = await this.db.crmContacts.toArray();
      for (const contact of crmContacts.filter((item) => item.projectIds.includes(id))) {
        const updated = { ...contact, projectIds: contact.projectIds.filter((projectId) => projectId !== id), updatedAt: Date.now() };
        await this.db.crmContacts.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-contact", entityId: contact.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      const crmCompanies = await this.db.crmCompanies.toArray();
      for (const company of crmCompanies.filter((item) => item.projectIds.includes(id))) {
        const updated = { ...company, projectIds: company.projectIds.filter((projectId) => projectId !== id), updatedAt: Date.now() };
        await this.db.crmCompanies.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-company", entityId: company.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      const linkedDeals = await this.db.crmDeals.where("projectId").equals(id).toArray();
      for (const deal of linkedDeals) {
        const updated = { ...deal, projectId: null, updatedAt: Date.now() };
        await this.db.crmDeals.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-deal", entityId: deal.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      const linkedCrmActivities = await this.db.crmActivities.where("projectId").equals(id).toArray();
      for (const activity of linkedCrmActivities) {
        const updated = { ...activity, projectId: null };
        await this.db.crmActivities.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-activity", entityId: activity.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      const globalGoals = await this.db.globalGoals.toArray();
      for (const goal of globalGoals.filter((item) => item.linkedProjectIds.includes(id) || item.linkedProjectGoalIds.some((goalId) => removedGoalIds.has(goalId)))) {
        const updated = { ...goal, linkedProjectIds: goal.linkedProjectIds.filter((projectId) => projectId !== id), linkedProjectGoalIds: goal.linkedProjectGoalIds.filter((goalId) => !removedGoalIds.has(goalId)), updatedAt: Date.now() };
        await this.db.globalGoals.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "global-goal", entityId: goal.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      await Promise.all([
        this.db.projectGoals.where("projectId").equals(id).delete(),
        this.db.projectMilestones.where("projectId").equals(id).delete(),
        this.db.projectCrmRecords.where("projectId").equals(id).delete(),
        this.db.projectCrmActivities.where("projectId").equals(id).delete(),
        this.db.projectFields.where("projectId").equals(id).delete(),
        this.db.projectMetrics.where("projectId").equals(id).delete(),
        this.db.projectTeamMembers.where("projectId").equals(id).delete(),
        this.db.projectTaskTypes.where("projectId").equals(id).delete(),
        this.db.projectNotes.where("projectId").equals(id).delete()
      ]);
      await this.db.projects.delete(id);
      await this.db.syncChanges.add(change);
    });
  }

  async getProjectWorkspaceData(projectId: string): Promise<ProjectWorkspaceData> {
    const [goals, milestones, crmRecords, crmActivities, fields, metrics, teamMembers, taskTypes, notes] = await Promise.all([
      this.db.projectGoals.where("projectId").equals(projectId).sortBy("createdAt"),
      this.db.projectMilestones.where("projectId").equals(projectId).sortBy("order"),
      this.db.projectCrmRecords.where("projectId").equals(projectId).sortBy("createdAt"),
      this.db.projectCrmActivities.where("projectId").equals(projectId).sortBy("occurredAt").then((rows: ProjectCrmActivity[]) => rows.reverse()),
      this.db.projectFields.where("projectId").equals(projectId).sortBy("order"),
      this.db.projectMetrics.where("projectId").equals(projectId).sortBy("createdAt"),
      this.db.projectTeamMembers.where("projectId").equals(projectId).sortBy("createdAt"),
      this.db.projectTaskTypes.where("projectId").equals(projectId).sortBy("order"),
      this.db.projectNotes.where("projectId").equals(projectId).sortBy("updatedAt").then((rows: ProjectNote[]) => rows.reverse())
    ]);
    return { goals, milestones, crmRecords, crmActivities, fields, metrics, teamMembers, taskTypes, notes };
  }

  /** Efficient cross-project goal read for workspace-wide telemetry. */
  async listProjectGoals(): Promise<ProjectGoal[]> {
    return this.db.projectGoals.toArray();
  }

  /** Efficient cross-project milestone read for workspace-wide telemetry. */
  async listProjectMilestones(): Promise<ProjectMilestone[]> {
    return this.db.projectMilestones.toArray();
  }

  async clearLegacyProjectNotes(projectId: string): Promise<void> {
    await this.db.transaction("rw", [this.db.projectNotes, this.db.syncChanges], async () => {
      await this.db.projectNotes.where("projectId").equals(projectId).delete();
      const pending = await this.db.syncChanges.where("entityId").equals(projectId).toArray();
      for (const change of pending) {
        if (change.entityType !== "project-workspace-data" || !change.payload || typeof change.payload !== "object") continue;
        const payload = change.payload as Record<string, unknown>;
        await this.db.syncChanges.update(change.id, { payload: { ...payload, notes: [] } });
      }
    });
  }

  async saveProjectWorkspaceData(projectId: string, data: ProjectWorkspaceData): Promise<void> {
    const collections = [data.goals, data.milestones, data.crmRecords, data.crmActivities, data.fields, data.metrics, data.teamMembers, data.taskTypes ?? [], data.notes];
    if (collections.some((rows) => rows.some((row) => row.projectId !== projectId))) {
      throw new Error("Project data cannot contain records belonging to another project.");
    }
    const normalized = {
      goals: data.goals ?? [], milestones: data.milestones ?? [], crmRecords: data.crmRecords ?? [],
      crmActivities: data.crmActivities ?? [], fields: data.fields ?? [], metrics: data.metrics ?? [],
      teamMembers: data.teamMembers ?? [], taskTypes: data.taskTypes ?? [], notes: data.notes ?? []
    };
    const now = Date.now();
    await this.db.transaction("rw", [
      this.db.projectGoals, this.db.projectMilestones, this.db.projectCrmRecords, this.db.projectCrmActivities,
      this.db.projectFields, this.db.projectMetrics, this.db.projectTeamMembers, this.db.projectTaskTypes, this.db.projectNotes,
      this.db.syncChanges, this.db.projects, this.db.tasks
    ], async () => {
      if (!(await this.db.projects.get(projectId))) throw new Error("The project no longer exists.");
      const linkedTasks = (await this.db.tasks.where("projectId").equals(projectId).toArray()).map(normalizeTaskRecord);
      const memberIds = new Set(normalized.teamMembers.map((member) => member.id));
      const taskTypeIds = new Set(normalized.taskTypes.map((item) => item.id));
      for (const task of linkedTasks) {
        if ((task.assigneeIds ?? []).some((id) => !memberIds.has(id))) {
          throw new Error("Remove project task assignments before removing their team members.");
        }
        if (task.taskTypeId && !task.taskTypeId.startsWith("builtin-") && !taskTypeIds.has(task.taskTypeId)) {
          throw new Error("Remove task type assignments before removing this project task type.");
        }
      }
      await Promise.all([
        this.db.projectGoals.where("projectId").equals(projectId).delete(),
        this.db.projectMilestones.where("projectId").equals(projectId).delete(),
        this.db.projectCrmRecords.where("projectId").equals(projectId).delete(),
        this.db.projectCrmActivities.where("projectId").equals(projectId).delete(),
        this.db.projectFields.where("projectId").equals(projectId).delete(),
        this.db.projectMetrics.where("projectId").equals(projectId).delete(),
        this.db.projectTeamMembers.where("projectId").equals(projectId).delete(),
        this.db.projectTaskTypes.where("projectId").equals(projectId).delete(),
        this.db.projectNotes.where("projectId").equals(projectId).delete()
      ]);
      if (normalized.goals.length) await this.db.projectGoals.bulkPut(normalized.goals);
      if (normalized.milestones.length) await this.db.projectMilestones.bulkPut(normalized.milestones);
      if (normalized.crmRecords.length) await this.db.projectCrmRecords.bulkPut(normalized.crmRecords);
      if (normalized.crmActivities.length) await this.db.projectCrmActivities.bulkPut(normalized.crmActivities);
      if (normalized.fields.length) await this.db.projectFields.bulkPut(normalized.fields);
      if (normalized.metrics.length) await this.db.projectMetrics.bulkPut(normalized.metrics);
      if (normalized.teamMembers.length) await this.db.projectTeamMembers.bulkPut(normalized.teamMembers);
      if (normalized.taskTypes.length) await this.db.projectTaskTypes.bulkPut(normalized.taskTypes);
      if (normalized.notes.length) await this.db.projectNotes.bulkPut(normalized.notes);
      await this.db.syncChanges.add({
        id: createId(), entityType: "project-workspace-data", entityId: projectId, operation: "upsert",
        localUpdatedAt: now, syncStatus: "pending", payload: normalized
      });
    });
  }

  async saveTask(task: Task): Promise<Task> {
    const normalized = normalizeTaskRecord(task);
    const assigneeIds = normalized.assigneeIds ?? [];
    return this.db.transaction("rw", [
      this.db.tasks, this.db.taskSequences, this.db.syncChanges, this.db.projects, this.db.projectTeamMembers, this.db.projectTaskTypes
    ], async () => {
      if (normalized.projectId !== null) {
        if (!(await this.db.projects.get(normalized.projectId))) {
          throw new Error("The selected project no longer exists.");
        }
        const [members, taskTypes] = await Promise.all([
          this.db.projectTeamMembers.where("projectId").equals(normalized.projectId).toArray(),
          this.db.projectTaskTypes.where("projectId").equals(normalized.projectId).toArray()
        ]);
        const memberIds = new Set(members.map((member) => member.id));
        if (assigneeIds.some((id) => !memberIds.has(id))) {
          throw new Error("One or more assignees are no longer members of this project.");
        }
        if (normalized.taskTypeId && !normalized.taskTypeId.startsWith("builtin-") && !taskTypes.some((item) => item.id === normalized.taskTypeId)) {
          throw new Error("The selected task type no longer belongs to this project.");
        }
      } else if (assigneeIds.length || (normalized.taskTypeId && !normalized.taskTypeId.startsWith("builtin-"))) {
        throw new Error("Project task types and assignees must belong to a project.");
      }

      const existing = await this.db.tasks.get(normalized.id);
      const storedSequence = await this.db.taskSequences.get(TASK_ISSUE_SEQUENCE_ID);
      let issueKey = selectStableTaskIssueKey(existing, normalized);
      let nextNumber = Number.isSafeInteger(storedSequence?.nextNumber) && (storedSequence?.nextNumber ?? 0) > 0
        ? storedSequence!.nextNumber : 1;
      const suppliedNumber = parseTaskIssueNumber(issueKey);
      if (suppliedNumber === null) {
        const allTasks = storedSequence ? [] : await this.db.tasks.toArray();
        nextNumber = getNextTaskIssueNumber(storedSequence, allTasks);
        issueKey = formatTaskIssueKey(nextNumber);
        nextNumber += 1;
      } else {
        issueKey = formatTaskIssueKey(suppliedNumber);
        const duplicate = await this.db.tasks.where("issueKey").equals(issueKey).first();
        if (duplicate && duplicate.id !== normalized.id) {
          throw new Error(`The task identifier ${issueKey} is already assigned to another task.`);
        }
        nextNumber = Math.max(nextNumber, suppliedNumber + 1);
      }

      const persisted: Task = { ...normalized, issueKey };
      const change: SyncChange = {
        id: createId(), entityType: "task", entityId: persisted.id, operation: "upsert",
        localUpdatedAt: Date.now(), syncStatus: "pending", payload: persisted
      };
      await this.db.tasks.put(persisted);
      await this.db.taskSequences.put({ id: TASK_ISSUE_SEQUENCE_ID, prefix: TASK_ISSUE_PREFIX, nextNumber });
      await this.db.syncChanges.add(change);
      return persisted;
    });
  }

  async deleteTask(id: string): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "task", entityId: id, operation: "delete",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: null
    };
    await this.db.transaction("rw", [this.db.tasks, this.db.taskTags, this.db.dependencies, this.db.timeEntries, this.db.recurrenceRules, this.db.syncChanges, this.db.crmContacts, this.db.crmDeals, this.db.crmActivities, this.db.globalGoals], async () => {
      const recurrenceRule = await this.db.recurrenceRules.where("taskId").equals(id).first();
      if (recurrenceRule) {
        await this.db.recurrenceRules.delete(recurrenceRule.id);
        await this.db.syncChanges.add({ id: createId(), entityType: "recurrence-rule", entityId: recurrenceRule.id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
      }
      const children = await this.db.tasks.where("parentId").equals(id).toArray();
      for (const child of children) {
        const updatedChild = { ...child, parentId: null, updatedAt: Date.now() };
        await this.db.tasks.put(updatedChild);
        await this.db.syncChanges.add({ id: createId(), entityType: "task", entityId: child.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updatedChild });
      }
      const timeEntries = await this.db.timeEntries.where("taskId").equals(id).toArray();
      if (timeEntries.some((entry) => entry.endedAt === null)) {
        throw new Error("Stop the running timer before deleting this task.");
      }
      for (const entry of timeEntries) {
        await this.db.syncChanges.add({ id: createId(), entityType: "time-entry", entityId: entry.id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
      }
      const crmContacts = await this.db.crmContacts.toArray();
      for (const contact of crmContacts.filter((item) => item.linkedTaskIds.includes(id))) {
        const updated = { ...contact, linkedTaskIds: contact.linkedTaskIds.filter((taskId) => taskId !== id), updatedAt: Date.now() };
        await this.db.crmContacts.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-contact", entityId: contact.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      const crmDeals = await this.db.crmDeals.toArray();
      for (const deal of crmDeals.filter((item) => item.linkedTaskIds.includes(id))) {
        const updated = { ...deal, linkedTaskIds: deal.linkedTaskIds.filter((taskId) => taskId !== id), updatedAt: Date.now() };
        await this.db.crmDeals.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-deal", entityId: deal.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      const crmActivities = await this.db.crmActivities.where("taskId").equals(id).toArray();
      for (const activity of crmActivities) {
        const updated = { ...activity, taskId: null };
        await this.db.crmActivities.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "crm-activity", entityId: activity.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      const globalGoals = await this.db.globalGoals.toArray();
      for (const goal of globalGoals.filter((item) => item.linkedTaskIds.includes(id))) {
        const updated = { ...goal, linkedTaskIds: goal.linkedTaskIds.filter((taskId) => taskId !== id), updatedAt: Date.now() };
        await this.db.globalGoals.put(updated);
        await this.db.syncChanges.add({ id: createId(), entityType: "global-goal", entityId: goal.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated });
      }
      await this.db.tasks.delete(id);
      await this.db.taskTags.where("taskId").equals(id).delete();
      await this.db.dependencies.where("taskId").equals(id).delete();
      await this.db.dependencies.where("dependsOnTaskId").equals(id).delete();
      await this.db.timeEntries.where("taskId").equals(id).delete();
      await this.db.recurrenceRules.where("taskId").equals(id).delete();
      await this.db.syncChanges.add(change);
    });
  }

  async listTimeEntries(): Promise<TimeEntry[]> {
    return this.db.timeEntries.orderBy("startedAt").reverse().toArray();
  }

  async startTimeEntry(entry: TimeEntry): Promise<void> {
    if (!entry.id || !entry.taskId || !Number.isFinite(entry.startedAt) || entry.endedAt !== null || entry.durationMinutes !== null) {
      throw new Error("A running time entry must have a task, a valid start and no end time.");
    }
    await this.db.transaction("rw", [this.db.tasks, this.db.timeEntries, this.db.syncChanges], async () => {
      const task = await this.db.tasks.get(entry.taskId);
      if (!task || task.archivedAt != null) throw new Error("The selected task is unavailable.");
      const entries = await this.db.timeEntries.toArray();
      const active = entries.find((item) => item.endedAt === null);
      if (active) throw new Error("A timer is already running.");
      const overlap = entries.find((item) => {
        const end = item.endedAt ?? Number.MAX_SAFE_INTEGER;
        return entry.startedAt < end && entry.startedAt + 1 > item.startedAt;
      });
      if (overlap) throw new Error("This timer would overlap an existing time entry.");
      await this.db.timeEntries.add(entry);
      await this.db.syncChanges.add({
        id: createId(), entityType: "time-entry", entityId: entry.id, operation: "upsert",
        localUpdatedAt: Date.now(), syncStatus: "pending", payload: entry
      });
    });
  }

  async stopTimeEntry(id: string, endedAt: number): Promise<TimeEntry> {
    if (!Number.isFinite(endedAt)) throw new Error("The timer end time is invalid.");
    return this.db.transaction("rw", [this.db.tasks, this.db.timeEntries, this.db.syncChanges], async () => {
      const current = await this.db.timeEntries.get(id);
      if (!current) throw new Error("The running time entry no longer exists.");
      if (current.endedAt !== null) throw new Error("This timer has already been stopped.");
      if (endedAt <= current.startedAt) throw new Error("The timer must run for at least one moment.");
      const updated: TimeEntry = {
        ...current, endedAt,
        durationMinutes: Math.max(0.01, Math.round(((endedAt - current.startedAt) / 60000) * 100) / 100)
      };
      await this.db.timeEntries.put(updated);
      await this.db.syncChanges.add({
        id: createId(), entityType: "time-entry", entityId: updated.id, operation: "upsert",
        localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated
      });
      await this.recalculateTaskActualMinutes(updated.taskId);
      return updated;
    });
  }

  async saveTimeEntry(entry: TimeEntry): Promise<void> {
    if (!entry.id || !entry.taskId || !Number.isFinite(entry.startedAt) || entry.endedAt === null || !Number.isFinite(entry.endedAt) || entry.endedAt <= entry.startedAt) {
      throw new Error("A completed time entry needs a valid task, start and end.");
    }
    if (!Number.isFinite(entry.durationMinutes) || (entry.durationMinutes ?? 0) <= 0) {
      throw new Error("A completed time entry needs a positive duration.");
    }
    await this.db.transaction("rw", [this.db.tasks, this.db.timeEntries, this.db.syncChanges], async () => {
      const task = await this.db.tasks.get(entry.taskId);
      if (!task || task.archivedAt != null) throw new Error("The selected task is unavailable.");
      const existing = await this.db.timeEntries.get(entry.id);
      if (existing?.endedAt === null) throw new Error("Stop the running timer before editing its entry.");
      const entries = await this.db.timeEntries.toArray();
      const overlap = entries.find((item) => {
        if (item.id === entry.id) return false;
        const end = item.endedAt ?? Number.MAX_SAFE_INTEGER;
        return entry.startedAt < end && entry.endedAt! > item.startedAt;
      });
      if (overlap) throw new Error("This time entry overlaps another tracked session.");
      await this.db.timeEntries.put(entry);
      await this.db.syncChanges.add({
        id: createId(), entityType: "time-entry", entityId: entry.id, operation: "upsert",
        localUpdatedAt: Date.now(), syncStatus: "pending", payload: entry
      });
      if (existing && existing.taskId !== entry.taskId) await this.recalculateTaskActualMinutes(existing.taskId);
      await this.recalculateTaskActualMinutes(entry.taskId);
    });
  }

  async deleteTimeEntry(id: string): Promise<void> {
    await this.db.transaction("rw", [this.db.tasks, this.db.timeEntries, this.db.syncChanges], async () => {
      const entry = await this.db.timeEntries.get(id);
      if (!entry) return;
      if (entry.endedAt === null) throw new Error("Stop the running timer before deleting its entry.");
      await this.db.timeEntries.delete(id);
      await this.db.syncChanges.add({
        id: createId(), entityType: "time-entry", entityId: id, operation: "delete",
        localUpdatedAt: Date.now(), syncStatus: "pending", payload: null
      });
      await this.recalculateTaskActualMinutes(entry.taskId);
    });
  }

  private async recalculateTaskActualMinutes(taskId: string): Promise<void> {
    const task = await this.db.tasks.get(taskId);
    if (!task) return;
    const entries = await this.db.timeEntries.where("taskId").equals(taskId).toArray();
    const actualMinutes = Math.round(entries.reduce((total, entry) => {
      if (entry.endedAt === null) return total;
      const duration = Number.isFinite(entry.durationMinutes)
        ? entry.durationMinutes!
        : Math.max(0, entry.endedAt - entry.startedAt) / 60000;
      return total + duration;
    }, 0) * 100) / 100;
    if (Math.abs((task.actualMinutes ?? 0) - actualMinutes) < 0.001) return;
    const updated = { ...task, actualMinutes, updatedAt: Date.now() };
    await this.db.tasks.put(updated);
    await this.db.syncChanges.add({
      id: createId(), entityType: "task", entityId: taskId, operation: "upsert",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: updated
    });
  }

  async listTags(): Promise<Tag[]> {
    return this.db.tags.orderBy("name").toArray();
  }

  async listAllTaskTags(): Promise<TaskTag[]> {
    return this.db.taskTags.toArray();
  }

  async listTaskTagIds(taskId: string): Promise<string[]> {
    const links = await this.db.taskTags.where("taskId").equals(taskId).toArray();
    return links.map((link: TaskTag) => link.tagId);
  }

  async saveTag(tag: Tag): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "tag", entityId: tag.id, operation: "upsert",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: tag
    };
    await this.db.transaction("rw", [this.db.tags, this.db.syncChanges], async () => {
      await this.db.tags.put(tag);
      await this.db.syncChanges.add(change);
    });
  }

  async setTaskTags(taskId: string, tagIds: string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(tagIds));
    await this.db.transaction("rw", [this.db.taskTags, this.db.syncChanges], async () => {
      await this.db.taskTags.where("taskId").equals(taskId).delete();
      if (uniqueIds.length) {
        const links: TaskTag[] = uniqueIds.map((tagId) => ({ taskId, tagId }));
        await this.db.taskTags.bulkPut(links);
      }
      await this.db.syncChanges.add({ id: createId(), entityType: "task-tags", entityId: taskId, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: { taskId, tagIds: uniqueIds } });
    });
  }

  async listTaskDependencies(taskId: string): Promise<TaskDependency[]> {
    return this.db.dependencies.where("taskId").equals(taskId).toArray();
  }

  async listAllDependencies(): Promise<TaskDependency[]> {
    return this.db.dependencies.toArray();
  }

  async replaceTaskDependencies(taskId: string, dependencies: TaskDependency[]): Promise<void> {
    await this.db.transaction("rw", [this.db.dependencies, this.db.syncChanges], async () => {
      await this.db.dependencies.where("taskId").equals(taskId).delete();
      if (dependencies.length) await this.db.dependencies.bulkPut(dependencies);
      await this.db.syncChanges.add({ id: createId(), entityType: "task-dependencies", entityId: taskId, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: { taskId, dependencies } });
    });
  }

  async listStatuses(): Promise<TaskStatusDefinition[]> {
    return this.db.statuses.orderBy("order").toArray();
  }

  async saveStatus(status: TaskStatusDefinition): Promise<void> {
    await this.db.transaction("rw", [this.db.statuses, this.db.syncChanges], async () => {
      await this.db.statuses.put(status);
      await this.db.syncChanges.add({ id: createId(), entityType: "task-status", entityId: status.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: status });
    });
  }

  async listPriorities(): Promise<PriorityDefinition[]> {
    return this.db.priorities.orderBy("order").toArray();
  }

  async savePriority(priority: PriorityDefinition): Promise<void> {
    await this.db.transaction("rw", [this.db.priorities, this.db.syncChanges], async () => {
      await this.db.priorities.put(priority);
      await this.db.syncChanges.add({ id: createId(), entityType: "priority-definition", entityId: String(priority.level), operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: priority });
    });
  }

  async listFieldDefinitions(): Promise<TaskFieldDefinition[]> {
    return this.db.fieldDefinitions.orderBy("order").toArray();
  }

  async saveFieldDefinition(field: TaskFieldDefinition): Promise<void> {
    await this.db.transaction("rw", [this.db.fieldDefinitions, this.db.syncChanges], async () => {
      await this.db.fieldDefinitions.put(field);
      await this.db.syncChanges.add({ id: createId(), entityType: "task-field-definition", entityId: field.id, operation: "upsert", localUpdatedAt: Date.now(), syncStatus: "pending", payload: field });
    });
  }

  async deleteFieldDefinition(id: string): Promise<void> {
    const field = await this.db.fieldDefinitions.get(id);
    if (!field) return;
    await this.db.transaction("rw", [this.db.fieldDefinitions, this.db.tasks, this.db.syncChanges], async () => {
      await this.db.fieldDefinitions.delete(id);
      await this.db.syncChanges.add({ id: createId(), entityType: "task-field-definition", entityId: id, operation: "delete", localUpdatedAt: Date.now(), syncStatus: "pending", payload: null });
      const tasks = await this.db.tasks.toArray();
      for (const task of tasks) {
        if (Object.prototype.hasOwnProperty.call(task.customFields, field.key)) {
          const customFields = { ...task.customFields };
          delete customFields[field.key];
          await this.db.tasks.put({ ...task, customFields, updatedAt: Date.now() });
        }
      }
    });
  }

  async getRecurrenceRuleForTask(taskId: string): Promise<RecurrenceRule | undefined> {
    return this.db.recurrenceRules.where("taskId").equals(taskId).first();
  }

  async saveRecurrenceRule(rule: RecurrenceRule): Promise<void> {
    const change: SyncChange = {
      id: createId(), entityType: "recurrence-rule", entityId: rule.id, operation: "upsert",
      localUpdatedAt: Date.now(), syncStatus: "pending", payload: rule
    };
    await this.db.transaction("rw", [this.db.recurrenceRules, this.db.syncChanges], async () => {
      await this.db.recurrenceRules.put(rule);
      await this.db.syncChanges.add(change);
    });
  }

  async deleteRecurrenceRuleForTask(taskId: string): Promise<void> {
    const rule = await this.getRecurrenceRuleForTask(taskId);
    if (!rule) return;
    await this.db.transaction("rw", [this.db.recurrenceRules, this.db.syncChanges], async () => {
      await this.db.recurrenceRules.delete(rule.id);
      await this.db.syncChanges.add({
        id: createId(), entityType: "recurrence-rule", entityId: rule.id, operation: "delete",
        localUpdatedAt: Date.now(), syncStatus: "pending", payload: null
      });
    });
  }

  async getPendingSyncChanges(): Promise<SyncChange[]> {
    return this.db.syncChanges.where("syncStatus").equals("pending").sortBy("localUpdatedAt");
  }

  async markSyncChangesSynced(ids: string[]): Promise<void> {
    if (!ids.length) return;
    await this.db.transaction("rw", this.db.syncChanges, async () => {
      const changes = await this.db.syncChanges.bulkGet(ids);
      const updated = changes.filter((change): change is SyncChange => Boolean(change))
        .map((change) => ({ ...change, syncStatus: "synced" as const }));
      if (updated.length) await this.db.syncChanges.bulkPut(updated);
    });
  }

  async exportSnapshot(): Promise<WorkspaceSnapshot> {
    // Read every collection within one readonly transaction so a backup represents one
    // consistent database point in time, even while other UI operations are saving records.
    const tables: Table[] = [
      this.db.tasks, this.db.projects, this.db.boards, this.db.tags, this.db.taskTags, this.db.dependencies,
      this.db.statuses, this.db.priorities, this.db.fieldDefinitions, this.db.timeEntries,
      this.db.recurrenceRules, this.db.savedViews, this.db.dashboards, this.db.widgets,
      this.db.activityLog, this.db.syncChanges, this.db.taskSequences, this.db.projectGoals, this.db.projectMilestones,
      this.db.projectCrmRecords, this.db.projectCrmActivities, this.db.projectFields, this.db.projectMetrics,
      this.db.projectTeamMembers, this.db.projectTaskTypes, this.db.projectNotes,
      this.db.crmContacts, this.db.crmCompanies, this.db.crmDeals, this.db.crmActivities, this.db.globalGoals,
      this.db.habits, this.db.habitTrackingRevisions, this.db.habitScheduleRevisions, this.db.habitEntries, this.db.habitExceptions,
      this.db.reviewCards, this.db.reviewLogs, this.db.reviewDecks, this.db.reviewMediaFiles
    ];
    return this.db.transaction("r", tables, async () => {
      const [tasks, projects, boards, tags, taskTags, dependencies, statuses, priorities, fieldDefinitions,
        timeEntries, recurrenceRules, savedViews, dashboards, widgets, activityLog, syncChanges,
        taskSequences, projectGoals, projectMilestones, projectCrmRecords, projectCrmActivities, projectFields, projectMetrics,
        projectTeamMembers, projectTaskTypes, projectNotes, crmContacts, crmCompanies, crmDeals, crmActivities, globalGoals, habits, habitTrackingRevisions, habitScheduleRevisions, habitEntries, habitExceptions, reviewCards, reviewLogs, reviewDecks, reviewMediaFiles] = await Promise.all([
        this.db.tasks.toArray(), this.db.projects.toArray(), this.db.boards.toArray(), this.db.tags.toArray(), this.db.taskTags.toArray(),
        this.db.dependencies.toArray(), this.db.statuses.toArray(), this.db.priorities.toArray(),
        this.db.fieldDefinitions.toArray(), this.db.timeEntries.toArray(), this.db.recurrenceRules.toArray(),
        this.db.savedViews.toArray(), this.db.dashboards.toArray(), this.db.widgets.toArray(),
        this.db.activityLog.toArray(), this.db.syncChanges.toArray(), this.db.taskSequences.toArray(), this.db.projectGoals.toArray(), this.db.projectMilestones.toArray(),
        this.db.projectCrmRecords.toArray(), this.db.projectCrmActivities.toArray(), this.db.projectFields.toArray(),
        this.db.projectMetrics.toArray(), this.db.projectTeamMembers.toArray(), this.db.projectTaskTypes.toArray(), this.db.projectNotes.toArray(),
        this.db.crmContacts.toArray(), this.db.crmCompanies.toArray(), this.db.crmDeals.toArray(), this.db.crmActivities.toArray(), this.db.globalGoals.toArray(),
        this.db.habits.toArray(), this.db.habitTrackingRevisions.toArray(), this.db.habitScheduleRevisions.toArray(), this.db.habitEntries.toArray(), this.db.habitExceptions.toArray(),
        this.db.reviewCards.toArray(), this.db.reviewLogs.toArray(), this.db.reviewDecks.toArray(), this.db.reviewMediaFiles.toArray()
      ]);
      return {
        schemaVersion: 11, exportedAt: Date.now(), tasks: tasks.map(normalizeTaskRecord), projects, boards, tags, taskTags, dependencies,
        statuses, priorities, fieldDefinitions, timeEntries, recurrenceRules, savedViews,
        dashboards, widgets, activityLog, syncChanges, taskSequences, projectGoals, projectMilestones, projectCrmRecords,
        projectCrmActivities, projectFields, projectMetrics, projectTeamMembers, projectTaskTypes, projectNotes,
        crmContacts, crmCompanies, crmDeals, crmActivities, globalGoals,
        habits, habitTrackingRevisions, habitScheduleRevisions, habitEntries, habitExceptions, reviewCards, reviewLogs, reviewDecks, reviewMediaFiles
      };
    });
  }

  async importSnapshot(snapshot: WorkspaceSnapshot): Promise<void> {
    if (snapshot.schemaVersion !== 1 && snapshot.schemaVersion !== 2 && snapshot.schemaVersion !== 3 && snapshot.schemaVersion !== 4 && snapshot.schemaVersion !== 5 && snapshot.schemaVersion !== 6 && snapshot.schemaVersion !== 7 && snapshot.schemaVersion !== 8 && snapshot.schemaVersion !== 9 && snapshot.schemaVersion !== 10 && snapshot.schemaVersion !== 11) {
      throw new Error(`Unsupported backup schema version: ${snapshot.schemaVersion}`);
    }
    await this.db.transaction("rw", [
      this.db.tasks, this.db.projects, this.db.boards, this.db.tags, this.db.taskTags, this.db.dependencies,
      this.db.statuses, this.db.priorities, this.db.fieldDefinitions, this.db.timeEntries,
      this.db.recurrenceRules, this.db.savedViews, this.db.dashboards, this.db.widgets,
      this.db.activityLog, this.db.syncChanges, this.db.taskSequences, this.db.projectGoals, this.db.projectMilestones,
      this.db.projectCrmRecords, this.db.projectCrmActivities, this.db.projectFields, this.db.projectMetrics,
      this.db.projectTeamMembers, this.db.projectTaskTypes, this.db.projectNotes,
      this.db.crmContacts, this.db.crmCompanies, this.db.crmDeals, this.db.crmActivities, this.db.globalGoals,
      this.db.habits, this.db.habitTrackingRevisions, this.db.habitScheduleRevisions, this.db.habitEntries, this.db.habitExceptions,
      this.db.reviewCards, this.db.reviewLogs, this.db.reviewDecks, this.db.reviewMediaFiles
    ], async () => {
      await Promise.all([
        this.db.tasks.clear(), this.db.projects.clear(), this.db.boards.clear(), this.db.tags.clear(), this.db.taskTags.clear(),
        this.db.dependencies.clear(), this.db.statuses.clear(), this.db.priorities.clear(),
        this.db.fieldDefinitions.clear(), this.db.timeEntries.clear(), this.db.recurrenceRules.clear(),
        this.db.savedViews.clear(), this.db.dashboards.clear(), this.db.widgets.clear(),
        this.db.activityLog.clear(), this.db.syncChanges.clear(), this.db.taskSequences.clear(), this.db.projectGoals.clear(), this.db.projectMilestones.clear(),
        this.db.projectCrmRecords.clear(), this.db.projectCrmActivities.clear(), this.db.projectFields.clear(),
        this.db.projectMetrics.clear(), this.db.projectTeamMembers.clear(), this.db.projectTaskTypes.clear(), this.db.projectNotes.clear(),
        this.db.crmContacts.clear(), this.db.crmCompanies.clear(), this.db.crmDeals.clear(), this.db.crmActivities.clear(), this.db.globalGoals.clear(),
        this.db.habits.clear(), this.db.habitTrackingRevisions.clear(), this.db.habitScheduleRevisions.clear(), this.db.habitEntries.clear(), this.db.habitExceptions.clear(),
        this.db.reviewCards.clear(), this.db.reviewLogs.clear(), this.db.reviewDecks.clear(), this.db.reviewMediaFiles.clear()
      ]);
      const normalizedTasks = normalizeTaskIssueKeys(snapshot.tasks ?? []);
      const importedSequence = (snapshot.taskSequences ?? []).find((item) => item.id === TASK_ISSUE_SEQUENCE_ID);
      const nextTaskIssueNumber = Math.max(
        normalizedTasks.nextNumber,
        Number.isSafeInteger(importedSequence?.nextNumber) && (importedSequence?.nextNumber ?? 0) > 0 ? importedSequence!.nextNumber : 1
      );
      if (normalizedTasks.tasks.length) await this.db.tasks.bulkPut(normalizedTasks.tasks);
      await this.db.taskSequences.put({ id: TASK_ISSUE_SEQUENCE_ID, prefix: TASK_ISSUE_PREFIX, nextNumber: nextTaskIssueNumber });
      if (snapshot.projects.length) await this.db.projects.bulkPut(snapshot.projects);
      if (snapshot.boards?.length) await this.db.boards.bulkPut(snapshot.boards);
      if (snapshot.tags.length) await this.db.tags.bulkPut(snapshot.tags);
      if (snapshot.taskTags.length) await this.db.taskTags.bulkPut(snapshot.taskTags);
      if (snapshot.dependencies.length) await this.db.dependencies.bulkPut(snapshot.dependencies);
      const statuses = snapshot.statuses?.length ? snapshot.statuses : DEFAULT_STATUSES;
      const priorities = snapshot.priorities?.length ? snapshot.priorities : DEFAULT_PRIORITIES;
      if (statuses.length) await this.db.statuses.bulkPut(statuses);
      if (priorities.length) await this.db.priorities.bulkPut(priorities);
      if (snapshot.fieldDefinitions?.length) await this.db.fieldDefinitions.bulkPut(snapshot.fieldDefinitions);
      if (snapshot.timeEntries.length) await this.db.timeEntries.bulkPut(snapshot.timeEntries);
      if (snapshot.recurrenceRules.length) await this.db.recurrenceRules.bulkPut(snapshot.recurrenceRules);
      if (snapshot.savedViews.length) await this.db.savedViews.bulkPut(snapshot.savedViews);
      if (snapshot.dashboards.length) await this.db.dashboards.bulkPut(snapshot.dashboards);
      if (snapshot.widgets.length) await this.db.widgets.bulkPut(snapshot.widgets);
      if (snapshot.activityLog.length) await this.db.activityLog.bulkPut(snapshot.activityLog);
      const issueKeysByTaskId = new Map(normalizedTasks.tasks.map((item) => [item.id, item.issueKey]));
      const syncChanges = (snapshot.syncChanges ?? []).map((change) => {
        if (change.entityType !== "task" || change.operation !== "upsert" || !change.payload || typeof change.payload !== "object") return change;
        const issueKey = issueKeysByTaskId.get(change.entityId);
        return issueKey ? { ...change, payload: { ...change.payload, issueKey } } : change;
      });
      if (syncChanges.length) await this.db.syncChanges.bulkPut(syncChanges);
      if (snapshot.projectGoals?.length) await this.db.projectGoals.bulkPut(snapshot.projectGoals);
      if (snapshot.projectMilestones?.length) await this.db.projectMilestones.bulkPut(snapshot.projectMilestones);
      if (snapshot.projectCrmRecords?.length) await this.db.projectCrmRecords.bulkPut(snapshot.projectCrmRecords);
      if (snapshot.projectCrmActivities?.length) await this.db.projectCrmActivities.bulkPut(snapshot.projectCrmActivities);
      if (snapshot.projectFields?.length) await this.db.projectFields.bulkPut(snapshot.projectFields);
      if (snapshot.projectMetrics?.length) await this.db.projectMetrics.bulkPut(snapshot.projectMetrics);
      if (snapshot.projectTeamMembers?.length) await this.db.projectTeamMembers.bulkPut(snapshot.projectTeamMembers);
      if (snapshot.projectTaskTypes?.length) await this.db.projectTaskTypes.bulkPut(snapshot.projectTaskTypes);
      if (snapshot.projectNotes?.length) await this.db.projectNotes.bulkPut(snapshot.projectNotes);
      if (snapshot.crmContacts?.length) await this.db.crmContacts.bulkPut(snapshot.crmContacts);
      if (snapshot.crmCompanies?.length) await this.db.crmCompanies.bulkPut(snapshot.crmCompanies);
      if (snapshot.crmDeals?.length) await this.db.crmDeals.bulkPut(snapshot.crmDeals);
      if (snapshot.crmActivities?.length) await this.db.crmActivities.bulkPut(snapshot.crmActivities);
      if (snapshot.globalGoals?.length) await this.db.globalGoals.bulkPut(snapshot.globalGoals);
      if (snapshot.habits?.length) await this.db.habits.bulkPut(snapshot.habits);
      if (snapshot.habitTrackingRevisions?.length) await this.db.habitTrackingRevisions.bulkPut(snapshot.habitTrackingRevisions);
      if (snapshot.habitScheduleRevisions?.length) await this.db.habitScheduleRevisions.bulkPut(snapshot.habitScheduleRevisions);
      if (snapshot.habitEntries?.length) await this.db.habitEntries.bulkPut(snapshot.habitEntries);
      if (snapshot.habitExceptions?.length) await this.db.habitExceptions.bulkPut(snapshot.habitExceptions);
      if (snapshot.reviewCards?.length) await this.db.reviewCards.bulkPut(snapshot.reviewCards);
      if (snapshot.reviewLogs?.length) await this.db.reviewLogs.bulkPut(snapshot.reviewLogs);
      if (snapshot.reviewDecks?.length) await this.db.reviewDecks.bulkPut(snapshot.reviewDecks);
      if (snapshot.reviewMediaFiles?.length) await this.db.reviewMediaFiles.bulkPut(snapshot.reviewMediaFiles);
    });
  }

  close(): void {
    this.db.close();
  }
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
