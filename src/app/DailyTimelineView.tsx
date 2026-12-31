import React, { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { Project, Task, TaskStatusDefinition } from "../core/models/entities";
import {
  createDailyTimelineWindow,
  projectTasksToTimeline,
  type DailyTimelineWindow,
  type TimelineItemProjection
} from "../domain/tasks/timeline-projection.mjs";
import {
  calculateAnchoredScrollLeft,
  createTimelineLayout,
  getCollapsedCurtainActivity,
  layoutAllDayTimelineItems,
  layoutTimedTimelineItems,
  splitTimedProjectionIntoSegments,
  timeToX,
  xToTime,
  type TimelineLayout,
  type TimelineLaneLayout
} from "../domain/tasks/timeline-layout.mjs";

type TimelinePatch = Pick<Task, "startAt" | "dueAt">;
type ClockFormat = "24h" | "12h";
type TaskGestureKind = "move" | "resize-start" | "resize-end";
type DailyTimelineLaneLayout = TimelineLaneLayout<TimelineItemProjection<Task>>;

interface DailyTimelineViewProps {
  tasks: Task[];
  projects: Project[];
  statuses: TaskStatusDefinition[];
  onSelectTask: (taskId: string) => void;
  onCreateTask: (title: string, startAt: number, dueAt: number) => Promise<void>;
  onUpdateTask: (taskId: string, patch: TimelinePatch) => Promise<void>;
}

interface CreateDraft {
  startAt: number;
  endAt: number;
}

interface TaskChangeDraft {
  taskId: string;
  kind: TaskGestureKind;
  originalStartAt: number;
  originalDueAt: number | null;
  originalVisualEndAt: number;
  nextStartAt: number;
  nextDueAt: number | null;
  nextVisualEndAt: number;
}

interface TaskGesture extends TaskChangeDraft {
  pointerId: number;
  pointerStartX: number;
  pointerAnchorAt: number;
  moved: boolean;
}

interface CreateGesture {
  pointerId: number;
  pointerStartX: number;
  startAt: number;
  endAt: number;
  moved: boolean;
}

const MINUTE_MS = 60 * 1000;
const MIN_EVENT_DURATION_MS = 5 * MINUTE_MS;
const CANVAS_GUTTER = 0;

export function DailyTimelineView({ tasks, projects, statuses, onSelectTask, onCreateTask, onUpdateTask }: DailyTimelineViewProps) {
  const [selectedDate, setSelectedDate] = useState(() => startOfLocalDay(new Date()));
  const [zoomLevel, setZoomLevel] = useState(4);
  const [previousNightCollapsed, setPreviousNightCollapsed] = useState(true);
  const [nextNightCollapsed, setNextNightCollapsed] = useState(true);
  const [snapMinutes, setSnapMinutes] = useState(15);
  const [clockFormat, setClockFormat] = useState<ClockFormat>("24h");
  const [now, setNow] = useState(() => Date.now());
  const [createDraft, setCreateDraft] = useState<CreateDraft | null>(null);
  const [createSelection, setCreateSelection] = useState<CreateDraft | null>(null);
  const [createTitle, setCreateTitle] = useState("");
  const [createStartInput, setCreateStartInput] = useState("");
  const [createEndInput, setCreateEndInput] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskGesturePreview, setTaskGesturePreview] = useState<TaskChangeDraft | null>(null);
  const [pendingTaskChange, setPendingTaskChange] = useState<TaskChangeDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const createGestureRef = useRef<CreateGesture | null>(null);
  const taskGestureRef = useRef<TaskGesture | null>(null);
  const suppressClickRef = useRef(false);
  const previousLayoutRef = useRef<TimelineLayout | null>(null);
  const initialScrollDoneRef = useRef(false);
  const navigationFocusRef = useRef<{ kind: "auto" } | { kind: "minutes"; minutes: number } | null>(null);

  const windowRange = useMemo<DailyTimelineWindow>(() => createDailyTimelineWindow(selectedDate), [selectedDate]);
  const layout = useMemo(() => createTimelineLayout(windowRange, {
    zoomLevel,
    previousNightCollapsed,
    nextNightCollapsed
  }), [windowRange, zoomLevel, previousNightCollapsed, nextNightCollapsed]);

  const projections = useMemo(
    () => projectTasksToTimeline(tasks.filter((task) => task.archivedAt === null), windowRange),
    [tasks, windowRange]
  );
  const allDayItems = useMemo(() => layoutAllDayTimelineItems(projections, layout), [projections, layout]);
  const timedItems = useMemo(() => layoutTimedTimelineItems(projections, layout), [projections, layout]);
  const collapsedActivity = useMemo(() => getCollapsedCurtainActivity(projections, layout), [projections, layout]);
  const fragments = useMemo(() => timedItems.flatMap((entry) => {
    const pieces = splitTimedProjectionIntoSegments(entry.item, layout);
    return pieces.map((piece) => ({ ...piece, laneIndex: entry.laneIndex, laneCount: entry.laneCount, entry }));
  }), [timedItems, layout]);
  const maxLaneCount = timedItems.reduce((maximum, item) => Math.max(maximum, item.laneCount), 0);
  const timedAreaHeight = Math.max(112, 24 + maxLaneCount * 54);
  const allDayRowCount = allDayItems.reduce((maximum, item) => Math.max(maximum, item.rowCount), 0);
  const allDayAreaHeight = Math.max(42, 12 + allDayRowCount * 32);
  const selectedTask = selectedTaskId ? tasks.find((task) => task.id === selectedTaskId) ?? null : null;
  const selectedProject = selectedTask?.projectId ? projects.find((project) => project.id === selectedTask.projectId) ?? null : null;
  const selectedStatus = selectedTask ? statuses.find((status) => status.id === selectedTask.status) ?? null : null;
  const currentTimeX = now >= layout.startAt && now < layout.endAt ? timeToX(now, layout) : null;
  const hourTicks = useMemo(() => buildHourTicks(windowRange), [windowRange]);

  useEffect(() => {
    const handle = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(handle);
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const previous = previousLayoutRef.current;
    if (previous && previous !== layout) {
      const navigationFocus = navigationFocusRef.current;
      if (navigationFocus) {
        const anchor = navigationFocus.kind === "minutes"
          ? localDateAtMinutes(selectedDate, navigationFocus.minutes).getTime()
          : (sameLocalDate(selectedDate, new Date()) ? now : localDateAtHour(selectedDate, 9).getTime());
        const boundedAnchor = clamp(anchor, layout.startAt, layout.endAt);
        viewport.scrollLeft = Math.max(0, timeToX(boundedAnchor, layout) - 180);
        navigationFocusRef.current = null;
      } else {
        // Preserve the timestamp at the viewport center when zoom or curtain state changes.
        // The current-time marker must never pull the user's manually scrolled viewport.
        const centerX = clamp(viewport.scrollLeft + viewport.clientWidth / 2, 0, previous.totalWidth);
        const anchor = xToTime(centerX, previous);
        if (anchor >= layout.startAt && anchor <= layout.endAt) {
          viewport.scrollLeft = calculateAnchoredScrollLeft({
            previousLayout: previous,
            nextLayout: layout,
            anchorTimestamp: anchor,
            currentScrollLeft: viewport.scrollLeft,
            viewportWidth: viewport.clientWidth
          });
        }
      }
    }
    previousLayoutRef.current = layout;
  }, [layout, selectedDate]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || initialScrollDoneRef.current) return;
    const focus = sameLocalDate(selectedDate, new Date()) ? now : localDateAtHour(selectedDate, 9).getTime();
    viewport.scrollLeft = Math.max(0, timeToX(clamp(focus, layout.startAt, layout.endAt), layout) - 180);
    initialScrollDoneRef.current = true;
  }, [layout, now, selectedDate]);

  useEffect(() => {
    if (!createDraft) return;
    setCreateStartInput(toLocalDateTimeInput(createDraft.startAt));
    setCreateEndInput(toLocalDateTimeInput(createDraft.endAt));
    setCreateTitle("");
  }, [createDraft]);

  const goToDate = (date: Date, focus: "auto" | { kind: "minutes"; minutes: number } = "auto") => {
    navigationFocusRef.current = focus === "auto" ? { kind: "auto" } : focus;
    setSelectedDate(startOfLocalDay(date));
    setSelectedTaskId(null);
    setPendingTaskChange(null);
    setTaskGesturePreview(null);
  };

  const shiftDay = (direction: -1 | 1) => {
    const next = new Date(selectedDate);
    next.setDate(next.getDate() + direction);
    const viewport = viewportRef.current;
    const centerTimestamp = viewport
      ? xToTime(clamp(viewport.scrollLeft + viewport.clientWidth / 2, 0, layout.totalWidth), layout)
      : localDateAtHour(selectedDate, 9).getTime();
    const centerDate = new Date(centerTimestamp);
    goToDate(next, { kind: "minutes", minutes: centerDate.getHours() * 60 + centerDate.getMinutes() });
  };

  const getCanvasX = (clientX: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return 0;
    return clamp(clientX - viewport.getBoundingClientRect().left + viewport.scrollLeft, CANVAS_GUTTER, layout.totalWidth);
  };

  const pointerTime = (clientX: number) => xToTime(getCanvasX(clientX), layout);
  const snapTimestamp = (timestamp: number) => Math.round(timestamp / (snapMinutes * MINUTE_MS)) * snapMinutes * MINUTE_MS;

  const beginCreateGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.target !== event.currentTarget || busy) return;
    const startAt = snapTimestamp(pointerTime(event.clientX));
    createGestureRef.current = {
      pointerId: event.pointerId,
      pointerStartX: event.clientX,
      startAt,
      endAt: startAt + 30 * MINUTE_MS,
      moved: false
    };
    setCreateSelection({ startAt, endAt: startAt + 30 * MINUTE_MS });
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const updateCreateGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = createGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (Math.abs(event.clientX - gesture.pointerStartX) > 4) gesture.moved = true;
    const current = snapTimestamp(pointerTime(event.clientX));
    gesture.endAt = current;
    const first = Math.min(gesture.startAt, gesture.endAt);
    const last = Math.max(gesture.startAt, gesture.endAt);
    setCreateSelection({ startAt: first, endAt: Math.max(first + snapMinutes * MINUTE_MS, last) });
  };

  const finishCreateGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = createGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    createGestureRef.current = null;
    setCreateSelection(null);
    const first = gesture.moved ? Math.min(gesture.startAt, gesture.endAt) : gesture.startAt;
    const last = gesture.moved ? Math.max(gesture.startAt, gesture.endAt) : gesture.startAt + 30 * MINUTE_MS;
    setCreateDraft({ startAt: first, endAt: Math.max(first + snapMinutes * MINUTE_MS, last) });
  };

  const beginTaskGesture = <T extends HTMLElement>(event: ReactPointerEvent<T>, entry: DailyTimelineLaneLayout, kind: TaskGestureKind = "move") => {
    if (event.button !== 0 || busy || !entry.item.task) return;
    const task = entry.item.task;
    if (task.startAt === null) return;
    event.stopPropagation();
    const anchor = pointerTime(event.clientX);
    const visualEndAt = entry.item.visualEndAt ?? entry.item.startAt ?? task.startAt;
    taskGestureRef.current = {
      pointerId: event.pointerId,
      pointerStartX: event.clientX,
      pointerAnchorAt: anchor,
      taskId: task.id,
      kind,
      originalStartAt: task.startAt,
      originalDueAt: task.dueAt,
      originalVisualEndAt: visualEndAt,
      nextStartAt: task.startAt,
      nextDueAt: task.dueAt,
      nextVisualEndAt: visualEndAt,
      moved: false
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const updateTaskGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = taskGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (Math.abs(event.clientX - gesture.pointerStartX) > 4) gesture.moved = true;
    if (!gesture.moved) return;
    const delta = Math.round((pointerTime(event.clientX) - gesture.pointerAnchorAt) / (snapMinutes * MINUTE_MS)) * snapMinutes * MINUTE_MS;
    const next: TaskChangeDraft = {
      taskId: gesture.taskId,
      kind: gesture.kind,
      originalStartAt: gesture.originalStartAt,
      originalDueAt: gesture.originalDueAt,
      originalVisualEndAt: gesture.originalVisualEndAt,
      nextStartAt: gesture.originalStartAt,
      nextDueAt: gesture.originalDueAt,
      nextVisualEndAt: gesture.originalVisualEndAt
    };
    if (gesture.kind === "move") {
      next.nextStartAt = gesture.originalStartAt + delta;
      next.nextDueAt = gesture.originalDueAt === null ? null : gesture.originalDueAt + delta;
      next.nextVisualEndAt = gesture.originalVisualEndAt + delta;
    } else if (gesture.kind === "resize-start") {
      next.nextStartAt = Math.min(gesture.originalStartAt + delta, gesture.originalVisualEndAt - MIN_EVENT_DURATION_MS);
    } else {
      next.nextDueAt = Math.max(gesture.originalStartAt + MIN_EVENT_DURATION_MS, gesture.originalVisualEndAt + delta);
      next.nextVisualEndAt = next.nextDueAt;
    }
    gesture.nextStartAt = next.nextStartAt;
    gesture.nextDueAt = next.nextDueAt;
    gesture.nextVisualEndAt = next.nextVisualEndAt;
    setTaskGesturePreview(next);
  };

  const finishTaskGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = taskGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    taskGestureRef.current = null;
    if (!gesture.moved) return;
    suppressClickRef.current = true;
    const changed = gesture.nextStartAt !== gesture.originalStartAt || gesture.nextDueAt !== gesture.originalDueAt;
    if (changed) {
      setPendingTaskChange({
        taskId: gesture.taskId,
        kind: gesture.kind,
        originalStartAt: gesture.originalStartAt,
        originalDueAt: gesture.originalDueAt,
        originalVisualEndAt: gesture.originalVisualEndAt,
        nextStartAt: gesture.nextStartAt,
        nextDueAt: gesture.nextDueAt,
        nextVisualEndAt: gesture.nextVisualEndAt
      });
    }
    setTaskGesturePreview(null);
  };

  const saveCreatedTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!createDraft || !createTitle.trim()) return;
    const startAt = parseLocalDateTimeInput(createStartInput);
    const endAt = parseLocalDateTimeInput(createEndInput);
    if (startAt === null || endAt === null || endAt <= startAt) {
      setError("Choose a valid start and end time. The end must be after the start.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreateTask(createTitle.trim(), startAt, endAt);
      setCreateDraft(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create this task.");
    } finally {
      setBusy(false);
    }
  };

  const confirmTaskChange = async () => {
    if (!pendingTaskChange) return;
    setBusy(true);
    setError(null);
    try {
      await onUpdateTask(pendingTaskChange.taskId, {
        startAt: pendingTaskChange.nextStartAt,
        dueAt: pendingTaskChange.nextDueAt
      });
      setPendingTaskChange(null);
      setSelectedTaskId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this task.");
    } finally {
      setBusy(false);
    }
  };

  const dateInput = toLocalDateInput(selectedDate);
  const timelineLabel = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(selectedDate);

  return <section className="tw-daily-timeline" aria-label="Daily Timeline">
    <div className="tw-daily-toolbar">
      <div className="tw-daily-toolbar-left">
        <button type="button" className="tw-daily-button is-subtle" onClick={() => goToDate(new Date())}>Today</button>
        <button type="button" className="tw-daily-icon-button" aria-label="Previous day" onClick={() => shiftDay(-1)}>‹</button>
        <button type="button" className="tw-daily-icon-button" aria-label="Next day" onClick={() => shiftDay(1)}>›</button>
        <label className="tw-daily-date-picker"><span>{timelineLabel}</span><input aria-label="Choose date" type="date" value={dateInput} onChange={(event) => { if (event.target.value) goToDate(new Date(`${event.target.value}T00:00:00`)); }}/></label>
      </div>
      <div className="tw-daily-toolbar-right">
        <div className="tw-daily-zoom" role="group" aria-label="Timeline zoom">
          <button type="button" aria-label="Zoom out" disabled={zoomLevel <= 1} onClick={() => setZoomLevel((value) => Math.max(1, value - 1))}>−</button>
          <span>{zoomLevel}/7</span>
          <button type="button" aria-label="Zoom in" disabled={zoomLevel >= 7} onClick={() => setZoomLevel((value) => Math.min(7, value + 1))}>＋</button>
          <button type="button" className="tw-daily-reset" onClick={() => setZoomLevel(4)}>Reset</button>
        </div>
        <select aria-label="Snap interval" value={snapMinutes} onChange={(event) => setSnapMinutes(Number(event.target.value))}>
          <option value={5}>5 min</option><option value={10}>10 min</option><option value={15}>15 min</option><option value={30}>30 min</option>
        </select>
        <select aria-label="Time format" value={clockFormat} onChange={(event) => setClockFormat(event.target.value as ClockFormat)}>
          <option value="24h">24h</option><option value="12h">12h</option>
        </select>
      </div>
    </div>

    <div className="tw-daily-heading-row">
      <div><span className="tw-daily-eyebrow">CALENDAR & SCHEDULER / DAILY VIEW</span><h2>{timelineLabel}</h2><p>One continuous day, framed by the night before and the night ahead.</p></div>
      <div className="tw-daily-curtain-actions">
        <button type="button" className="tw-daily-new-block" onClick={() => { const start = snapTimestamp(now >= layout.startAt && now < layout.endAt ? now : localDateAtHour(selectedDate, 9).getTime()); setCreateDraft({ startAt: start, endAt: start + 30 * MINUTE_MS }); }}>＋ New block</button>
        <button type="button" className={previousNightCollapsed ? "is-active" : ""} onClick={() => setPreviousNightCollapsed((value) => !value)} aria-pressed={previousNightCollapsed}>☾ Previous night</button>
        <button type="button" className={nextNightCollapsed ? "is-active" : ""} onClick={() => setNextNightCollapsed((value) => !value)} aria-pressed={nextNightCollapsed}>☾ Next night</button>
      </div>
    </div>

    {error && <div className="tw-daily-error" role="alert">{error}<button type="button" onClick={() => setError(null)}>Dismiss</button></div>}

    <div className="tw-daily-viewport" ref={viewportRef}>
      <div className="tw-daily-canvas" style={{ width: `${layout.totalWidth}px` }}>
        <div className="tw-daily-segment-backdrops" aria-hidden="true">
          {layout.segments.map((segment) => <div key={segment.id} className={`tw-daily-segment is-${segment.kind} ${segment.isCollapsed ? "is-collapsed" : "is-expanded"}`} style={{ left: segment.startX, width: segment.width }}>
            {segment.kind === "night" && <span className="tw-daily-stars"><i/><i/><i/><i/><i/></span>}
          </div>)}
        </div>

        <div className="tw-daily-segment-headings">
          {layout.segments.map((segment) => {
            const activity = collapsedActivity.find((item) => item.segmentId === segment.id);
            return <div key={segment.id} className={`tw-daily-segment-heading is-${segment.kind} ${segment.isCollapsed ? "is-collapsed" : "is-expanded"}`} style={{ left: segment.startX, width: segment.width }}>
              {segment.isCollapsed ? <button type="button" onClick={() => segment.id === "previousNight" ? setPreviousNightCollapsed(false) : setNextNightCollapsed(false)} title="Expand nighttime" aria-label={`Expand ${segment.id === "previousNight" ? "previous" : "next"} night`}>
                <span className="tw-daily-moon">☾</span><strong>NIGHT</strong><span className="tw-daily-night-count">{activity?.count ?? 0}</span><small>EXPAND</small>
              </button> : <div className="tw-daily-expanded-heading"><span>{segment.kind === "day" ? "DAYTIME" : "NIGHTTIME"}</span><strong>{formatTime(segment.startAt, clockFormat)} — {formatTime(segment.endAt, clockFormat)}</strong>{segment.kind === "night" && <button type="button" onClick={() => segment.id === "previousNight" ? setPreviousNightCollapsed(true) : setNextNightCollapsed(true)}>Collapse</button>}</div>}
            </div>;
          })}
        </div>

        <div className="tw-daily-time-axis">
          {hourTicks.filter((tick) => !layout.segments.some((segment) => segment.isCollapsed && tick.timestamp >= segment.startAt && tick.timestamp < segment.endAt)).map((tick) => <div key={tick.timestamp} className="tw-daily-hour-tick" style={{ left: timeToX(tick.timestamp, layout) }}><span>{formatTime(tick.timestamp, clockFormat)}</span></div>)}
        </div>

        <div className="tw-daily-all-day-heading"><span>ALL-DAY</span><small>{allDayItems.length} items</small></div>
        <div className="tw-daily-all-day-track" style={{ height: `${allDayAreaHeight}px` }}>
          {allDayItems.map((entry) => {
            const task = entry.item.task;
            const project = task.projectId ? projects.find((item) => item.id === task.projectId) : null;
            const color = project?.color ?? "var(--tw-accent, #827aff)";
            return <button key={task.id} type="button" className="tw-daily-all-day-event" style={{ left: entry.x, width: Math.max(26, entry.width), top: 6 + entry.rowIndex * 32, "--tw-daily-event-color": color } as CSSProperties} onClick={() => setSelectedTaskId(task.id)} title={task.title}>
              {entry.item.continuesBefore && <span className="tw-daily-continuation is-before"/>}<span>{task.issueKey ? `${task.issueKey} · ` : ""}{task.title}</span>{entry.item.continuesAfter && <span className="tw-daily-continuation is-after"/>}
            </button>;
          })}
          {allDayItems.length === 0 && <span className="tw-daily-all-day-empty">No all-day tasks</span>}
        </div>

        <div className="tw-daily-timed-heading"><span>TIME BLOCKS</span><small>Click or drag across the timeline to schedule a task</small></div>
        <div className="tw-daily-timed-track" style={{ height: `${timedAreaHeight}px` }} onPointerDown={beginCreateGesture} onPointerMove={updateCreateGesture} onPointerUp={finishCreateGesture} onPointerCancel={() => { createGestureRef.current = null; setCreateSelection(null); }}>
          <div className="tw-daily-hour-grid" aria-hidden="true">{hourTicks.filter((tick) => !layout.segments.some((segment) => segment.isCollapsed && tick.timestamp >= segment.startAt && tick.timestamp < segment.endAt)).map((tick) => <i key={tick.timestamp} style={{ left: timeToX(tick.timestamp, layout) }}/>)}</div>
          {fragments.filter((fragment) => !fragment.hiddenByCurtain).map((fragment, index) => {
            const entry = fragment.entry;
            const task = entry.item.task;
            const project = task.projectId ? projects.find((item) => item.id === task.projectId) : null;
            const status = statuses.find((item) => item.id === task.status);
            const color = project?.color ?? "var(--tw-accent, #827aff)";
            const currentPreview = taskGesturePreview?.taskId === task.id ? taskGesturePreview : null;
            let visualLeft = fragment.x;
            let visualWidth = Math.max(fragment.isPoint ? 18 : 30, fragment.width);
            if (currentPreview?.kind === "move") {
              visualLeft += safeTimeToX(currentPreview.nextStartAt, layout) - safeTimeToX(currentPreview.originalStartAt, layout);
            } else if (currentPreview?.kind === "resize-start" && !fragment.continuesBefore) {
              visualLeft = safeTimeToX(currentPreview.nextStartAt, layout);
              visualWidth = Math.max(8, safeTimeToX(fragment.endAt, layout) - visualLeft);
            } else if (currentPreview?.kind === "resize-end" && !fragment.continuesAfter) {
              visualWidth = Math.max(8, safeTimeToX(currentPreview.nextVisualEndAt, layout) - visualLeft);
            }
            const isSelected = selectedTaskId === task.id;
            const style = {
              left: visualLeft,
              top: 12 + fragment.laneIndex * 54,
              width: visualWidth,
              "--tw-daily-event-color": color,
              "--tw-daily-lane-count": fragment.laneCount
            } as CSSProperties;
            return <div key={`${task.id}-${fragment.segmentId}-${index}`} className={`tw-daily-event ${fragment.isPoint ? "is-point" : ""} ${entry.durationSource === "estimated" ? "is-estimated" : ""} ${status?.isCompleted ? "is-completed" : ""} ${isSelected ? "is-selected" : ""} ${currentPreview ? "is-previewing" : ""}`} style={style} role="button" tabIndex={0} aria-label={`${task.title}, ${formatTaskRange(task, clockFormat)}`} onClick={() => { if (suppressClickRef.current) { suppressClickRef.current = false; return; } setSelectedTaskId(task.id); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedTaskId(task.id); } }} onPointerDown={(event) => beginTaskGesture(event, entry)} onPointerMove={updateTaskGesture} onPointerUp={finishTaskGesture} onPointerCancel={() => { taskGestureRef.current = null; setTaskGesturePreview(null); }}>
              {!fragment.continuesBefore && !fragment.isPoint && <span className="tw-daily-resize-handle is-start" data-resize-edge="start" role="presentation" onPointerDown={(event) => beginTaskGesture(event, entry, "resize-start")}/>}
              <span className="tw-daily-event-accent"/>
              <span className="tw-daily-event-time">{formatTaskRange(task, clockFormat)}</span>
              <strong>{task.issueKey ? `${task.issueKey} · ` : ""}{task.title}</strong>
              {entry.durationSource === "estimated" && <small>EST.</small>}
              {fragment.continuesBefore && <span className="tw-daily-continuation is-before"/>}{fragment.continuesAfter && <span className="tw-daily-continuation is-after"/>}
              {!fragment.continuesAfter && !fragment.isPoint && <span className="tw-daily-resize-handle is-end" data-resize-edge="end" role="presentation" onPointerDown={(event) => beginTaskGesture(event, entry, "resize-end")}/>}
            </div>;
          })}
          {createSelection && <div className="tw-daily-selection-ghost" style={{ left: timeToX(createSelection.startAt, layout), width: Math.max(8, timeToX(createSelection.endAt, layout) - timeToX(createSelection.startAt, layout)) }} aria-hidden="true"/>}
          {currentTimeX !== null && <div className="tw-daily-now-marker" style={{ left: currentTimeX }}><span>NOW · {formatTime(now, clockFormat)}</span></div>}
          {fragments.length === 0 && <div className="tw-daily-empty-state">A quiet stretch. Click or drag to create a time block.</div>}
        </div>

        <div className="tw-daily-footer-scale"><span>{formatTime(layout.startAt, clockFormat)}</span><span>{formatTime(layout.endAt, clockFormat)}</span></div>
      </div>
    </div>

    {selectedTask && <div className="tw-daily-quick-popover" role="dialog" aria-label="Task details">
      <div className="tw-daily-popover-main"><span className="tw-daily-eyebrow">{selectedTask.issueKey ?? "TASK DETAILS"}</span><strong>{selectedTask.title}</strong><p>{formatTaskRange(selectedTask, clockFormat)}{selectedProject ? ` · ${selectedProject.name}` : ""}{selectedStatus ? ` · ${selectedStatus.label}` : ""}</p>{selectedTask.description && <small>{selectedTask.description}</small>}</div>
      <div className="tw-daily-popover-actions"><button type="button" onClick={() => onSelectTask(selectedTask.id)}>Open task <span>↗</span></button><button type="button" className="is-quiet" onClick={() => setSelectedTaskId(null)} aria-label="Close details">×</button></div>
    </div>}+
    {pendingTaskChange && <div className="tw-daily-confirm-panel" role="dialog" aria-label="Confirm schedule change">
      <div><span className="tw-daily-eyebrow">CONFIRM SCHEDULE CHANGE</span><strong>{tasks.find((task) => task.id === pendingTaskChange.taskId)?.title ?? "Task"}</strong><p>{formatTimestamp(pendingTaskChange.originalStartAt, clockFormat)} → {formatTimestamp(pendingTaskChange.nextStartAt, clockFormat)}{pendingTaskChange.originalDueAt !== null || pendingTaskChange.nextDueAt !== null ? ` · ${formatTimestamp(pendingTaskChange.originalDueAt ?? pendingTaskChange.originalVisualEndAt, clockFormat)} → ${formatTimestamp(pendingTaskChange.nextDueAt ?? pendingTaskChange.nextVisualEndAt, clockFormat)}` : ""}</p></div>
      <div><button type="button" className="tw-daily-button is-subtle" disabled={busy} onClick={() => setPendingTaskChange(null)}>Cancel</button><button type="button" className="tw-daily-button is-primary" disabled={busy} onClick={() => void confirmTaskChange()}>{busy ? "Saving…" : "Confirm change"}</button></div>
    </div>}

    {createDraft && <div className="tw-daily-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateDraft(null); }}>
      <form className="tw-daily-create-dialog" role="dialog" aria-modal="true" aria-labelledby="tw-daily-create-title" onSubmit={(event) => void saveCreatedTask(event)}>
        <div className="tw-daily-dialog-heading"><div><span className="tw-daily-eyebrow">NEW SCHEDULED TASK</span><h3 id="tw-daily-create-title">Create time block</h3></div><button type="button" onClick={() => setCreateDraft(null)} aria-label="Close">×</button></div>
        <label>Task title<input autoFocus value={createTitle} onChange={(event) => setCreateTitle(event.target.value)} placeholder="What needs to happen?" required maxLength={180}/></label>
        <div className="tw-daily-time-fields"><label>Starts<input type="datetime-local" value={createStartInput} onChange={(event) => setCreateStartInput(event.target.value)} required/></label><label>Ends<input type="datetime-local" value={createEndInput} onChange={(event) => setCreateEndInput(event.target.value)} required/></label></div>
        <p className="tw-daily-dialog-note">The selected times are prefilled. You can adjust them before saving.</p>
        <div className="tw-daily-dialog-actions"><button type="button" className="tw-daily-button is-subtle" onClick={() => setCreateDraft(null)}>Cancel</button><button type="submit" className="tw-daily-button is-primary" disabled={busy || !createTitle.trim()}>{busy ? "Creating…" : "Create task"}</button></div>
      </form>
    </div>}
  </section>;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function localDateAtHour(date: Date, hour: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, 0, 0, 0);
}

function localDateAtMinutes(date: Date, minutes: number): Date {
  const safeMinutes = clamp(minutes, 0, 1439);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(safeMinutes / 60), safeMinutes % 60, 0, 0);
}

function sameLocalDate(left: Date, right: Date): boolean {
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate();
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function safeTimeToX(timestamp: number, layout: TimelineLayout): number {
  return timeToX(clamp(timestamp, layout.startAt, layout.endAt), layout);
}

function buildHourTicks(windowRange: DailyTimelineWindow): Array<{ timestamp: number }> {
  const ticks: Array<{ timestamp: number }> = [];
  const cursor = new Date(windowRange.startAt);
  cursor.setMinutes(0, 0, 0);
  let timestamp = cursor.getTime();
  if (timestamp < windowRange.startAt) timestamp += 60 * MINUTE_MS;
  let guard = 0;
  while (timestamp < windowRange.endAt && guard < 40) {
    ticks.push({ timestamp });
    timestamp += 60 * MINUTE_MS;
    guard += 1;
  }
  return ticks;
}

function toLocalDateInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toLocalDateTimeInput(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseLocalDateTimeInput(value: string): number | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.getTime() : null;
}

function formatTime(timestamp: number, format: ClockFormat): string {
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: format === "12h" }).format(new Date(timestamp));
}

function formatTimestamp(timestamp: number, format: ClockFormat): string {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: format === "12h" }).format(new Date(timestamp));
}

function formatTaskRange(task: Task, format: ClockFormat): string {
  if (task.startAt === null) return task.dueAt === null ? "Unscheduled" : `Due ${formatTimestamp(task.dueAt, format)}`;
  const start = formatTimestamp(task.startAt, format);
  return task.dueAt === null ? start : `${start} – ${formatTimestamp(task.dueAt, format)}`;
}
