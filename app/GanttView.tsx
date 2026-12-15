import React, { useMemo, useRef, useState } from "react";
import type { PriorityDefinition, Project, Task, TaskStatusDefinition } from "../core/models/entities";
import {
  getGanttBarBounds,
  getGanttWindow,
  getTaskGanttRange,
  differenceInCalendarDays,
  placeUnscheduledTask,
  resizeGanttTask,
  shiftGanttCursor,
  shiftGanttTask,
  type GanttResizeEdge,
  type GanttScale
} from "../domain/tasks/gantt.mjs";

type GroupMode = "project" | "status" | "none";
type TaskDatePatch = Partial<Pick<Task, "startAt" | "dueAt">>;

interface GanttViewProps {
  tasks: Task[];
  projects: Project[];
  statuses: TaskStatusDefinition[];
  priorities: PriorityDefinition[];
  search: string;
  onSelectTask: (taskId: string) => void;
  onCreateTask: () => void;
  onUpdateTask: (taskId: string, patch: TaskDatePatch) => Promise<void>;
}

const DAY_WIDTH: Record<GanttScale, number> = { day: 42, week: 17, month: 8 };

export function GanttView({ tasks, projects, statuses, priorities, search, onSelectTask, onCreateTask, onUpdateTask }: GanttViewProps) {
  const [scale, setScale] = useState<GanttScale>("week");
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [projectFilter, setProjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [groupMode, setGroupMode] = useState<GroupMode>("project");
  const [showCompleted, setShowCompleted] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const completedStatusIds = useMemo(() => new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id)), [statuses]);
  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (task.archivedAt !== null) return false;
      if (!showCompleted && completedStatusIds.has(task.status)) return false;
      if (projectFilter === "unassigned" && task.projectId !== null) return false;
      if (projectFilter !== "all" && projectFilter !== "unassigned" && task.projectId !== projectFilter) return false;
      if (statusFilter !== "all" && task.status !== statusFilter) return false;
      if (priorityFilter !== "all" && task.priority !== Number(priorityFilter)) return false;
      if (query && !`${task.issueKey ?? ""} ${task.title} ${task.description}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [tasks, search, showCompleted, completedStatusIds, projectFilter, statusFilter, priorityFilter]);

  const windowRange = useMemo(() => getGanttWindow(cursor, scale), [cursor, scale]);
  const dayWidth = DAY_WIDTH[scale];
  const todayIndex = differenceInCalendarDays(windowRange.startAt, startOfDay(new Date()));
  const todayColumnIndex = todayIndex >= 0 && todayIndex < windowRange.dayCount ? todayIndex : null;
  const scheduledTasks = filteredTasks.filter((task) => task.startAt !== null || task.dueAt !== null);
  const chartTasks = scheduledTasks.filter((task) => getGanttBarBounds(task, windowRange.startAt, windowRange.dayCount) !== null);
  const unscheduledTasks = filteredTasks.filter((task) => task.startAt === null && task.dueAt === null);
  const rangeLabel = `${formatDate(windowRange.startAt)} – ${formatDate(windowRange.endAt)}`;

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; label: string; color: string; tasks: Task[] }>();
    for (const task of chartTasks) {
      let id = "all";
      let label = "All tasks";
      let color = "#827aff";
      if (groupMode === "project") {
        id = task.projectId ?? "unassigned";
        const project = projects.find((item) => item.id === task.projectId);
        label = project?.name ?? "No project";
        color = project?.color ?? "#827aff";
      } else if (groupMode === "status") {
        id = task.status;
        const status = statuses.find((item) => item.id === task.status);
        label = status?.label ?? task.status;
        color = status?.color ?? "#827aff";
      }
      if (!map.has(id)) map.set(id, { id, label, color, tasks: [] });
      map.get(id)!.tasks.push(task);
    }
    return Array.from(map.values()).map((group) => ({
      ...group,
      tasks: [...group.tasks].sort((a, b) => (a.startAt ?? a.dueAt ?? 0) - (b.startAt ?? b.dueAt ?? 0) || a.order - b.order)
    })).sort((a, b) => a.label.localeCompare(b.label));
  }, [chartTasks, groupMode, projects, statuses]);

  const changeRange = (direction: -1 | 1) => setCursor((current) => shiftGanttCursor(current, scale, direction));
  const toggleGroup = (id: string) => setCollapsedGroups((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);

  const updateSchedule = async (taskId: string, patch: TaskDatePatch) => {
    try {
      await onUpdateTask(taskId, patch);
      setLocalError(null);
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Could not update this task schedule.");
    }
  };

  const placeUnscheduled = async (event: React.DragEvent<HTMLDivElement>, day: Date) => {
    event.preventDefault();
    const taskId = event.dataTransfer.getData("text/task-workspace-task") || draggingTaskId;
    setDraggingTaskId(null);
    if (!taskId) return;
    const task = unscheduledTasks.find((item) => item.id === taskId);
    if (!task) return;
    try {
      await updateSchedule(task.id, placeUnscheduledTask(task, day));
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Could not schedule this task.");
    }
  };

  const canvasStyle = {
    "--gantt-day-width": `${dayWidth}px`,
    "--gantt-day-count": windowRange.dayCount,
    "--gantt-timeline-width": `${dayWidth * windowRange.dayCount}px`,
    "--gantt-label-width": "286px"
  } as React.CSSProperties;

  return <div className="tw-page tw-gantt-page" style={canvasStyle}>
    <div className="tw-page-heading tw-gantt-heading">
      <div><div className="tw-eyebrow">WORKSPACE / TASK PLANNING</div><h1>Gantt</h1><p>Plan task durations, move schedules and track delivery across your workspace.</p></div>
      <button className="tw-primary-button" onClick={onCreateTask}>＋ New task</button>
    </div>

    {localError && <div className="tw-error" role="alert">{localError}<button type="button" className="tw-error-dismiss" onClick={() => setLocalError(null)}>Dismiss</button></div>}

    <div className="tw-gantt-toolbar">
      <div className="tw-gantt-period-controls">
        <button className="tw-small-button" onClick={() => setCursor(startOfDay(new Date()))}>Today</button>
        <button className="tw-icon-button" aria-label="Previous timeline" onClick={() => changeRange(-1)}>‹</button>
        <button className="tw-icon-button" aria-label="Next timeline" onClick={() => changeRange(1)}>›</button>
        <strong>{rangeLabel}</strong>
      </div>
      <div className="tw-gantt-filters">
        <div className="tw-calendar-view-switch" role="group" aria-label="Gantt zoom">
          {(["day", "week", "month"] as GanttScale[]).map((value) => <button key={value} className={scale === value ? "is-active" : ""} onClick={() => setScale(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}
        </div>
        <select className="tw-field-input" aria-label="Group tasks by" value={groupMode} onChange={(event) => setGroupMode(event.target.value as GroupMode)}>
          <option value="project">Group by project</option><option value="status">Group by status</option><option value="none">No grouping</option>
        </select>
        <select className="tw-field-input" aria-label="Filter by project" value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}>
          <option value="all">All projects</option><option value="unassigned">No project</option>
          {projects.filter((project) => project.archivedAt === null).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
        <select className="tw-field-input" aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="all">All statuses</option>{statuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}
        </select>
        <select className="tw-field-input" aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}>
          <option value="all">All priorities</option>{priorities.map((priority) => <option key={priority.level} value={priority.level}>{priority.label}</option>)}
        </select>
        <label className="tw-gantt-completed-toggle"><input type="checkbox" checked={showCompleted} onChange={(event) => setShowCompleted(event.target.checked)}/> Show completed</label>
      </div>
    </div>

    <div className="tw-gantt-summary">
      <span><strong>{filteredTasks.length}</strong> visible tasks</span>
      <span><strong>{scheduledTasks.length}</strong> scheduled</span>
      <span><strong>{unscheduledTasks.length}</strong> unscheduled</span>
      <span><strong>{filteredTasks.filter((task) => task.dueAt !== null && task.dueAt < startOfDay(new Date()).getTime() && !completedStatusIds.has(task.status)).length}</strong> overdue</span>
    </div>

    <div className="tw-gantt-scroll" aria-label="Task Gantt chart">
      <div className="tw-gantt-canvas">
        <GanttHeader days={windowRange.days} scale={scale}/>
        {groups.length === 0 ? <div className="tw-gantt-empty"><div className="tw-empty-icon">▥</div><h3>No scheduled tasks in this view</h3><p>Schedule tasks with a start date or due date, or drag an unscheduled task into the timeline.</p></div> : groups.map((group) => {
          const collapsed = collapsedGroups.includes(group.id);
          return <section className="tw-gantt-group" key={group.id}>
            {groupMode !== "none" && <button className="tw-gantt-group-head" onClick={() => toggleGroup(group.id)}><span className={`tw-gantt-group-chevron ${collapsed ? "is-collapsed" : ""}`}>⌄</span><span className="tw-gantt-group-dot" style={{ background: group.color }}/><strong>{group.label}</strong><span className="tw-gantt-group-count">{group.tasks.length}</span></button>}
            {!collapsed && group.tasks.map((task) => <GanttTaskRow key={task.id} task={task} projects={projects} statuses={statuses} priorities={priorities} windowStart={windowRange.startAt} dayCount={windowRange.dayCount} dayWidth={dayWidth} todayIndex={todayColumnIndex} onSelect={onSelectTask} onUpdate={updateSchedule} onDropUnscheduled={placeUnscheduled} />)}
          </section>;
        })}
      </div>
    </div>

    <section className="tw-gantt-unscheduled">
      <div className="tw-gantt-unscheduled-head"><div><h2>Unscheduled tasks</h2><p>Drag a task onto the timeline to give it a due date. Existing schedules can be moved or resized directly on the chart.</p></div><span>{unscheduledTasks.length}</span></div>
      {unscheduledTasks.length === 0 ? <div className="tw-gantt-unscheduled-empty">All visible tasks have a scheduled date.</div> : <div className="tw-gantt-unscheduled-list">
        {unscheduledTasks.slice(0, 30).map((task) => <div key={task.id} className={`tw-gantt-unscheduled-task ${draggingTaskId === task.id ? "is-dragging" : ""}`} draggable onDragStart={(event) => { setDraggingTaskId(task.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/task-workspace-task", task.id); }} onDragEnd={() => setDraggingTaskId(null)}>
          <span className="tw-calendar-drag-handle">⠿</span><button onClick={() => onSelectTask(task.id)}>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</button><small>{statuses.find((status) => status.id === task.status)?.label ?? task.status}</small>
        </div>)}
        {unscheduledTasks.length > 30 && <span className="tw-muted-small">Showing 30 of {unscheduledTasks.length} unscheduled tasks.</span>}
      </div>}
    </section>
  </div>;
}

function GanttHeader({ days, scale }: { days: Date[]; scale: GanttScale }) {
  const monthGroups: Array<{ key: string; label: string; span: number }> = [];
  for (const day of days) {
    const key = `${day.getFullYear()}-${day.getMonth()}`;
    const previous = monthGroups[monthGroups.length - 1];
    if (previous?.key === key) previous.span += 1;
    else monthGroups.push({ key, label: new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }).format(day), span: 1 });
  }
  return <div className="tw-gantt-header">
    <div className="tw-gantt-header-label"><strong>Task / Issue</strong><span>Schedule</span></div>
    <div className="tw-gantt-header-timeline">
      <div className="tw-gantt-month-row">{monthGroups.map((group) => <div key={group.key} style={{ width: `calc(var(--gantt-day-width) * ${group.span})` }}>{group.label}</div>)}</div>
      <div className="tw-gantt-day-row">{days.map((day) => {
        const show = scale === "day" || (scale === "week" ? day.getDay() === 1 : day.getDate() === 1 || day.getDay() === 1);
        return <div key={day.getTime()} className={`${day.getDay() === 0 || day.getDay() === 6 ? "is-weekend" : ""} ${isToday(day) ? "is-today" : ""}`} title={formatLongDate(day)}>{show ? (scale === "day" ? <><small>{new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(day)}</small><b>{day.getDate()}</b></> : day.getDate()) : ""}</div>;
      })}</div>
    </div>
  </div>;
}

function GanttTaskRow({ task, projects, statuses, priorities, windowStart, dayCount, dayWidth, todayIndex, onSelect, onUpdate, onDropUnscheduled }: {
  task: Task; projects: Project[]; statuses: TaskStatusDefinition[]; priorities: PriorityDefinition[];
  windowStart: number; dayCount: number; dayWidth: number; todayIndex: number | null;
  onSelect: (id: string) => void; onUpdate: (id: string, patch: TaskDatePatch) => Promise<void>;
  onDropUnscheduled: (event: React.DragEvent<HTMLDivElement>, day: Date) => Promise<void>;
}) {
  const bounds = getGanttBarBounds(task, windowStart, dayCount);
  if (!bounds) return null;
  const project = projects.find((item) => item.id === task.projectId);
  const status = statuses.find((item) => item.id === task.status);
  const priority = priorities.find((item) => item.level === task.priority);
  const color = project?.color ?? priority?.color ?? "#827aff";
  const left = bounds.left * dayWidth + 2;
  const width = Math.max(12, bounds.span * dayWidth - 4);
  return <div className={`tw-gantt-task-row ${status?.isCompleted ? "is-completed" : ""}`}>
    <div className="tw-gantt-task-label">
      {task.parentId && <span className="tw-gantt-child-indent"/>}
      {task.issueKey && <small className="tw-gantt-issue-key">{task.issueKey}</small>}
      <button title={task.title}>{task.title}</button>
      <span className="tw-gantt-task-meta">{status?.label ?? task.status}</span>
    </div>
    <div className="tw-gantt-track" style={todayIndex === null ? undefined : ({ "--gantt-today-left": `${todayIndex * dayWidth}px` } as React.CSSProperties)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const x = event.clientX - rect.left + event.currentTarget.scrollLeft;
      const index = Math.min(dayCount - 1, Math.max(0, Math.floor(x / dayWidth)));
      const date = new Date(windowStart); date.setDate(date.getDate() + index);
      void onDropUnscheduled(event, date);
    }}>
      <GanttTaskBarInteractions task={task} left={left} width={width} dayWidth={dayWidth} color={color} completed={Boolean(status?.isCompleted)} clippedStart={bounds.clippedStart} clippedEnd={bounds.clippedEnd} onSelect={onSelect} onUpdate={onUpdate} />
    </div>
  </div>;
}

function GanttTaskBarInteractions({ task, left, width, dayWidth, color, completed, clippedStart, clippedEnd, onSelect, onUpdate }: {
  task: Task; left: number; width: number; dayWidth: number; color: string; completed: boolean; clippedStart: boolean; clippedEnd: boolean;
  onSelect: (id: string) => void; onUpdate: (id: string, patch: TaskDatePatch) => Promise<void>;
}) {
  const dragRef = useRef<{ pointerId: number; startX: number; edge: "move" | GanttResizeEdge; delta: number } | null>(null);
  const didDragRef = useRef(false);
  const [previewDelta, setPreviewDelta] = useState(0);
  const [activeEdge, setActiveEdge] = useState<"move" | GanttResizeEdge>("move");

  const pointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    const edgeValue = target.closest<HTMLElement>("[data-gantt-edge]")?.dataset.ganttEdge;
    const edge = edgeValue === "start" || edgeValue === "end" ? edgeValue : "move";
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, edge, delta: 0 };
    didDragRef.current = false;
    setActiveEdge(edge);
    setPreviewDelta(0);
  };

  const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = Math.round((event.clientX - drag.startX) / dayWidth);
    drag.delta = delta;
    if (delta !== 0) didDragRef.current = true;
    setPreviewDelta(delta);
  };

  const pointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Pointer may already be released. */ }
    setPreviewDelta(0);
    if (drag.delta !== 0) {
      const patch = drag.edge === "move" ? shiftGanttTask(task, drag.delta) : resizeGanttTask(task, drag.edge, drag.delta);
      void onUpdate(task.id, patch);
    }
  };

  const previewLeft = activeEdge === "start" ? left + previewDelta * dayWidth : left;
  const previewWidth = activeEdge === "start" ? Math.max(8, width - previewDelta * dayWidth) : activeEdge === "end" ? Math.max(8, width + previewDelta * dayWidth) : width;
  const previewTransform = activeEdge === "move" ? `translateX(${previewDelta * dayWidth}px)` : undefined;
  return <div className={`tw-gantt-bar ${completed ? "is-completed" : ""} ${clippedStart ? "is-clipped-start" : ""} ${clippedEnd ? "is-clipped-end" : ""}`} style={{ left: previewLeft, width: previewWidth, transform: previewTransform, background: color }} title={`${task.issueKey ? `${task.issueKey} · ` : ""}${task.title}\n${formatTaskDate(task.startAt ?? task.dueAt)} – ${formatTaskDate(task.dueAt ?? task.startAt)}`}>
    <div className="tw-gantt-bar-content" role="button" tabIndex={0} aria-label={`Reschedule ${task.issueKey ? `${task.issueKey}: ` : ""}${task.title}`} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { dragRef.current = null; setPreviewDelta(0); }} onClick={() => { if (didDragRef.current) { didDragRef.current = false; return; } onSelect(task.id); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(task.id); } }}>
      <span className="tw-gantt-resize-handle is-start" data-gantt-edge="start" title="Drag to change start date"/>
      <span className="tw-gantt-bar-text">{task.issueKey ? `${task.issueKey} · ` : ""}{task.title}</span>
      <span className="tw-gantt-resize-handle is-end" data-gantt-edge="end" title="Drag to change due date"/>
    </div>
  </div>;
}

function startOfDay(date: Date): Date { const value = new Date(date); value.setHours(0, 0, 0, 0); return value; }
function isToday(date: Date): boolean { const now = new Date(); return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate(); }
function formatDate(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(timestamp); }
function formatLongDate(date: Date): string { return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(date); }
function formatTaskDate(timestamp: number | null): string { return timestamp === null ? "Not set" : formatDate(timestamp); }
