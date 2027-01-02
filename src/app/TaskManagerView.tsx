import React, { useEffect, useMemo, useState } from "react";
import { TaskActivityHeatmap } from "./TaskActivityHeatmap";
import type {
  PriorityDefinition, Project, ProjectTeamMember, ProjectTaskType, SavedView, Tag, Task,
  TaskStatusDefinition, TaskTag
} from "../core/models/entities";
import { ProjectWorkspaceService } from "../domain/projects/ProjectWorkspaceService";
import { TaskService } from "../domain/tasks/TaskService";
import { TASK_VIEW_COLUMNS, DEFAULT_TASK_VIEW_CONFIG, normalizeTaskViewConfig, countTaskViewFilters } from "../domain/tasks/task-view-config.mjs";
import type { TaskColumnId, TaskGroupBy, TaskSortBy, TaskQuickFilter, TaskViewConfig } from "../domain/tasks/task-view-config.mjs";
import { compareNullableDates } from "../domain/tasks/task-view-config.mjs";
import { dateInputToTimestamp } from "../domain/tasks/task-date-input.mjs";

const BUILTIN_TYPES = [
  { id: "builtin-task", name: "Task", color: "#8292ad" },
  { id: "builtin-brief", name: "Brief", color: "#70a9e8" },
  { id: "builtin-deliverable", name: "Deliverable", color: "#60c7a0" },
  { id: "builtin-bug", name: "Bug", color: "#e47782" },
  { id: "builtin-research", name: "Research", color: "#b39aff" }
];
const COLUMNS = TASK_VIEW_COLUMNS;
type ColumnId = TaskColumnId;
type GroupBy = TaskGroupBy;
type SortBy = TaskSortBy;
type QuickFilter = TaskQuickFilter;
type ViewConfig = TaskViewConfig;
interface Props {
  title: string; subtitle: string; tasks: Task[]; projects: Project[]; tags: Tag[]; taskTagLinks: TaskTag[];
  completedStatusIds: Set<string>; statuses: TaskStatusDefinition[]; priorities: PriorityDefinition[];
  projectWorkspaceService: ProjectWorkspaceService; taskService: TaskService; loading: boolean;
  onToggle: (task: Task) => void; onSelect: (id: string) => void; onCreate: () => void; onRefresh: () => Promise<void>;
}
const DEFAULT_CONFIG: ViewConfig = DEFAULT_TASK_VIEW_CONFIG;

export function TaskManagerView(props: Props) {
  const { title, subtitle, tasks, projects, tags, taskTagLinks, completedStatusIds, statuses, priorities,
    projectWorkspaceService, taskService, loading, onToggle, onSelect, onCreate, onRefresh } = props;
  const [config, setConfig] = useState<ViewConfig>(DEFAULT_CONFIG);
  const [showFilters, setShowFilters] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [activeSavedViewId, setActiveSavedViewId] = useState("default");
  const [saveName, setSaveName] = useState("");
  const [showSaveField, setShowSaveField] = useState(false);
  const [workspaceByProject, setWorkspaceByProject] = useState<Record<string, { members: ProjectTeamMember[]; taskTypes: ProjectTaskType[] }>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    taskService.listSavedViews("tasks").then((views) => { if (active) setSavedViews(views); }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load saved views."); });
    return () => { active = false; };
  }, [taskService]);

  useEffect(() => {
    let active = true;
    const projectIds = Array.from(new Set(tasks.map((task) => task.projectId).filter((id): id is string => Boolean(id))));
    const loadProjectSummaries = async () => {
      const entries: Array<readonly [string, { members: ProjectTeamMember[]; taskTypes: ProjectTaskType[] }]> = await Promise.all(projectIds.map(async (id) => {
        try {
          const data = await projectWorkspaceService.load(id);
          return [id, { members: data.teamMembers, taskTypes: data.taskTypes }] as const;
        } catch {
          return [id, { members: [], taskTypes: [] }] as const;
        }
      }));
      const next: Record<string, { members: ProjectTeamMember[]; taskTypes: ProjectTaskType[] }> = {};
      for (const [id, summary] of entries) next[id] = summary;
      if (active) setWorkspaceByProject(next);
    };
    void loadProjectSummaries().catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load project workspace details.");
    });
    return () => { active = false; };
  }, [tasks, projectWorkspaceService]);

  const allTypes = useMemo(() => {
    const custom: Array<ProjectTaskType & { projectName: string }> = [];
    for (const project of projects) for (const type of workspaceByProject[project.id]?.taskTypes ?? []) custom.push({ ...type, projectName: project.name });
    return custom;
  }, [projects, workspaceByProject]);
  const memberLookup = useMemo(() => {
    const map = new Map<string, ProjectTeamMember>();
    for (const group of Object.values(workspaceByProject)) for (const member of group.members) map.set(member.id, member);
    return map;
  }, [workspaceByProject]);
  const tagLookup = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);
  const linksByTask = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of taskTagLinks) map.set(link.taskId, [...(map.get(link.taskId) ?? []), link.tagId]);
    return map;
  }, [taskTagLinks]);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const todayStart = useMemo(() => { const date = new Date(clock); date.setHours(0, 0, 0, 0); return date.getTime(); }, [clock]);
  const tomorrowStart = useMemo(() => { const date = new Date(todayStart); date.setDate(date.getDate() + 1); return date.getTime(); }, [todayStart]);
  const nextWeek = useMemo(() => { const date = new Date(todayStart); date.setDate(date.getDate() + 7); return date.getTime(); }, [todayStart]);

  const filtered = useMemo(() => {
    let rows = tasks.filter((task) => task.archivedAt === null);
    if (config.statusId !== "all") rows = rows.filter((task) => task.status === config.statusId);
    if (config.priority !== "all") rows = rows.filter((task) => String(task.priority) === config.priority);
    if (config.projectId === "none") rows = rows.filter((task) => !task.projectId);
    else if (config.projectId !== "all") rows = rows.filter((task) => task.projectId === config.projectId);
    if (config.typeId !== "all") rows = rows.filter((task) => (task.taskTypeId ?? "builtin-task") === config.typeId);
    if (config.assigneeId === "unassigned") rows = rows.filter((task) => !(task.assigneeIds ?? []).length);
    else if (config.assigneeId !== "all") rows = rows.filter((task) => (task.assigneeIds ?? []).includes(config.assigneeId));
    if (config.tagId !== "all") rows = rows.filter((task) => (linksByTask.get(task.id) ?? []).includes(config.tagId));
    if (config.quickFilter === "overdue") rows = rows.filter((task) => !completedStatusIds.has(task.status) && task.status !== "cancelled" && task.dueAt !== null && task.dueAt < todayStart);
    if (config.quickFilter === "due-soon") rows = rows.filter((task) => !completedStatusIds.has(task.status) && task.dueAt !== null && task.dueAt >= todayStart && task.dueAt < nextWeek);
    if (config.quickFilter === "no-date") rows = rows.filter((task) => task.startAt === null && task.dueAt === null);
    if (config.quickFilter === "unassigned") rows = rows.filter((task) => !(task.assigneeIds ?? []).length);
    if (config.quickFilter === "no-project") rows = rows.filter((task) => !task.projectId);
    if (config.quickFilter === "completed") rows = rows.filter((task) => completedStatusIds.has(task.status));
    const direction = config.sortDirection === "asc" ? 1 : -1;
    return rows.sort((a, b) => {
      let comparison = 0;
      if (config.sortBy === "title") comparison = a.title.localeCompare(b.title);
      else if (config.sortBy === "priority") comparison = a.priority - b.priority;
      else if (config.sortBy === "created") comparison = a.createdAt - b.createdAt;
      else if (config.sortBy === "status") comparison = (statuses.find((item) => item.id === a.status)?.label ?? a.status).localeCompare(statuses.find((item) => item.id === b.status)?.label ?? b.status);
      else if (config.sortBy === "type") comparison = getTaskTypeName(a, projects, workspaceByProject).localeCompare(getTaskTypeName(b, projects, workspaceByProject));
      else if (config.sortBy === "project") comparison = (projects.find((item) => item.id === a.projectId)?.name ?? "").localeCompare(projects.find((item) => item.id === b.projectId)?.name ?? "");
      else if (config.sortBy === "assignees") comparison = (a.assigneeIds ?? []).map((id) => memberLookup.get(id)?.name ?? id).join(", ").localeCompare((b.assigneeIds ?? []).map((id) => memberLookup.get(id)?.name ?? id).join(", "));
      else if (config.sortBy === "tags") comparison = (linksByTask.get(a.id) ?? []).map((id) => tagLookup.get(id)?.name ?? id).sort().join(", ").localeCompare((linksByTask.get(b.id) ?? []).map((id) => tagLookup.get(id)?.name ?? id).sort().join(", "));
      else if (config.sortBy === "startAt") return compareNullableDates(a.startAt, b.startAt, config.sortDirection) || a.id.localeCompare(b.id);
      else if (config.sortBy === "dueAt") return compareNullableDates(a.dueAt, b.dueAt, config.sortDirection) || a.id.localeCompare(b.id);
      else comparison = a.updatedAt - b.updatedAt;
      return comparison === 0 ? a.id.localeCompare(b.id) : comparison * direction;
    });
  }, [tasks, config, linksByTask, tagLookup, memberLookup, projects, statuses, workspaceByProject, completedStatusIds, todayStart, nextWeek]);

  const groups = useMemo(() => {
    if (config.groupBy === "none") return [{ key: "All tasks", rows: filtered }];
    const map = new Map<string, Task[]>();
    for (const task of filtered) {
      let key = "Unassigned";
      if (config.groupBy === "status") key = statuses.find((item) => item.id === task.status)?.label ?? task.status;
      else if (config.groupBy === "project") key = projects.find((item) => item.id === task.projectId)?.name ?? "No project";
      else if (config.groupBy === "priority") key = priorities.find((item) => item.level === task.priority)?.label ?? "Normal";
      else if (config.groupBy === "type") key = getTaskTypeName(task, projects, workspaceByProject);
      else if (config.groupBy === "assignee") key = (task.assigneeIds ?? []).map((id) => memberLookup.get(id)?.name).filter(Boolean).join(", ") || "Unassigned";
      else if (config.groupBy === "due") key = task.dueAt === null ? "No date" : task.dueAt < todayStart ? "Overdue" : task.dueAt < tomorrowStart ? "Today" : task.dueAt < nextWeek ? "Next 7 days" : "Later";
      map.set(key, [...(map.get(key) ?? []), task]);
    }
    return Array.from(map.entries()).map(([key, rows]) => ({ key, rows }));
  }, [filtered, config.groupBy, statuses, projects, priorities, workspaceByProject, memberLookup, todayStart, tomorrowStart, nextWeek]);

  const pages = Math.max(1, Math.ceil(filtered.length / config.pageSize));
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const pageRows = useMemo(() => filtered.slice((page - 1) * config.pageSize, page * config.pageSize), [filtered, page, config.pageSize]);
  useEffect(() => { const live = new Set(filtered.map((task) => task.id)); setSelectedIds((current) => current.filter((id) => live.has(id))); }, [filtered]);

  const updateConfig = (patch: Partial<ViewConfig>) => { setConfig((current) => ({ ...current, ...patch })); setPage(1); setActiveSavedViewId("default"); };
  const applySavedView = (id: string) => {
    if (id === "default") { setConfig(DEFAULT_CONFIG); setActiveSavedViewId("default"); setPage(1); return; }
    const saved = savedViews.find((view) => view.id === id);
    if (!saved) return;
    setConfig(normalizeTaskViewConfig(saved.configuration)); setActiveSavedViewId(id); setPage(1);
  };
  const saveCurrentView = async () => {
    const name = saveName.trim();
    if (!name) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const id = createId();
      const view: SavedView = { id, name, module: "tasks", configuration: config as unknown as Record<string, unknown>, updatedAt: Date.now() };
      await taskService.saveSavedView(view);
      const rows = await taskService.listSavedViews("tasks");
      setSavedViews(rows); setActiveSavedViewId(id); setSaveName(""); setShowSaveField(false); setNotice(`Saved view “${name}” created.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this view."); }
    finally { setBusy(false); }
  };
  const deleteCurrentView = async () => {
    if (activeSavedViewId === "default") return;
    const existing = savedViews.find((view) => view.id === activeSavedViewId);
    if (!existing) return;
    setBusy(true); setError(null);
    try {
      await taskService.deleteSavedView(existing.id);
      setSavedViews(await taskService.listSavedViews("tasks"));
      setActiveSavedViewId("default"); setConfig(DEFAULT_CONFIG); setNotice(`Saved view “${existing.name}” deleted.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete this view."); }
    finally { setBusy(false); }
  };
  const bulkComplete = async () => {
    const completedStatus = statuses.find((item) => item.isCompleted) ?? statuses.find((item) => item.id === "done");
    if (!completedStatus || !selectedIds.length) return;
    setBusy(true); setError(null);
    try {
      await Promise.all(selectedIds.map((id) => taskService.setTaskStatus(id, completedStatus.id)));
      setSelectedIds([]); await onRefresh(); setNotice(`${selectedIds.length} task(s) completed.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update selected tasks."); }
    finally { setBusy(false); }
  };
  const updateInline = async (task: Task, patch: Partial<Pick<Task, "status" | "priority" | "startAt" | "dueAt">>) => {
    try { await taskService.updateTask(task.id, patch); await onRefresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update task."); }
  };
  const toggleColumn = (column: ColumnId) => updateConfig({ columns: config.columns.includes(column) ? config.columns.filter((item) => item !== column) : [...config.columns, column] });
  const toggleSelected = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const allPageSelected = pageRows.length > 0 && pageRows.every((task) => selectedIds.includes(task.id));
  const selectPage = () => setSelectedIds((current) => allPageSelected ? current.filter((id) => !pageRows.some((task) => task.id === id)) : Array.from(new Set([...current, ...pageRows.map((task) => task.id)])));

  const renderCell = (task: Task, column: ColumnId) => {
    const project = projects.find((item) => item.id === task.projectId);
    const taskType = findTaskType(task, projects, workspaceByProject);
    const assignees = (task.assigneeIds ?? []).map((id) => memberLookup.get(id)).filter((member): member is ProjectTeamMember => Boolean(member));
    const taskTags = (linksByTask.get(task.id) ?? []).map((id) => tagLookup.get(id)).filter((tag): tag is Tag => Boolean(tag));
    if (column === "task") return <div className="tw-task-table-title-cell"><button className={`tw-task-check ${completedStatusIds.has(task.status) ? "is-checked" : ""}`} onClick={() => onToggle(task)} aria-label={completedStatusIds.has(task.status) ? "Reopen task" : "Complete task"}>{completedStatusIds.has(task.status) ? "✓" : ""}</button><button className="tw-task-table-title" onClick={() => onSelect(task.id)}><span className="tw-task-title-primary">{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}<strong>{task.title || "Untitled task"}</strong></span>{task.description && <small className="tw-task-description">{task.description}</small>}</button>{task.parentId && <span className="tw-table-subtask-mark">↳</span>}</div>;
    if (column === "status") return <select className="tw-table-select tw-status-select" value={task.status} onChange={(event) => void updateInline(task, { status: event.target.value })} aria-label={`Status for ${task.title}`}>{statuses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>;
    if (column === "priority") return <select className="tw-table-select" value={String(task.priority)} onChange={(event) => void updateInline(task, { priority: Number(event.target.value) })} aria-label={`Priority for ${task.title}`}>{priorities.map((item) => <option key={item.level} value={item.level}>{item.label}</option>)}</select>;
    if (column === "type") return <span className="tw-table-type-chip" style={{ "--chip-color": taskType.color } as React.CSSProperties}>{taskType.name}</span>;
    if (column === "project") return project ? <span className="tw-table-project-chip" style={{ "--project-color": project.color ?? "#827aff" } as React.CSSProperties}>{project.name}</span> : <span className="tw-table-muted">No Project</span>;
    if (column === "assignees") return assignees.length ? <span className="tw-table-assignees">{assignees.slice(0, 3).map((member) => <i key={member.id} title={`${member.name}${member.role ? ` · ${member.role}` : ""}`} style={{ background: member.color }}>{initials(member.name)}</i>)}{assignees.length > 3 && <small>+{assignees.length - 3}</small>}</span> : <span className="tw-table-muted">Unassigned</span>;
    if (column === "startAt") return <InlineDate value={task.startAt} label={`Start date for ${task.title}`} onChange={(value) => void updateInline(task, { startAt: value })}/>;
    if (column === "dueAt") return <InlineDate value={task.dueAt} label={`Due date for ${task.title}`} onChange={(value) => void updateInline(task, { dueAt: value })}/>;
    if (column === "tags") return <InlineTags currentTags={taskTags} allTags={tags} onSave={async (ids) => { await taskService.setTaskTags(task.id, ids); await onRefresh(); }} onError={(message) => setError(message)}/>;
    return null;
  };

  return (
    <div className="tw-page tw-task-manager-page">
      <div className={`tw-task-command-center ${title === "Inbox" ? "is-inbox" : "has-heatmap"}`}>
      <section className="tw-task-header-card" aria-label="Task controls">
        <div className="tw-task-header-rail" aria-hidden="true"><span>✦</span></div>
        <div className="tw-task-header-content">
        <div className="tw-task-manager-heading">
          <div className="tw-task-heading-copy">
            <div className="tw-eyebrow">WORKSPACE / TASKS</div>
            <h1>{title === "Inbox" ? "Inbox" : "Tasks"}</h1>
            <p>{subtitle}</p>
          </div>
          <div className="tw-task-heading-actions">
            <div className="tw-task-view-switch" role="group" aria-label="Task view">
              <button className={config.mode === "table" ? "is-active" : ""} onClick={() => updateConfig({ mode: "table" })} title="Table view" aria-label="Table view">☷</button>
              <button className={config.mode === "cards" ? "is-active" : ""} onClick={() => updateConfig({ mode: "cards" })} title="Card view" aria-label="Card view">▦</button>
              <button className={config.mode === "compact" ? "is-active" : ""} onClick={() => updateConfig({ mode: "compact" })} title="Compact view" aria-label="Compact view">☰</button>
              <button className={config.mode === "grouped" ? "is-active" : ""} onClick={() => updateConfig({ mode: "grouped", groupBy: config.groupBy === "none" ? "status" : config.groupBy })} title="Grouped view" aria-label="Grouped view">▤</button>
            </div>
            <button type="button" className="tw-task-new-button" onClick={onCreate} aria-label="Create new task"><span aria-hidden="true">＋</span> New Task</button>
          </div>
        </div>

        <div className="tw-task-header-toolbar">
          <div className="tw-task-toolbar-left">
            <button className={`tw-toolbar-button ${showFilters ? "is-active" : ""}`} onClick={() => setShowFilters((value) => !value)} aria-expanded={showFilters}>⚑ Filter {countTaskViewFilters(config) > 0 && <b>{countTaskViewFilters(config)}</b>}</button>
            <label className="tw-toolbar-select">↕ Sort<select value={`${config.sortBy}:${config.sortDirection}`} onChange={(event) => { const [sortBy, sortDirection] = event.target.value.split(":") as [SortBy, "asc" | "desc"]; updateConfig({ sortBy, sortDirection }); }}><option value="updated:desc">Recently updated</option><option value="created:desc">Recently created</option><option value="title:asc">Title A–Z</option><option value="status:asc">Status A–Z</option><option value="priority:desc">Priority high to low</option><option value="type:asc">Type A–Z</option><option value="project:asc">Project A–Z</option><option value="assignees:asc">Assignee A–Z</option><option value="tags:asc">Tags A–Z</option><option value="dueAt:asc">Due date earliest</option><option value="startAt:asc">Start date earliest</option></select></label>
            <label className="tw-toolbar-select">▥ Group<select value={config.groupBy} onChange={(event) => updateConfig({ groupBy: event.target.value as GroupBy })}><option value="none">No grouping</option><option value="status">Status</option><option value="project">Project</option><option value="priority">Priority</option><option value="type">Task type</option><option value="assignee">Assignee</option><option value="due">Due date</option></select></label>
            <label className="tw-toolbar-select tw-quick-filter">⌁ Quick Filters<select value={config.quickFilter} onChange={(event) => updateConfig({ quickFilter: event.target.value as QuickFilter })}><option value="all">All tasks</option><option value="overdue">Overdue</option><option value="due-soon">Due soon</option><option value="no-date">No date</option><option value="unassigned">Unassigned</option><option value="no-project">No project</option><option value="completed">Completed</option></select></label>
          </div>

          <div className="tw-task-header-toolbar-right">
            <span className="tw-task-result-count">{filtered.length} tasks</span>
            <div className="tw-savedviews-select">
              <span>☆ Saved views</span>
              <select value={activeSavedViewId} onChange={(event) => applySavedView(event.target.value)} aria-label="Saved views"><option value="default">Default</option>{savedViews.map((view) => <option value={view.id} key={view.id}>{view.name}</option>)}</select>
              <button className="tw-icon-button" title="Save current view" aria-label="Save current view" onClick={() => { setShowSaveField((value) => !value); setSaveName(""); }}>＋</button>
              {activeSavedViewId !== "default" && <button className="tw-icon-button tw-delete-view" title="Delete saved view" aria-label="Delete saved view" onClick={() => void deleteCurrentView()}>×</button>}
            </div>
            <div className="tw-savedviews-tools">
              <button className={`tw-secondary-button ${showColumns ? "is-active" : ""}`} onClick={() => setShowColumns((value) => !value)} title="Configure columns" aria-label="Configure columns">▦</button>
              <select className="tw-page-size" value={config.pageSize} onChange={(event) => updateConfig({ pageSize: Number(event.target.value) })} aria-label="Rows per page"><option value={25}>25 rows</option><option value={50}>50 rows</option><option value={100}>100 rows</option></select>
            </div>
          </div>
        </div>

        {showFilters && <div className="tw-task-filter-panel">
          <label>Status<select value={config.statusId} onChange={(event) => updateConfig({ statusId: event.target.value })}><option value="all">All statuses</option>{statuses.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
          <label>Priority<select value={config.priority} onChange={(event) => updateConfig({ priority: event.target.value })}><option value="all">All priorities</option>{priorities.map((item) => <option value={String(item.level)} key={item.level}>{item.label}</option>)}</select></label>
          <label>Project<select value={config.projectId} onChange={(event) => updateConfig({ projectId: event.target.value })}><option value="all">All projects</option><option value="none">No project</option>{projects.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Tag<select value={config.tagId} onChange={(event) => updateConfig({ tagId: event.target.value })}><option value="all">All tags</option>{tags.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Assignee<select value={config.assigneeId} onChange={(event) => updateConfig({ assigneeId: event.target.value })}><option value="all">All assignees</option><option value="unassigned">Unassigned</option>{Array.from(memberLookup.values()).map((member) => <option value={member.id} key={member.id}>{member.name}</option>)}</select></label>
          <label>Task type<select value={config.typeId} onChange={(event) => updateConfig({ typeId: event.target.value })}><option value="all">All types</option>{BUILTIN_TYPES.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}{allTypes.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.projectName}</option>)}</select></label>
          <button className="tw-secondary-button" onClick={() => updateConfig({ statusId: "all", priority: "all", projectId: "all", typeId: "all", assigneeId: "all", tagId: "all", quickFilter: "all" })}>Clear filters</button>
        </div>}
        {showSaveField && <div className="tw-save-view-inline"><input value={saveName} onChange={(event) => setSaveName(event.target.value)} placeholder="Name this view…" maxLength={60}/><button className="tw-primary-button" onClick={() => void saveCurrentView()} disabled={!saveName.trim() || busy}>Save view</button><button className="tw-secondary-button" onClick={() => setShowSaveField(false)}>Cancel</button></div>}
        {showColumns && <div className="tw-column-picker">{COLUMNS.map((column) => <label key={column.id}><input type="checkbox" checked={config.columns.includes(column.id)} disabled={column.id === "task"} onChange={() => toggleColumn(column.id)}/>{column.label}</label>)}<button className="tw-text-button" onClick={() => updateConfig({ columns: [...DEFAULT_CONFIG.columns] })}>Reset columns</button></div>}
        </div>
      </section>
      {title === "Tasks" && !loading && <TaskActivityHeatmap tasks={filtered}/>}
      </div>

      {selectedIds.length > 0 && <div className="tw-bulk-toolbar"><strong>{selectedIds.length} selected</strong><button className="tw-secondary-button" disabled={busy} onClick={() => void bulkComplete()}>✓ Mark completed</button><button className="tw-text-button" onClick={() => setSelectedIds([])}>Clear selection</button></div>}
      {notice && <div className="tw-task-notice">{notice}<button onClick={() => setNotice(null)}>×</button></div>}
      {error && <div className="tw-error">{error}<button className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}

      {loading ? <div className="tw-empty-state"><span className="tw-empty-symbol">◌</span><h2>Loading tasks…</h2></div> : filtered.length === 0 ? <div className="tw-empty-state"><span className="tw-empty-symbol">✧</span><h2>No tasks match this view.</h2><p>Clear filters or create a new task to get started.</p><button className="tw-primary-button" onClick={onCreate}>＋ Create task</button></div> : config.mode === "cards" ? <div className="tw-task-cards-grid">{pageRows.map((task) => <TaskCard key={task.id} task={task} statuses={statuses} priorities={priorities} projects={projects} taskType={findTaskType(task, projects, workspaceByProject)} completed={completedStatusIds.has(task.status)} onSelect={onSelect} onToggle={onToggle}/>)}</div> : <div className={`tw-task-table-wrap ${config.mode === "compact" ? "is-compact" : ""} ${config.mode === "grouped" ? "is-grouped" : ""}`}>
        <table className="tw-task-data-table"><thead><tr><th className="tw-select-col"><input type="checkbox" checked={allPageSelected} onChange={selectPage} aria-label="Select page tasks"/></th>{config.columns.map((column) => { const sortMap: Record<ColumnId, SortBy> = { task: "title", status: "status", priority: "priority", type: "type", project: "project", assignees: "assignees", startAt: "startAt", dueAt: "dueAt", tags: "tags" }; const sortBy = sortMap[column]; const activeSort = config.sortBy === sortBy; return <th key={column}><button onClick={() => updateConfig({ sortBy, sortDirection: activeSort && config.sortDirection === "asc" ? "desc" : "asc" })}>{COLUMNS.find((item) => item.id === column)?.label ?? column} <span>{activeSort ? (config.sortDirection === "asc" ? "↑" : "↓") : "↕"}</span></button></th>; })}</tr></thead>
          <tbody>{groups.flatMap((group) => {
            const pageIds = new Set(pageRows.map((task) => task.id));
            const rows = config.groupBy === "none" ? pageRows : group.rows.filter((task) => pageIds.has(task.id));
            if (!rows.length) return [];
            return [
              ...(config.groupBy !== "none" ? [<tr className="tw-task-group-row" key={`group-${group.key}`}><td colSpan={config.columns.length + 1}><strong>{group.key}</strong><span>{group.rows.length}</span></td></tr>] : []),
              ...rows.map((task) => <tr key={task.id} className={completedStatusIds.has(task.status) ? "is-completed" : ""}><td className="tw-select-col"><input type="checkbox" checked={selectedIds.includes(task.id)} onChange={() => toggleSelected(task.id)} aria-label={`Select ${task.title}`}/></td>{config.columns.map((column) => <td key={`${task.id}-${column}`}>{renderCell(task, column)}</td>)}</tr>)
            ];
          })}</tbody>
        </table>
      </div>}

      <div className="tw-task-pagination"><span>{filtered.length ? `${(page - 1) * config.pageSize + 1}–${Math.min(page * config.pageSize, filtered.length)} of ${filtered.length} tasks` : "0 tasks"}</span><div><button className="tw-secondary-button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>‹</button><strong>{page}</strong><span>/ {pages}</span><button className="tw-secondary-button" disabled={page >= pages} onClick={() => setPage((value) => Math.min(pages, value + 1))}>›</button></div></div>
    </div>
  );
}

function TaskCard({ task, statuses, priorities, projects, taskType, completed, onSelect, onToggle }: { task: Task; statuses: TaskStatusDefinition[]; priorities: PriorityDefinition[]; projects: Project[]; taskType: { name: string; color: string }; completed: boolean; onSelect: (id: string) => void; onToggle: (task: Task) => void }) {
  const status = statuses.find((item) => item.id === task.status);
  const priority = priorities.find((item) => item.level === task.priority);
  const project = projects.find((item) => item.id === task.projectId);
  return <article className="tw-task-data-card"><div className="tw-task-card-top"><span className="tw-table-type-chip" style={{ "--chip-color": taskType.color } as React.CSSProperties}>{taskType.name}</span><span className="tw-table-priority" style={{ color: priority?.color }}>{priority?.label ?? "Normal"}</span></div><div className="tw-task-card-title-row"><button className={`tw-task-check ${completed ? "is-checked" : ""}`} onClick={() => onToggle(task)} aria-label="Toggle completion">{completed ? "✓" : ""}</button><div className="tw-task-card-title-copy">{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}<button onClick={() => onSelect(task.id)}>{task.title}</button></div></div>{task.description && <p>{task.description}</p>}<div className="tw-task-card-bottom"><span style={{ color: status?.color }}>{status?.label ?? task.status}</span><span>{project?.name ?? "No project"}</span><time>{task.dueAt ? formatDate(task.dueAt) : "No due date"}</time></div></article>;
}
function InlineDate({ value, label, onChange }: { value: number | null; label: string; onChange: (value: number | null) => void }) {
  return <input className="tw-table-date" type="date" aria-label={label} value={toDateInput(value)} onChange={(event) => onChange(dateInputToTimestamp(event.target.value, value))}/>;
}
function InlineTags({ currentTags, allTags, onSave, onError }: { currentTags: Tag[]; allTags: Tag[]; onSave: (ids: string[]) => Promise<void>; onError: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(currentTags.map((tag) => tag.id));
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) setSelected(currentTags.map((tag) => tag.id)); }, [currentTags, open]);
  const save = async () => {
    setBusy(true);
    try { await onSave(selected); setOpen(false); }
    catch (cause) { onError(cause instanceof Error ? cause.message : "Could not update task tags."); }
    finally { setBusy(false); }
  };
  return <div className="tw-inline-tags">
    <button type="button" className={currentTags.length ? "tw-table-tags-button has-tags" : "tw-table-tags-button is-empty"} onClick={() => setOpen((value) => !value)} aria-expanded={open}>
      {currentTags.length ? <><span className="tw-table-tags">{currentTags.slice(0, 3).map((tag) => <i key={tag.id} style={{ "--tag-color": tag.color ?? "#827aff" } as React.CSSProperties}>{tag.name}</i>)}{currentTags.length > 3 && <small>+{currentTags.length - 3}</small>}</span><span className="tw-tags-edit-mark">＋</span></> : "+ Add tags"}
    </button>
    {open && <div className="tw-inline-tags-popover"><strong>Task tags</strong>{allTags.length ? allTags.map((tag) => <label key={tag.id}><input type="checkbox" checked={selected.includes(tag.id)} onChange={() => setSelected((current) => current.includes(tag.id) ? current.filter((id) => id !== tag.id) : [...current, tag.id])}/><i style={{ background: tag.color ?? "#827aff" }}/><span>{tag.name}</span></label>) : <small>No tags available. Create tags from the task inspector.</small>}<div><button type="button" className="tw-primary-button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Apply"}</button><button type="button" className="tw-secondary-button" disabled={busy} onClick={() => setOpen(false)}>Cancel</button></div></div>}
  </div>;
}
function findTaskType(task: Task, projects: Project[], source: Record<string, { members: ProjectTeamMember[]; taskTypes: ProjectTaskType[] }>): { name: string; color: string } {
  for (const type of BUILTIN_TYPES) if (type.id === (task.taskTypeId ?? "builtin-task")) return type;
  const projectType = task.projectId ? source[task.projectId]?.taskTypes.find((item) => item.id === task.taskTypeId) : undefined;
  return projectType ? { name: projectType.name, color: projectType.color } : { name: task.taskTypeId ?? "Task", color: "#8292ad" };
}
function getTaskTypeName(task: Task, projects: Project[], source: Record<string, { members: ProjectTeamMember[]; taskTypes: ProjectTaskType[] }>): string { return findTaskType(task, projects, source).name; }
function toDateInput(timestamp: number | null): string { if (timestamp === null) return ""; const date = new Date(timestamp); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function formatDate(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(timestamp)); }
function initials(name: string): string { return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?"; }
function createId(): string { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; }
