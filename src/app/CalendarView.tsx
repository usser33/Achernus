import React, { useMemo, useState } from "react";
import type { PriorityDefinition, Project, Task, TaskStatusDefinition } from "../core/models/entities";
import { shiftCalendarCursor, taskHourOnDay, taskOccursOnDay, taskTimestampOnDay } from "../domain/tasks/scheduling.mjs";
import { DailyTimelineView } from "./DailyTimelineView";

type CalendarMode = "month" | "week" | "day" | "timeline";

interface CalendarViewProps {
  tasks: Task[];
  projects: Project[];
  statuses: TaskStatusDefinition[];
  priorities: PriorityDefinition[];
  search: string;
  onSelectTask: (taskId: string) => void;
  onCreateTask: (date: string) => void;
  onScheduleTask: (taskId: string, date: Date, hour?: number, allDay?: boolean) => Promise<void>;
  onCreateTimedTask: (title: string, startAt: number, dueAt: number) => Promise<void>;
  onUpdateTimedTask: (taskId: string, patch: Pick<Task, "startAt" | "dueAt">) => Promise<void>;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarView({ tasks, projects, statuses, priorities, search, onSelectTask, onCreateTask, onScheduleTask, onCreateTimedTask, onUpdateTimedTask }: CalendarViewProps) {
  const [mode, setMode] = useState<CalendarMode>("month");
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [projectFilter, setProjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [showCompleted, setShowCompleted] = useState(true);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dropDateKey, setDropDateKey] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const completedIds = useMemo(() => new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id)), [statuses]);
  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (task.archivedAt !== null) return false;
      if (!showCompleted && completedIds.has(task.status)) return false;
      if (projectFilter === "unassigned" && task.projectId !== null) return false;
      if (projectFilter !== "all" && projectFilter !== "unassigned" && task.projectId !== projectFilter) return false;
      if (statusFilter !== "all" && task.status !== statusFilter) return false;
      if (priorityFilter !== "all" && task.priority !== Number(priorityFilter)) return false;
      if (query && !`${task.issueKey ?? ""} ${task.title} ${task.description}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [tasks, search, showCompleted, completedIds, projectFilter, statusFilter, priorityFilter]);

  const scheduledTasks = filteredTasks.filter((task) => task.startAt !== null || task.dueAt !== null);
  const unscheduledTasks = filteredTasks.filter((task) => task.startAt === null && task.dueAt === null);
  const days = useMemo(() => {
    if (mode === "day" || mode === "timeline") return [cursor];
    if (mode === "week") return Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(cursor), index));
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = startOfWeek(first);
    return Array.from({ length: 42 }, (_, index) => addDays(start, index));
  }, [cursor, mode]);

  const rangeLabel = mode === "month"
    ? new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(cursor)
    : mode === "week"
      ? `${formatShortDate(days[0])} – ${formatLongDate(days[6])}`
      : formatLongDate(cursor);

  const changeRange = (direction: -1 | 1) => {
    setCursor(shiftCalendarCursor(cursor, mode === "timeline" ? "day" : mode, direction));
  };

  const tasksForDay = (day: Date) => scheduledTasks.filter((task) => taskOccursOnDay(task, day)).sort((a, b) => {
    const aTime = a.startAt ?? a.dueAt ?? 0;
    const bTime = b.startAt ?? b.dueAt ?? 0;
    return aTime - bTime || a.order - b.order;
  });

  const handleDrop = async (event: React.DragEvent<HTMLElement>, day: Date, hour?: number, allDay = false) => {
    event.preventDefault();
    setDropDateKey(null);
    const taskId = event.dataTransfer.getData("text/task-workspace-task") || draggingTaskId;
    setDraggingTaskId(null);
    if (!taskId) return;
    try {
      await onScheduleTask(taskId, day, hour, allDay);
      setLocalError(null);
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Could not schedule this task.");
    }
  };

  return <div className="tw-page tw-calendar-page">
    <div className="tw-page-heading tw-calendar-heading">
      <div><div className="tw-eyebrow">WORKSPACE / TIME PLANNING</div><h1>Calendar & Scheduler</h1><p>Plan tasks across your days and keep recurring work moving.</p></div>
      <button className="tw-primary-button" onClick={() => onCreateTask(dateKey(cursor))}>＋ Schedule task</button>
    </div>

    <div className="tw-calendar-toolbar">
      <div className="tw-calendar-nav">
        <button className="tw-small-button" onClick={() => setCursor(startOfDay(new Date()))}>Today</button>
        <button className="tw-icon-button tw-calendar-arrow" aria-label="Previous period" onClick={() => changeRange(-1)}>‹</button>
        <button className="tw-icon-button tw-calendar-arrow" aria-label="Next period" onClick={() => changeRange(1)}>›</button>
        <strong>{rangeLabel}</strong>
      </div>
      <div className="tw-calendar-controls">
        <div className="tw-calendar-view-switch" role="group" aria-label="Calendar view">
          {(["month", "week", "day", "timeline"] as CalendarMode[]).map((value) => <button key={value} className={mode === value ? "is-active" : ""} onClick={() => setMode(value)}>{value === "timeline" ? "Daily Timeline" : value[0].toUpperCase() + value.slice(1)}</button>)}
        </div>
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
      </div>
    </div>
    <div className="tw-calendar-summary">
      <span><i className="tw-calendar-legend-dot is-scheduled"/> {scheduledTasks.length} scheduled</span>
      <span><i className="tw-calendar-legend-dot is-unscheduled"/> {unscheduledTasks.length} unscheduled</span>
      <label><input type="checkbox" checked={showCompleted} onChange={(event) => setShowCompleted(event.target.checked)}/> Show completed</label>
    </div>

    {localError && <div className="tw-error" role="alert">{localError}<button className="tw-error-dismiss" onClick={() => setLocalError(null)}>Dismiss</button></div>}

    {mode === "month" ? <div className="tw-calendar-month">
      <div className="tw-calendar-weekdays">{WEEKDAYS.map((weekday) => <div key={weekday}>{weekday}</div>)}</div>
      <div className="tw-calendar-month-grid">
        {days.map((day) => {
          const dayTasks = tasksForDay(day);
          const isCurrentMonth = day.getMonth() === cursor.getMonth();
          const isToday = sameDay(day, new Date());
          const key = dateKey(day);
          return <div key={key} className={`tw-calendar-day-cell ${!isCurrentMonth ? "is-outside" : ""} ${isToday ? "is-today" : ""} ${dropDateKey === key ? "is-drop-target" : ""}`} onDragOver={(event) => { event.preventDefault(); setDropDateKey(key); }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDropDateKey(null); }} onDrop={(event) => void handleDrop(event, day)}>
            <div className="tw-calendar-day-head"><span>{day.getDate()}</span><button title={`Create task on ${formatLongDate(day)}`} onClick={() => onCreateTask(key)}>＋</button></div>
            <div className="tw-calendar-day-events">
              {dayTasks.slice(0, 3).map((task) => <CalendarTaskChip key={task.id} task={task} day={day} statuses={statuses} priorities={priorities} projects={projects} onSelect={onSelectTask} onDragStart={() => setDraggingTaskId(task.id)} onDragEnd={() => { setDraggingTaskId(null); setDropDateKey(null); }}/>) }
              {dayTasks.length > 3 && <span className="tw-calendar-more">+{dayTasks.length - 3} more</span>}
            </div>
          </div>;
        })}
      </div>
    </div> : mode === "timeline" ? <DailyTimelineView tasks={filteredTasks} projects={projects} statuses={statuses} onSelectTask={onSelectTask} onCreateTask={onCreateTimedTask} onUpdateTask={onUpdateTimedTask} /> : mode === "day" ? <DayTimeline day={cursor} tasks={tasksForDay(cursor)} statuses={statuses} priorities={priorities} projects={projects} onSelectTask={onSelectTask} onCreateTask={onCreateTask} onDropTask={(event, day, hour, allDay) => { void handleDrop(event, day, hour, allDay); }} setDraggingTaskId={setDraggingTaskId} setDropDateKey={setDropDateKey} dropDateKey={dropDateKey} /> : <div className="tw-calendar-time-grid is-week-view">
      {days.map((day) => {
        const dayTasks = tasksForDay(day);
        const key = dateKey(day);
        return <section key={key} className={`tw-calendar-time-day ${sameDay(day, new Date()) ? "is-today" : ""} ${dropDateKey === key ? "is-drop-target" : ""}`} onDragOver={(event) => { event.preventDefault(); setDropDateKey(key); }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDropDateKey(null); }} onDrop={(event) => void handleDrop(event, day)}>
          <header><span>{new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(day)}</span><strong>{day.getDate()}</strong><button onClick={() => onCreateTask(key)} title="Add task">＋</button></header>
          <div className="tw-calendar-time-events">
            {dayTasks.length === 0 ? <div className="tw-calendar-day-empty">Drop a task here or create one.</div> : dayTasks.map((task) => <CalendarTaskChip key={task.id} task={task} day={day} statuses={statuses} priorities={priorities} projects={projects} onSelect={onSelectTask} onDragStart={() => setDraggingTaskId(task.id)} onDragEnd={() => { setDraggingTaskId(null); setDropDateKey(null); }}/>) }
          </div>
        </section>;
      })}
    </div>}

    <section className="tw-calendar-unscheduled">
      <div className="tw-calendar-unscheduled-head"><div><h2>Unscheduled tasks</h2><p>Drag a task onto a date to give it a due date.</p></div><span>{unscheduledTasks.length}</span></div>
      {unscheduledTasks.length === 0 ? <div className="tw-calendar-unscheduled-empty">All visible tasks have a date. Nice work.</div> : <div className="tw-calendar-unscheduled-list">
        {unscheduledTasks.slice(0, 18).map((task) => <div key={task.id} className={`tw-calendar-unscheduled-task ${draggingTaskId === task.id ? "is-dragging" : ""}`} draggable onDragStart={(event) => { setDraggingTaskId(task.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/task-workspace-task", task.id); }} onDragEnd={() => setDraggingTaskId(null)}>
          <span className="tw-calendar-drag-handle">⠿</span><button onClick={() => onSelectTask(task.id)}>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</button><small>{statusLabel(task.status, statuses)}</small>
        </div>)}
        {unscheduledTasks.length > 18 && <span className="tw-muted-small">Showing 18 of {unscheduledTasks.length} unscheduled tasks.</span>}
      </div>}
    </section>
  </div>;
}

function DayTimeline({ day, tasks, statuses, priorities, projects, onSelectTask, onCreateTask, onDropTask, setDraggingTaskId, setDropDateKey, dropDateKey }: {
  day: Date; tasks: Task[]; statuses: TaskStatusDefinition[]; priorities: PriorityDefinition[]; projects: Project[];
  onSelectTask: (taskId: string) => void; onCreateTask: (date: string) => void;
  onDropTask: (event: React.DragEvent<HTMLElement>, day: Date, hour?: number, allDay?: boolean) => void;
  setDraggingTaskId: (id: string | null) => void; setDropDateKey: (key: string | null) => void; dropDateKey: string | null;
}) {
  const key = dateKey(day);
  const allDayTasks = tasks.filter((task) => taskHourOnDay(task, day) === null);
  const timedTasks = tasks.filter((task) => taskHourOnDay(task, day) !== null);
  return <section className="tw-calendar-day-scheduler">
    <header className="tw-calendar-day-scheduler-head"><div><span>{new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(day)}</span><strong>{new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric", year: "numeric" }).format(day)}</strong></div><button className="tw-small-button" onClick={() => onCreateTask(key)}>＋ Add task</button></header>
    <div className={`tw-calendar-all-day ${dropDateKey === `${key}-all-day` ? "is-drop-target" : ""}`} onDragOver={(event) => { event.preventDefault(); setDropDateKey(`${key}-all-day`); }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDropDateKey(null); }} onDrop={(event) => void onDropTask(event, day, undefined, true)}>
      <span>ALL DAY</span><div>{allDayTasks.length ? allDayTasks.map((task) => <CalendarTaskChip key={task.id} task={task} day={day} statuses={statuses} priorities={priorities} projects={projects} onSelect={onSelectTask} onDragStart={() => setDraggingTaskId(task.id)} onDragEnd={() => setDraggingTaskId(null)}/>) : <small>Drop an all-day task here.</small>}</div>
    </div>
    <div className="tw-calendar-hourly-list">
      {Array.from({ length: 24 }, (_, hour) => {
        const hourTasks = timedTasks.filter((task) => taskHourOnDay(task, day) === hour);
        const hourKey = `${key}-${hour}`;
        return <div key={hour} className={`tw-calendar-hour-slot ${dropDateKey === hourKey ? "is-drop-target" : ""}`} onDragOver={(event) => { event.preventDefault(); setDropDateKey(hourKey); }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDropDateKey(null); }} onDrop={(event) => void onDropTask(event, day, hour)}>
          <span className="tw-calendar-hour-label">{formatHour(hour)}</span><div className="tw-calendar-hour-content">{hourTasks.map((task) => <CalendarTaskChip key={task.id} task={task} day={day} statuses={statuses} priorities={priorities} projects={projects} onSelect={onSelectTask} onDragStart={() => setDraggingTaskId(task.id)} onDragEnd={() => setDraggingTaskId(null)}/>)}</div>
        </div>;
      })}
    </div>
  </section>;
}

function CalendarTaskChip({ task, day, statuses, priorities, projects, onSelect, onDragStart, onDragEnd }: {
  task: Task; day: Date; statuses: TaskStatusDefinition[]; priorities: PriorityDefinition[]; projects: Project[];
  onSelect: (taskId: string) => void; onDragStart: () => void; onDragEnd: () => void;
}) {
  const status = statuses.find((item) => item.id === task.status);
  const priority = priorities.find((item) => item.level === task.priority);
  const project = projects.find((item) => item.id === task.projectId);
  const displayTimestamp = taskTimestampOnDay(task, day);
  const hour = taskHourOnDay(task, day);
  const timeLabel = displayTimestamp !== null
    ? formatTaskTime(displayTimestamp, task.startAt !== null || hour !== null)
    : hour !== null ? "Continues" : "";
  return <button type="button" className={`tw-calendar-task-chip ${status?.isCompleted ? "is-completed" : ""}`} style={{ "--task-color": project?.color ?? priority?.color ?? "#827aff" } as React.CSSProperties} draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/task-workspace-task", task.id); onDragStart(); }} onDragEnd={onDragEnd} onClick={() => onSelect(task.id)} title={`${task.issueKey ? `${task.issueKey} · ` : ""}${task.title}${task.description ? ` — ${task.description}` : ""}`}>
    <span className="tw-calendar-task-time">{timeLabel}</span>{task.issueKey && <small className="tw-calendar-task-key">{task.issueKey}</small>}<span className="tw-calendar-task-title">{task.title}</span>
  </button>;
}

function formatHour(hour: number): string { return `${String(hour).padStart(2, "0")}:00`; }

function startOfDay(date: Date): Date { const next = new Date(date); next.setHours(0, 0, 0, 0); return next; }
function startOfWeek(date: Date): Date { const next = startOfDay(date); const mondayOffset = (next.getDay() + 6) % 7; next.setDate(next.getDate() - mondayOffset); return next; }
function addDays(date: Date, count: number): Date { const next = new Date(date); next.setDate(next.getDate() + count); return next; }
function sameDay(a: Date, b: Date): boolean { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
function dateKey(date: Date): string { const pad = (value: number) => String(value).padStart(2, "0"); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
function formatShortDate(date: Date): string { return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date); }
function formatLongDate(date: Date): string { return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(date); }
function formatTaskTime(timestamp: number | null, isTimed = false): string {
  if (timestamp === null) return "";
  const date = new Date(timestamp);
  if (!isTimed && date.getHours() === 0 && date.getMinutes() === 0) return "";
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
}
function statusLabel(status: string, definitions: TaskStatusDefinition[]): string { return definitions.find((item) => item.id === status)?.label ?? status; }
