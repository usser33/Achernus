import type {
  PriorityDefinition,
  Tag,
  Task,
  TaskDependency,
  TaskFieldDefinition,
  TaskFieldType,
  TaskPriority,
  TaskStatus,
  TaskStatusDefinition,
  TaskTag,
  RecurrenceRule,
  SavedView
} from "../../core/models/entities";
import { DEFAULT_PRIORITIES, DEFAULT_STATUSES } from "../../core/models/entities";
import { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { isWithinRecurrenceEndDate, nextOccurrence, shiftTimestampToCalendarDay } from "./scheduling.mjs";
import { validateDependencySelection, validateParentLink, validateTaskSchedule } from "./validation.mjs";
import { normalizeTaskRecord } from "./task-record.mjs";
import { ActivityHistoryService } from "../activity/ActivityHistoryService";

export interface CreateTaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueAt?: number | null;
  startAt?: number | null;
  estimatedMinutes?: number | null;
  parentId?: string | null;
  projectId?: string | null;
  taskTypeId?: string | null;
  assigneeIds?: string[];
}

export type UpdateTaskInput = Partial<Pick<Task,
  "title" | "description" | "status" | "priority" | "projectId" | "parentId" |
  "dueAt" | "startAt" | "estimatedMinutes" | "customFields" | "archivedAt" | "taskTypeId" | "assigneeIds"
>>;

export class TaskService {
  private readonly recurrenceGenerationInFlight = new Set<string>();
  private readonly activity: ActivityHistoryService;
  constructor(
    private readonly persistence: PersistenceAdapter,
    private readonly events: EventBus,
    activity?: ActivityHistoryService
  ) {
    this.activity = activity ?? new ActivityHistoryService(persistence);
  }

  async initialize(): Promise<void> {
    const statuses = await this.persistence.listStatuses();
    if (!statuses.length) {
      for (const status of DEFAULT_STATUSES) await this.persistence.saveStatus(status);
    }
    const priorities = await this.persistence.listPriorities();
    if (!priorities.length) {
      for (const priority of DEFAULT_PRIORITIES) await this.persistence.savePriority(priority);
    }
  }

  listTasks(): Promise<Task[]> { return this.persistence.listTasks(); }
  listStatuses(): Promise<TaskStatusDefinition[]> { return this.persistence.listStatuses(); }
  listPriorities(): Promise<PriorityDefinition[]> { return this.persistence.listPriorities(); }
  listFieldDefinitions(): Promise<TaskFieldDefinition[]> { return this.persistence.listFieldDefinitions(); }
  listTags(): Promise<Tag[]> { return this.persistence.listTags(); }
  listTaskTagIds(taskId: string): Promise<string[]> { return this.persistence.listTaskTagIds(taskId); }
  listAllTaskTags(): Promise<TaskTag[]> { return this.persistence.listAllTaskTags(); }
  listTaskDependencies(taskId: string): Promise<TaskDependency[]> { return this.persistence.listTaskDependencies(taskId); }
  listSavedViews(module: string): Promise<SavedView[]> { return this.persistence.listSavedViews(module); }

  async saveSavedView(view: SavedView): Promise<void> {
    const name = view.name.trim();
    if (!name) throw new Error("A saved view needs a name.");
    const existing = (await this.persistence.listSavedViews(view.module)).find((item) => item.id !== view.id && item.name.toLowerCase() === name.toLowerCase());
    if (existing) throw new Error("A saved view with this name already exists.");
    await this.persistence.saveSavedView({ ...view, name, updatedAt: Date.now() });
    await this.activity.record("system", view.id, "saved-view.saved", { name, module: view.module });
    this.events.emit({ type: "tasks.changed", taskId: view.id });
  }

  async deleteSavedView(id: string): Promise<void> {
    await this.persistence.deleteSavedView(id);
    await this.activity.record("system", id, "saved-view.deleted");
    this.events.emit({ type: "tasks.changed", taskId: id });
  }

  subscribe(listener: () => void): () => void {
    return this.events.subscribe(() => listener());
  }

  notifyWorkspaceRestored(): void {
    this.events.emit({ type: "workspace.restored" });
  }

  async createTask(input: CreateTaskInput): Promise<Task> {
    const title = input.title.trim();
    if (!title) throw new Error("A task needs a title.");
    const projectId = input.projectId ?? (input.parentId ? (await this.persistence.getTask(input.parentId))?.projectId : null) ?? null;
    const startAt = input.startAt ?? null;
    const dueAt = input.dueAt ?? null;
    const estimatedMinutes = input.estimatedMinutes ?? null;
    validateTaskSchedule(startAt, dueAt, estimatedMinutes);
    if (input.parentId) {
      const allTasks = await this.persistence.listTasks();
      validateParentLink(null, input.parentId, projectId, allTasks);
    }
    if (projectId && !(await this.persistence.getProject(projectId))) {
      throw new Error("The selected project no longer exists.");
    }
    const assigneeIds = Array.from(new Set((input.assigneeIds ?? []).filter(Boolean)));
    const taskTypeId = input.taskTypeId ?? null;
    if ((assigneeIds.length || (taskTypeId && !taskTypeId.startsWith("builtin-"))) && !projectId) {
      throw new Error("Project task types and assignees must belong to a project.");
    }
    if (projectId && (assigneeIds.length || (taskTypeId && !taskTypeId.startsWith("builtin-")))) {
      const projectData = await this.persistence.getProjectWorkspaceData(projectId);
      const memberIds = new Set(projectData.teamMembers.map((member) => member.id));
      if (assigneeIds.some((id) => !memberIds.has(id))) throw new Error("One or more assignees are not members of this project.");
      if (taskTypeId && !taskTypeId.startsWith("builtin-") && !projectData.taskTypes.some((item) => item.id === taskTypeId)) {
        throw new Error("The selected task type does not belong to this project.");
      }
    }

    const now = Date.now();
    const task: Task = {
      id: createId(), title, description: input.description?.trim() ?? "",
      status: input.status ?? "todo", priority: input.priority ?? 1,
      projectId, parentId: input.parentId ?? null,
      dueAt, startAt, completedAt: null,
      estimatedMinutes, actualMinutes: 0, customFields: {},
      taskTypeId, assigneeIds,
      order: now, createdAt: now, updatedAt: now, archivedAt: null
    };
    const savedTask = await this.persistence.saveTask(task);
    await this.activity.record("task", savedTask.id, "task.created", { title: savedTask.title, issueKey: savedTask.issueKey, status: savedTask.status, projectId: savedTask.projectId });
    this.events.emit({ type: "tasks.changed", taskId: savedTask.id });
    return savedTask;
  }

  async updateTask(id: string, input: UpdateTaskInput): Promise<Task> {
    const storedCurrent = await this.persistence.getTask(id);
    if (!storedCurrent) throw new Error("This task no longer exists.");
    const current = normalizeTaskRecord(storedCurrent);
    const title = input.title === undefined ? current.title : input.title.trim();
    if (!title) throw new Error("A task needs a title.");

    if (input.projectId && !(await this.persistence.getProject(input.projectId))) {
      throw new Error("The selected project no longer exists.");
    }
    const nextProjectId = input.projectId === undefined ? (current.projectId ?? null) : input.projectId;
    const nextAssigneeIds = input.assigneeIds === undefined
      ? (input.projectId !== undefined && input.projectId !== current.projectId ? [] : (current.assigneeIds ?? []))
      : Array.from(new Set(input.assigneeIds.filter(Boolean)));
    const nextTaskTypeId = input.taskTypeId === undefined
      ? (input.projectId !== undefined && input.projectId !== current.projectId ? null : (current.taskTypeId ?? null))
      : input.taskTypeId;
    if ((nextAssigneeIds.length || (nextTaskTypeId && !nextTaskTypeId.startsWith("builtin-"))) && !nextProjectId) {
      throw new Error("Project task types and assignees must belong to a project.");
    }
    if (nextProjectId && (nextAssigneeIds.length || (nextTaskTypeId && !nextTaskTypeId.startsWith("builtin-")))) {
      const projectData = await this.persistence.getProjectWorkspaceData(nextProjectId);
      const memberIds = new Set(projectData.teamMembers.map((member) => member.id));
      if (nextAssigneeIds.some((id) => !memberIds.has(id))) throw new Error("One or more assignees are not members of this project.");
      if (nextTaskTypeId && !nextTaskTypeId.startsWith("builtin-") && !projectData.taskTypes.some((item) => item.id === nextTaskTypeId)) {
        throw new Error("The selected task type does not belong to this project.");
      }
    }
    const nextStatus = input.status ?? current.status;
    const nextStartAt = input.startAt === undefined ? (current.startAt ?? null) : input.startAt;
    const nextDueAt = input.dueAt === undefined ? (current.dueAt ?? null) : input.dueAt;
    const nextEstimate = input.estimatedMinutes === undefined ? (current.estimatedMinutes ?? null) : input.estimatedMinutes;
    validateTaskSchedule(nextStartAt, nextDueAt, nextEstimate);
    const nextParentId = input.parentId === undefined ? (current.parentId ?? null) : input.parentId;
    if (nextParentId !== null) {
      const allTasks = await this.persistence.listTasks();
      validateParentLink(id, nextParentId, nextProjectId, allTasks);
    }
    const statuses = await this.persistence.listStatuses();
    const statusDefinition = statuses.find((status) => status.id === nextStatus);
    const isCompleted = statusDefinition?.isCompleted ?? nextStatus === "done";
    const updated: Task = {
      ...current,
      ...input,
      title,
      description: input.description === undefined ? current.description : input.description.trim(),
      startAt: nextStartAt, dueAt: nextDueAt, estimatedMinutes: nextEstimate, parentId: nextParentId,
      customFields: input.customFields === undefined ? current.customFields : { ...input.customFields },
      projectId: nextProjectId,
      taskTypeId: nextTaskTypeId,
      assigneeIds: nextAssigneeIds,
      completedAt: isCompleted ? (current.completedAt ?? Date.now()) : null,
      updatedAt: Date.now()
    };
    const savedTask = await this.persistence.saveTask(updated);
    const changedFields = changedTaskFields(current, savedTask);
    if (changedFields.length) {
      const action = current.archivedAt !== savedTask.archivedAt
        ? (savedTask.archivedAt === null ? "task.restored" : "task.archived")
        : current.status !== savedTask.status ? "task.status-changed" : "task.updated";
      await this.activity.record("task", id, action, {
        title: savedTask.title,
        issueKey: savedTask.issueKey,
        changedFields,
        previousStatus: current.status,
        status: savedTask.status,
        previousProjectId: current.projectId,
        projectId: savedTask.projectId
      });
    }
    this.events.emit({ type: "tasks.changed", taskId: id });
    return savedTask;
  }

  async setTaskStatus(id: string, status: TaskStatus): Promise<void> {
    const storedCurrent = await this.persistence.getTask(id);
    if (!storedCurrent) throw new Error("This task no longer exists.");
    const current = normalizeTaskRecord(storedCurrent);
    const statusDefinitions = await this.persistence.listStatuses();
    const wasCompleted = statusDefinitions.some((item) => item.id === current.status && item.isCompleted);
    const willBeCompleted = statusDefinitions.some((item) => item.id === status && item.isCompleted);
    await this.updateTask(id, { status });
    if (!wasCompleted && willBeCompleted) await this.createNextRecurrence(current);
  }

  async getRecurrenceRule(taskId: string): Promise<RecurrenceRule | undefined> {
    return this.persistence.getRecurrenceRuleForTask(taskId);
  }

  async setRecurrenceRule(taskId: string, frequency: RecurrenceRule["frequency"], interval: number, endsAt: number | null): Promise<RecurrenceRule> {
    const task = await this.persistence.getTask(taskId);
    if (!task) throw new Error("This task no longer exists.");
    const normalizedInterval = Number.isFinite(interval) ? Math.max(1, Math.min(365, Math.floor(interval || 1))) : 1;
    const current = await this.persistence.getRecurrenceRuleForTask(taskId);
    const anchorDate = new Date(task.dueAt ?? task.startAt ?? Date.now());
    const rule: RecurrenceRule = {
      id: current?.id ?? createId(), taskId, frequency, interval: normalizedInterval, endsAt,
      anchorDay: current?.anchorDay ?? anchorDate.getDate(),
      anchorMonth: current?.anchorMonth ?? anchorDate.getMonth()
    };
    await this.persistence.saveRecurrenceRule(rule);
    await this.activity.record("task", taskId, current ? "task.recurrence-updated" : "task.recurrence-created", { frequency, interval: normalizedInterval, endsAt });
    this.events.emit({ type: "tasks.changed", taskId });
    return rule;
  }

  async deleteRecurrenceRule(taskId: string): Promise<void> {
    await this.persistence.deleteRecurrenceRuleForTask(taskId);
    await this.activity.record("task", taskId, "task.recurrence-removed");
    this.events.emit({ type: "tasks.changed", taskId });
  }

  private async createNextRecurrence(completedTask: Task): Promise<void> {
    // A UI double-click or two concurrent event handlers must not create two occurrences.
    if (this.recurrenceGenerationInFlight.has(completedTask.id)) return;
    this.recurrenceGenerationInFlight.add(completedTask.id);
    try {
      const rule = await this.persistence.getRecurrenceRuleForTask(completedTask.id);
      if (!rule) return;

      const anchor = completedTask.dueAt ?? completedTask.startAt ?? Date.now();
      const nextAt = nextOccurrence(anchor, rule.frequency, rule.interval, rule.anchorDay, rule.anchorMonth);
      if (!isWithinRecurrenceEndDate(nextAt, rule.endsAt)) {
        await this.persistence.deleteRecurrenceRuleForTask(completedTask.id);
        return;
      }

      const statuses = await this.persistence.listStatuses();
      const nextStatus = statuses.find((item) => item.id === "todo" && !item.isCompleted)?.id
        ?? statuses.find((item) => item.id !== "inbox" && !item.isCompleted)?.id
        ?? statuses.find((item) => !item.isCompleted)?.id
        ?? "todo";
      const anchorDate = new Date(anchor);
      const nextAnchorDate = new Date(nextAt);
      const now = Date.now();
      const nextTask: Task = {
        ...completedTask,
        id: createId(),
        status: nextStatus,
        // Shift each boundary by local calendar days independently. Adding one elapsed-ms delta
        // can alter wall-clock times for multi-day tasks that cross a DST transition.
        startAt: completedTask.startAt === null ? null : shiftTimestampToCalendarDay(completedTask.startAt, anchorDate, nextAnchorDate),
        dueAt: completedTask.dueAt === null ? (completedTask.startAt === null ? nextAt : null) : shiftTimestampToCalendarDay(completedTask.dueAt, anchorDate, nextAnchorDate),
        completedAt: null,
        actualMinutes: 0,
        order: now,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
        customFields: { ...completedTask.customFields },
        assigneeIds: [...(completedTask.assigneeIds ?? [])]
      };

      // Tag links live in their own collection, so explicitly carry them to the next occurrence.
      const tagIds = await this.persistence.listTaskTagIds(completedTask.id);
      const savedNextTask = await this.persistence.saveTask(nextTask);
      if (tagIds.length) await this.persistence.setTaskTags(savedNextTask.id, tagIds);
      await this.persistence.saveRecurrenceRule({ ...rule, taskId: savedNextTask.id });
      await this.activity.record("task", savedNextTask.id, "task.created", { title: savedNextTask.title, issueKey: savedNextTask.issueKey, status: savedNextTask.status, source: "recurrence", recurringFromTaskId: completedTask.id });
      this.events.emit({ type: "tasks.changed", taskId: savedNextTask.id });
    } finally {
      this.recurrenceGenerationInFlight.delete(completedTask.id);
    }
  }

  async deleteTask(id: string): Promise<void> {
    const task = await this.persistence.getTask(id);
    if (!task) return;
    await this.persistence.deleteTask(id);
    await this.activity.record("task", id, "task.deleted", { title: task.title, projectId: task.projectId, previousStatus: task.status });
    this.events.emit({ type: "tasks.deleted", taskId: id });
  }

  async createTag(name: string, color = "#827aff"): Promise<Tag> {
    const normalized = name.trim();
    if (!normalized) throw new Error("A tag needs a name.");
    const existing = (await this.persistence.listTags()).find((tag) => tag.name.toLowerCase() === normalized.toLowerCase());
    if (existing) return existing;
    const tag: Tag = { id: createId(), name: normalized, color, createdAt: Date.now() };
    await this.persistence.saveTag(tag);
    await this.activity.record("system", tag.id, "tag.created", { name: tag.name });
    return tag;
  }

  async setTaskTags(taskId: string, tagIds: string[]): Promise<void> {
    if (!(await this.persistence.getTask(taskId))) throw new Error("This task no longer exists.");
    const previousTagIds = await this.persistence.listTaskTagIds(taskId);
    await this.persistence.setTaskTags(taskId, tagIds);
    await this.activity.record("task", taskId, "task.tags-updated", { previousTagIds, tagIds: Array.from(new Set(tagIds)) });
    this.events.emit({ type: "tasks.changed", taskId });
  }

  async validateTaskDependencies(taskId: string, dependsOnTaskIds: string[]): Promise<string[]> {
    const task = await this.persistence.getTask(taskId);
    if (!task) throw new Error("This task no longer exists.");
    const allTasks = await this.persistence.listTasks();
    const taskIds = new Set(allTasks.map((item) => item.id));
    const allEdges = await this.persistence.listAllDependencies();
    return validateDependencySelection(taskId, dependsOnTaskIds, taskIds, allEdges);
  }

  async setTaskDependencies(taskId: string, dependsOnTaskIds: string[]): Promise<void> {
    const uniqueIds = await this.validateTaskDependencies(taskId, dependsOnTaskIds);
    const now = Date.now();
    const previous = await this.persistence.listTaskDependencies(taskId);
    await this.persistence.replaceTaskDependencies(taskId, uniqueIds.map((dependsOnTaskId) => ({
      taskId, dependsOnTaskId, relationType: "depends-on" as const, createdAt: now
    })));
    await this.activity.record("task", taskId, "task.dependencies-updated", { previousDependencies: previous.map((item) => item.dependsOnTaskId), dependencies: uniqueIds });
    this.events.emit({ type: "tasks.changed", taskId });
  }

  async createStatus(label: string, isCompleted = false): Promise<TaskStatusDefinition> {
    const normalized = label.trim();
    if (!normalized) throw new Error("A status needs a name.");
    const existing = (await this.persistence.listStatuses()).find((status) => status.label.toLowerCase() === normalized.toLowerCase());
    if (existing) return existing;
    const statuses = await this.persistence.listStatuses();
    const status: TaskStatusDefinition = {
      id: `custom-${slugify(normalized)}-${createId().slice(0, 6)}`,
      label: normalized, color: "#827aff", order: statuses.length,
      isCompleted, isDefault: false
    };
    await this.persistence.saveStatus(status);
    this.events.emit({ type: "workspace.metadata.changed" });
    return status;
  }

  async updatePriorityDefinition(level: number, label: string, color: string): Promise<void> {
    const current = (await this.persistence.listPriorities()).find((item) => item.level === level);
    if (!current) throw new Error("Priority definition not found.");
    const normalized = label.trim();
    if (!normalized) throw new Error("A priority needs a label.");
    await this.persistence.savePriority({ ...current, label: normalized, color });
    this.events.emit({ type: "workspace.metadata.changed" });
  }

  async createFieldDefinition(name: string, type: TaskFieldType): Promise<TaskFieldDefinition> {
    const normalized = name.trim();
    if (!normalized) throw new Error("A property needs a name.");
    const definitions = await this.persistence.listFieldDefinitions();
    if (definitions.some((field) => field.name.toLowerCase() === normalized.toLowerCase())) {
      throw new Error("A property with this name already exists.");
    }
    const keyBase = slugify(normalized) || "property";
    const key = `${keyBase}_${createId().slice(0, 5)}`;
    const field: TaskFieldDefinition = {
      id: createId(), key, name: normalized, type, order: definitions.length, createdAt: Date.now()
    };
    await this.persistence.saveFieldDefinition(field);
    this.events.emit({ type: "workspace.metadata.changed" });
    return field;
  }
  async deleteFieldDefinition(id: string): Promise<void> {
    await this.persistence.deleteFieldDefinition(id);
    this.events.emit({ type: "workspace.metadata.changed" });
  }
}

function slugify(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function changedTaskFields(before: Task, after: Task): string[] {
  const keys: Array<keyof Task> = [
    "title", "description", "status", "priority", "projectId", "parentId", "dueAt", "startAt",
    "estimatedMinutes", "customFields", "archivedAt", "taskTypeId", "assigneeIds"
  ];
  return keys.filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)).map(String);
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
