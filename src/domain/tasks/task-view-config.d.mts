export type TaskViewMode = "table" | "cards" | "compact" | "grouped";
export type TaskGroupBy = "none" | "status" | "project" | "priority" | "type" | "assignee" | "due";
export type TaskSortBy = "updated" | "created" | "title" | "status" | "priority" | "type" | "project" | "assignees" | "startAt" | "dueAt" | "tags";
export type TaskQuickFilter = "all" | "overdue" | "due-soon" | "no-date" | "unassigned" | "no-project" | "completed";
export type TaskColumnId = "task" | "status" | "priority" | "type" | "project" | "assignees" | "startAt" | "dueAt" | "tags";
export interface TaskViewConfig {
  mode: TaskViewMode;
  groupBy: TaskGroupBy;
  sortBy: TaskSortBy;
  sortDirection: "asc" | "desc";
  statusId: string;
  priority: string;
  projectId: string;
  typeId: string;
  assigneeId: string;
  tagId: string;
  quickFilter: TaskQuickFilter;
  columns: TaskColumnId[];
  pageSize: number;
}
export const TASK_VIEW_COLUMNS: Array<{ id: TaskColumnId; label: string }>;
export const DEFAULT_TASK_VIEW_CONFIG: TaskViewConfig;
export function normalizeTaskViewConfig(input: unknown): TaskViewConfig;
export function countTaskViewFilters(config: TaskViewConfig): number;

export function compareNullableDates(left: number | null, right: number | null, direction?: "asc" | "desc"): number;
