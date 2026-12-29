export const TASK_VIEW_COLUMNS = [
  { id: "task", label: "Task" }, { id: "status", label: "Status" }, { id: "priority", label: "Priority" },
  { id: "type", label: "Type" }, { id: "project", label: "Project" }, { id: "assignees", label: "Assignees" },
  { id: "startAt", label: "Start date" }, { id: "dueAt", label: "Due date" }, { id: "tags", label: "Tags" }
];

export const DEFAULT_TASK_VIEW_CONFIG = Object.freeze({
  mode: "table", groupBy: "none", sortBy: "updated", sortDirection: "desc", statusId: "all", priority: "all",
  projectId: "all", typeId: "all", assigneeId: "all", tagId: "all", quickFilter: "all",
  columns: ["task", "status", "priority", "type", "project", "assignees", "startAt", "dueAt", "tags"], pageSize: 50
});

const MODES = new Set(["table", "cards", "compact", "grouped"]);
const GROUPS = new Set(["none", "status", "project", "priority", "type", "assignee", "due"]);
const SORTERS = new Set(["updated", "created", "title", "status", "priority", "type", "project", "assignees", "startAt", "dueAt", "tags"]);
const QUICK_FILTERS = new Set(["all", "overdue", "due-soon", "no-date", "unassigned", "no-project", "completed"]);
const VALID_COLUMNS = new Set(TASK_VIEW_COLUMNS.map((column) => column.id));

/**
 * Normalize an untrusted/older saved view configuration into the current task-table schema.
 * Invalid values fall back to defaults; unknown columns are dropped.
 */
export function normalizeTaskViewConfig(input) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const merged = { ...DEFAULT_TASK_VIEW_CONFIG, ...source };
  const rawColumns = Array.isArray(merged.columns) ? merged.columns.filter((column) => VALID_COLUMNS.has(column)) : [...DEFAULT_TASK_VIEW_CONFIG.columns];
  const uniqueColumns = [...new Set(rawColumns)];
  // Keep the Task column available so a user can always open a task from the table.
  const columns = uniqueColumns.includes("task") ? uniqueColumns : ["task", ...uniqueColumns];
  const pageSize = Number(merged.pageSize);
  return {
    ...DEFAULT_TASK_VIEW_CONFIG,
    ...merged,
    mode: MODES.has(merged.mode) ? merged.mode : "table",
    groupBy: GROUPS.has(merged.groupBy) ? merged.groupBy : "none",
    sortBy: SORTERS.has(merged.sortBy) ? merged.sortBy : "updated",
    sortDirection: merged.sortDirection === "asc" ? "asc" : "desc",
    quickFilter: QUICK_FILTERS.has(merged.quickFilter) ? merged.quickFilter : "all",
    columns: columns.length ? columns : [...DEFAULT_TASK_VIEW_CONFIG.columns],
    pageSize: [25, 50, 100].includes(pageSize) ? pageSize : 50,
    statusId: typeof merged.statusId === "string" ? merged.statusId : "all",
    priority: typeof merged.priority === "string" ? merged.priority : "all",
    projectId: typeof merged.projectId === "string" ? merged.projectId : "all",
    typeId: typeof merged.typeId === "string" ? merged.typeId : "all",
    assigneeId: typeof merged.assigneeId === "string" ? merged.assigneeId : "all",
    tagId: typeof merged.tagId === "string" ? merged.tagId : "all"
  };
}

export function countTaskViewFilters(config) {
  return [config.statusId !== "all", config.priority !== "all", config.projectId !== "all", config.typeId !== "all", config.assigneeId !== "all", config.tagId !== "all", config.quickFilter !== "all"].filter(Boolean).length;
}

export function compareNullableDates(left, right, direction = "asc") {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return (left - right) * (direction === "desc" ? -1 : 1);
}
