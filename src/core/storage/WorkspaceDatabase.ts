import Dexie, { type Table } from "dexie";
import { normalizeTaskIssueKeys } from "../../domain/tasks/task-issue-keys.mjs";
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
  ProjectCrmActivity,
  ProjectCrmRecord,
  ProjectFieldDefinition,
  ProjectGoal,
  ProjectMetric,
  ProjectMilestone,
  ProjectNote,
  ProjectTeamMember,
  ProjectTaskType,
  RecurrenceRule,
  SavedView,
  SyncChange,
  Tag,
  Task,
  TaskDependency,
  TaskFieldDefinition,
  TaskStatusDefinition,
  TaskTag,
  TaskSequence,
  TimeEntry
} from "../models/entities";

export class WorkspaceDatabase extends Dexie {
  tasks!: Table<Task, string>;
  projects!: Table<Project, string>;
  boards!: Table<Board, string>;
  tags!: Table<Tag, string>;
  taskTags!: Table<TaskTag, [string, string]>;
  dependencies!: Table<TaskDependency, [string, string]>;
  statuses!: Table<TaskStatusDefinition, string>;
  priorities!: Table<PriorityDefinition, number>;
  fieldDefinitions!: Table<TaskFieldDefinition, string>;
  timeEntries!: Table<TimeEntry, string>;
  recurrenceRules!: Table<RecurrenceRule, string>;
  savedViews!: Table<SavedView, string>;
  dashboards!: Table<Dashboard, string>;
  widgets!: Table<DashboardWidget, string>;
  projectGoals!: Table<ProjectGoal, string>;
  projectMilestones!: Table<ProjectMilestone, string>;
  projectCrmRecords!: Table<ProjectCrmRecord, string>;
  projectCrmActivities!: Table<ProjectCrmActivity, string>;
  crmContacts!: Table<CrmContact, string>;
  crmCompanies!: Table<CrmCompany, string>;
  crmDeals!: Table<CrmDeal, string>;
  crmActivities!: Table<CrmActivity, string>;
  globalGoals!: Table<GlobalGoal, string>;
  projectFields!: Table<ProjectFieldDefinition, string>;
  projectMetrics!: Table<ProjectMetric, string>;
  projectTeamMembers!: Table<ProjectTeamMember, string>;
  projectTaskTypes!: Table<ProjectTaskType, string>;
  projectNotes!: Table<ProjectNote, string>;
  activityLog!: Table<ActivityRecord, string>;
  syncChanges!: Table<SyncChange, string>;
  taskSequences!: Table<TaskSequence, string>;
  habits!: Table<Habit, string>;
  habitTrackingRevisions!: Table<HabitTrackingRevision, string>;
  habitScheduleRevisions!: Table<HabitScheduleRevision, string>;
  habitEntries!: Table<HabitEntry, string>;
  habitExceptions!: Table<HabitException, string>;
  reviewCards!: Table<ReviewCard, string>;
  reviewLogs!: Table<ReviewLog, string>;
  reviewDecks!: Table<ReviewDeck, string>;
  reviewMediaFiles!: Table<ReviewMediaFile, string>;

  constructor(databaseName: string) {
    super(databaseName);

    this.version(1).stores({
      tasks: "id, status, priority, projectId, dueAt, createdAt, updatedAt, archivedAt, [status+dueAt]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]"
    });

    // Additive migration: existing task records and the sync outbox remain untouched.
    this.version(2).stores({
      tasks: "id, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]"
    });

    // v3 adds independent Kanban board definitions without modifying existing tasks.
    this.version(3).stores({
      tasks: "id, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]"
    });

    // v4 adds project-space content while leaving existing tasks, projects and boards intact.
    this.version(4).stores({
      tasks: "id, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      projectGoals: "id, projectId, status, dueAt, updatedAt",
      projectMilestones: "id, projectId, status, dueAt, order",
      projectCrmRecords: "id, projectId, type, name, updatedAt",
      projectCrmActivities: "id, projectId, type, recordId, occurredAt",
      projectFields: "id, projectId, key, order",
      projectMetrics: "id, projectId, name, updatedAt",
      projectTeamMembers: "id, projectId, name, email, isLead",
      projectNotes: "id, projectId, title, updatedAt",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]"
    });


    // v5 adds project-specific task classifications without rewriting existing task or project rows.
    this.version(5).stores({
      tasks: "id, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      projectGoals: "id, projectId, status, dueAt, updatedAt",
      projectMilestones: "id, projectId, status, dueAt, order",
      projectCrmRecords: "id, projectId, type, name, updatedAt",
      projectCrmActivities: "id, projectId, type, recordId, occurredAt",
      projectFields: "id, projectId, key, order",
      projectMetrics: "id, projectId, name, updatedAt",
      projectTeamMembers: "id, projectId, name, email, isLead",
      projectTaskTypes: "id, projectId, name, order, createdAt",
      projectNotes: "id, projectId, title, updatedAt",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]"
    });

    // v6 adds permanent Linear-style task issue keys and a transactional sequence counter.
    // Existing tasks receive stable keys in creation order; their internal UUIDs remain unchanged.
    this.version(6).stores({
      tasks: "id, &issueKey, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      projectGoals: "id, projectId, status, dueAt, updatedAt",
      projectMilestones: "id, projectId, status, dueAt, order",
      projectCrmRecords: "id, projectId, type, name, updatedAt",
      projectCrmActivities: "id, projectId, type, recordId, occurredAt",
      projectFields: "id, projectId, key, order",
      projectMetrics: "id, projectId, name, updatedAt",
      projectTeamMembers: "id, projectId, name, email, isLead",
      projectTaskTypes: "id, projectId, name, order, createdAt",
      projectNotes: "id, projectId, title, updatedAt",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]",
      taskSequences: "id"
    }).upgrade(async (transaction) => {
      const taskTable = transaction.table("tasks");
      const tasks = await taskTable.toArray();
      const normalized = normalizeTaskIssueKeys(tasks);
      if (normalized.tasks.length) await taskTable.bulkPut(normalized.tasks);
      await transaction.table("taskSequences").put({ id: "tasks", prefix: "UVO", nextNumber: normalized.nextNumber });

      // Keep any pending task upserts aligned with their newly assigned permanent identifiers.
      const syncTable = transaction.table<SyncChange>("syncChanges");
      const pending = await syncTable.where("entityType").equals("task").toArray();
      const issueByTaskId = new Map(normalized.tasks.map((task) => [task.id, task.issueKey]));
      for (const change of pending) {
        if (change.operation !== "upsert" || !change.payload || typeof change.payload !== "object") continue;
        const issueKey = issueByTaskId.get(change.entityId);
        if (!issueKey) continue;
        await syncTable.put({ ...change, payload: { ...change.payload, issueKey } });
      }
    });

    // v7 introduces a workspace-wide CRM without rewriting project-local CRM records.
    this.version(7).stores({
      tasks: "id, &issueKey, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      projectGoals: "id, projectId, status, dueAt, updatedAt",
      projectMilestones: "id, projectId, status, dueAt, order",
      projectCrmRecords: "id, projectId, type, name, updatedAt",
      projectCrmActivities: "id, projectId, type, recordId, occurredAt",
      projectFields: "id, projectId, key, order",
      projectMetrics: "id, projectId, name, updatedAt",
      projectTeamMembers: "id, projectId, name, email, isLead",
      projectTaskTypes: "id, projectId, name, order, createdAt",
      projectNotes: "id, projectId, title, updatedAt",
      crmContacts: "id, name, email, companyId, lifecycleStage, updatedAt",
      crmCompanies: "id, name, domain, industry, updatedAt",
      crmDeals: "id, title, stage, companyId, contactId, projectId, expectedCloseAt, updatedAt",
      crmActivities: "id, type, contactId, companyId, dealId, projectId, taskId, occurredAt",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]",
      taskSequences: "id"
    });

    // v8 adds workspace-wide goals; existing project goals remain in projectGoals unchanged.
    this.version(8).stores({
      tasks: "id, &issueKey, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      projectGoals: "id, projectId, status, dueAt, updatedAt",
      projectMilestones: "id, projectId, status, dueAt, order",
      projectCrmRecords: "id, projectId, type, name, updatedAt",
      projectCrmActivities: "id, projectId, type, recordId, occurredAt",
      projectFields: "id, projectId, key, order",
      projectMetrics: "id, projectId, name, updatedAt",
      projectTeamMembers: "id, projectId, name, email, isLead",
      projectTaskTypes: "id, projectId, name, order, createdAt",
      projectNotes: "id, projectId, title, updatedAt",
      crmContacts: "id, name, email, companyId, lifecycleStage, updatedAt",
      crmCompanies: "id, name, domain, industry, updatedAt",
      crmDeals: "id, title, stage, companyId, contactId, projectId, expectedCloseAt, updatedAt",
      crmActivities: "id, type, contactId, companyId, dealId, projectId, taskId, occurredAt",
      globalGoals: "id, status, priority, dueAt, updatedAt",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]",
      taskSequences: "id"
    });

    // v9 adds first-class Habits records without rewriting existing workspace data.
        this.version(9).stores({
      tasks: "id, &issueKey, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      projectGoals: "id, projectId, status, dueAt, updatedAt",
      projectMilestones: "id, projectId, status, dueAt, order",
      projectCrmRecords: "id, projectId, type, name, updatedAt",
      projectCrmActivities: "id, projectId, type, recordId, occurredAt",
      projectFields: "id, projectId, key, order",
      projectMetrics: "id, projectId, name, updatedAt",
      projectTeamMembers: "id, projectId, name, email, isLead",
      projectTaskTypes: "id, projectId, name, order, createdAt",
      projectNotes: "id, projectId, title, updatedAt",
      crmContacts: "id, name, email, companyId, lifecycleStage, updatedAt",
      crmCompanies: "id, name, domain, industry, updatedAt",
      crmDeals: "id, title, stage, companyId, contactId, projectId, expectedCloseAt, updatedAt",
      crmActivities: "id, type, contactId, companyId, dealId, projectId, taskId, occurredAt",
      globalGoals: "id, status, priority, dueAt, updatedAt",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]",
      taskSequences: "id",
      habits: "id, status, category, order, updatedAt",
      habitTrackingRevisions: "id, habitId, effectiveFrom",
      habitScheduleRevisions: "id, habitId, effectiveFrom",
      habitEntries: "id, habitId, localDate, trackingRevisionId, recordedAt, [habitId+localDate]",
      habitExceptions: "id, habitId, startDate, endDate, [habitId+startDate]"
    });

    // v10 adds local-first Review cards and immutable review history.
    this.version(10).stores({tasks: "id, &issueKey, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      projectGoals: "id, projectId, status, dueAt, updatedAt",
      projectMilestones: "id, projectId, status, dueAt, order",
      projectCrmRecords: "id, projectId, type, name, updatedAt",
      projectCrmActivities: "id, projectId, type, recordId, occurredAt",
      projectFields: "id, projectId, key, order",
      projectMetrics: "id, projectId, name, updatedAt",
      projectTeamMembers: "id, projectId, name, email, isLead",
      projectTaskTypes: "id, projectId, name, order, createdAt",
      projectNotes: "id, projectId, title, updatedAt",
      crmContacts: "id, name, email, companyId, lifecycleStage, updatedAt",
      crmCompanies: "id, name, domain, industry, updatedAt",
      crmDeals: "id, title, stage, companyId, contactId, projectId, expectedCloseAt, updatedAt",
      crmActivities: "id, type, contactId, companyId, dealId, projectId, taskId, occurredAt",
      globalGoals: "id, status, priority, dueAt, updatedAt",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]",
      taskSequences: "id",
      habits: "id, status, category, order, updatedAt",
      habitTrackingRevisions: "id, habitId, effectiveFrom",
      habitScheduleRevisions: "id, habitId, effectiveFrom",
      habitEntries: "id, habitId, localDate, trackingRevisionId, recordedAt, [habitId+localDate]",
      habitExceptions: "id, habitId, startDate, endDate, [habitId+startDate]",
      reviewCards: "id, state, dueAt, sourcePath, projectId, createdAt, updatedAt",
      reviewLogs: "id, cardId, reviewedAt, rating"
    });

    // v11 adds source-preserving Anki deck imports and their local media index.
    this.version(11).stores({tasks: "id, &issueKey, status, priority, projectId, parentId, dueAt, startAt, createdAt, updatedAt, archivedAt, [status+dueAt], [parentId+order]",
      projects: "id, name, status, dueAt, createdAt, updatedAt, archivedAt",
      boards: "id, name, updatedAt",
      tags: "id, name",
      taskTags: "[taskId+tagId], taskId, tagId",
      dependencies: "[taskId+dependsOnTaskId], taskId, dependsOnTaskId",
      statuses: "id, order, isCompleted",
      priorities: "level, order",
      fieldDefinitions: "id, key, name, order",
      timeEntries: "id, taskId, startedAt, endedAt",
      recurrenceRules: "id, taskId, frequency",
      savedViews: "id, name, module, updatedAt",
      dashboards: "id, name, updatedAt",
      widgets: "id, dashboardId, type, order",
      projectGoals: "id, projectId, status, dueAt, updatedAt",
      projectMilestones: "id, projectId, status, dueAt, order",
      projectCrmRecords: "id, projectId, type, name, updatedAt",
      projectCrmActivities: "id, projectId, type, recordId, occurredAt",
      projectFields: "id, projectId, key, order",
      projectMetrics: "id, projectId, name, updatedAt",
      projectTeamMembers: "id, projectId, name, email, isLead",
      projectTaskTypes: "id, projectId, name, order, createdAt",
      projectNotes: "id, projectId, title, updatedAt",
      crmContacts: "id, name, email, companyId, lifecycleStage, updatedAt",
      crmCompanies: "id, name, domain, industry, updatedAt",
      crmDeals: "id, title, stage, companyId, contactId, projectId, expectedCloseAt, updatedAt",
      crmActivities: "id, type, contactId, companyId, dealId, projectId, taskId, occurredAt",
      globalGoals: "id, status, priority, dueAt, updatedAt",
      activityLog: "id, entityType, entityId, action, timestamp",
      syncChanges: "id, entityType, entityId, operation, localUpdatedAt, syncStatus, [syncStatus+localUpdatedAt]",
      taskSequences: "id",
      habits: "id, status, category, order, updatedAt",
      habitTrackingRevisions: "id, habitId, effectiveFrom",
      habitScheduleRevisions: "id, habitId, effectiveFrom",
      habitEntries: "id, habitId, localDate, trackingRevisionId, recordedAt, [habitId+localDate]",
      habitExceptions: "id, habitId, startDate, endDate, [habitId+startDate]",
      reviewCards: "id, state, dueAt, sourcePath, projectId, sourceKey, sourceDeckId, createdAt, updatedAt",
      reviewLogs: "id, cardId, reviewedAt, rating",
      reviewDecks: "id, name, sourceFingerprint, importedAt, updatedAt",
      reviewMediaFiles: "id, deckId, originalName, vaultPath, mimeType"
    });
  }
}
