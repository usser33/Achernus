import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import type { ActivityRecord, GlobalGoal, Project, ProjectGoal, ProjectMilestone, Task, TaskStatusDefinition, TimeEntry } from "../core/models/entities";
import { parsePomodoroEntryNote } from "../domain/time-tracking/pomodoro.mjs";
import { buildWorkspaceTelemetry, getLocalDateOrdinal, getLocalDayBounds, updateWorkspaceTelemetryClock } from "../domain/overview/workspace-telemetry.mjs";
import type { WorkspaceTelemetryMode, WorkspaceTelemetrySettings } from "../domain/overview/workspace-telemetry.mjs";

type TelemetryModule = "overview" | "tasks" | "projects" | "goals" | "time" | "analytics";
interface Props {
  activeModule: string;
  workspaceName: string;
  tasks: Task[];
  projects: Project[];
  milestones: ProjectMilestone[];
  projectGoals: ProjectGoal[];
  globalGoals: GlobalGoal[];
  activityRecords: ActivityRecord[];
  timeEntries: TimeEntry[];
  statuses: TaskStatusDefinition[];
  settings: WorkspaceTelemetrySettings;
  onSettingsChange: (settings: WorkspaceTelemetrySettings) => void;
  onNavigate: (module: TelemetryModule) => void;
  onSelectProject: (projectId: string) => void;
  onSelectTask: (taskId: string) => void;
}

function WorkspaceTelemetryBarComponent({ activeModule, workspaceName, tasks, projects, milestones, projectGoals, globalGoals, activityRecords, timeEntries, statuses, settings, onSettingsChange, onNavigate, onSelectProject, onSelectTask }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayDate, setSelectedDayDate] = useState<number | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const [dockWidth, setDockWidth] = useState(0);
  const completedStatusIds = useMemo(() => new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id)), [statuses]);
  const runningPomodoroEntries = useMemo(() => timeEntries.filter((entry) => entry.endedAt === null && parsePomodoroEntryNote(entry.note)?.status === "running"), [timeEntries]);
  const currentDayStart = getLocalDayBounds(now).start;
  const aggregateSnapshotAt = useMemo(() => Date.now(), [tasks, projects, milestones, projectGoals, globalGoals, activityRecords, timeEntries, statuses, completedStatusIds, weekOffset, currentDayStart]);
  const telemetrySnapshot = useMemo(() => buildWorkspaceTelemetry({ tasks, projects, milestones, projectGoals, globalGoals, activityRecords, timeEntries, statuses, completedStatusIds, now: aggregateSnapshotAt, weekOffset }), [tasks, projects, milestones, projectGoals, globalGoals, activityRecords, timeEntries, statuses, completedStatusIds, aggregateSnapshotAt, weekOffset]);
  const telemetry = useMemo(() => updateWorkspaceTelemetryClock(telemetrySnapshot, runningPomodoroEntries, now), [telemetrySnapshot, runningPomodoroEntries, now]);
  const resolvedMode: WorkspaceTelemetryMode = settings.mode === "auto"
    ? (activeModule === "overview" ? "expanded" : "compact")
    : settings.mode;
  const widthClass = dockWidth <= 0 ? "" : dockWidth < 660 ? "is-width-small" : dockWidth < 900 ? "is-width-narrow" : dockWidth < 1120 ? "is-width-medium" : "";
  const focusIsActive = runningPomodoroEntries.length > 0;
  const weeklyTargetReached = telemetry.weeklyDelivery !== null && telemetry.weeklyDelivery >= 100 && telemetry.scheduledTasks > 0;
  const goalTargetReached = telemetry.globalGoalProgress !== null && telemetry.globalGoalProgress >= 100 && telemetry.measurableGoalCount > 0;
  const milestoneIsImminent = telemetry.nextMilestoneDays !== null && telemetry.nextMilestoneDays >= 0 && telemetry.nextMilestoneDays <= 2;
  const selectedDay = selectedDayDate === null ? null : telemetry.dayRows.find((day) => day.date === selectedDayDate) ?? null;
  const selectedDayBounds = selectedDay ? getLocalDayBounds(selectedDay.date) : null;
  const selectedDayTasks = selectedDayBounds ? tasks.filter((task) => task && task.archivedAt == null && task.status !== "cancelled"
    && typeof task.dueAt === "number" && Number.isFinite(task.dueAt) && task.dueAt >= selectedDayBounds.start && task.dueAt < selectedDayBounds.end) : [];

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 1000);
    const onVisibility = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  useEffect(() => {
    const element = dockRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? element.getBoundingClientRect().width;
      setDockWidth((current) => Math.abs(current - width) >= 2 ? width : current);
    });
    observer.observe(element);
    setDockWidth(element.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, [resolvedMode]);

  useEffect(() => { setSelectedDayDate(null); }, [weekOffset]);

  const clock = useMemo(() => {
    const date = new Date(now);
    return [date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
  }, [now]);
  const liveT = Math.max(0, Math.min(1, telemetry.weekProgress / 100));
  const timelinePoint = pointOnCurve(liveT);
  const currentWeek = weekOffset === 0;
  const modeLabel = settings.mode === "auto" ? "AUTO" : settings.mode.toUpperCase();
  const setMode = (mode: WorkspaceTelemetryMode) => onSettingsChange({ ...settings, mode });
  const toggleMissionGauge = (gauge: "weekly" | "milestones") => {
    const weeklyGaugeMinimized = gauge === "weekly" ? !settings.weeklyGaugeMinimized : settings.weeklyGaugeMinimized;
    const milestoneGaugeMinimized = gauge === "milestones" ? !settings.milestoneGaugeMinimized : settings.milestoneGaugeMinimized;
    onSettingsChange({ ...settings, weeklyGaugeMinimized, milestoneGaugeMinimized, gaugesMinimized: weeklyGaugeMinimized && milestoneGaugeMinimized });
  };
  const milestonesThisWeek = telemetry.milestoneMarkers.reduce((sum, marker) => sum + marker.count, 0);
  const weeklyDeliveryDetail = telemetry.scheduledTasks
    ? `${telemetry.completedScheduledTasks} / ${telemetry.scheduledTasks} TASKS`
    : "NO SCHEDULED TASKS";
  const milestoneProgressDetail = telemetry.totalMilestones
    ? `${telemetry.completedMilestones} / ${telemetry.totalMilestones} COMPLETED`
    : "NO ACTIVE MILESTONES";
  const missionGauges = <div className={`tw-mission-gauges ${widthClass}`} aria-label="Mission gauges" data-gauges-minimized={settings.weeklyGaugeMinimized && settings.milestoneGaugeMinimized}>
    <section className={`tw-mission-gauge-panel tw-mission-gauge-panel--weekly ${settings.weeklyGaugeMinimized ? "is-minimized" : "is-expanded"}`} aria-label="Weekly delivery gauge">
      <div className="tw-mission-gauge-panel-heading">
        <span>TASK TELEMETRY</span>
        <button type="button" onClick={() => toggleMissionGauge("weekly")} aria-expanded={!settings.weeklyGaugeMinimized} aria-label={settings.weeklyGaugeMinimized ? "Expand weekly delivery gauge" : "Minimize weekly delivery gauge"} title={settings.weeklyGaugeMinimized ? "Expand gauge" : "Minimize gauge"}>{settings.weeklyGaugeMinimized ? "⌃" : "−"}</button>
      </div>
      {settings.weeklyGaugeMinimized
        ? <button type="button" className="tw-mission-gauge-compact-readout" onClick={() => onNavigate("tasks")} title="Open weekly task delivery"><span>WEEKLY DELIVERY</span><strong>{telemetry.weeklyDelivery === null ? "—" : `${Math.round(telemetry.weeklyDelivery)}%`}</strong></button>
        : <MissionGauge value={telemetry.weeklyDelivery} label={weekOffset < 0 ? "HISTORICAL DELIVERY" : "WEEKLY DELIVERY"} detail={weeklyDeliveryDetail} onClick={() => onNavigate("tasks")} />}
    </section>
    <section className={`tw-mission-gauge-panel tw-mission-gauge-panel--milestones ${settings.milestoneGaugeMinimized ? "is-minimized" : "is-expanded"}`} aria-label="Milestone progress gauge">
      <div className="tw-mission-gauge-panel-heading">
        <span>PROJECT TELEMETRY</span>
        <button type="button" onClick={() => toggleMissionGauge("milestones")} aria-expanded={!settings.milestoneGaugeMinimized} aria-label={settings.milestoneGaugeMinimized ? "Expand milestone progress gauge" : "Minimize milestone progress gauge"} title={settings.milestoneGaugeMinimized ? "Expand gauge" : "Minimize gauge"}>{settings.milestoneGaugeMinimized ? "⌃" : "−"}</button>
      </div>
      {settings.milestoneGaugeMinimized
        ? <button type="button" className="tw-mission-gauge-compact-readout" onClick={() => telemetry.nextMilestone ? onSelectProject(telemetry.nextMilestone.projectId) : onNavigate("projects")} title="Open milestone management"><span>MILESTONE PROGRESS</span><strong>{telemetry.milestoneProgress === null ? "—" : `${Math.round(telemetry.milestoneProgress)}%`}</strong></button>
        : <MissionGauge value={telemetry.milestoneProgress} label="MILESTONE PROGRESS" detail={milestoneProgressDetail} onClick={() => telemetry.nextMilestone ? onSelectProject(telemetry.nextMilestone.projectId) : onNavigate("projects")} />}
    </section>
  </div>;

  if (resolvedMode === "minimized") {
    return <div className="tw-telemetry-stack">{missionGauges}<div ref={dockRef} className={`tw-telemetry-dock is-minimized ${widthClass} ${focusIsActive ? "has-running-pomodoro" : ""}`} aria-label="Workspace telemetry minimized">
      <button type="button" className="tw-telemetry-minimized-brand" onClick={() => setMode("expanded")} title="Expand Workspace Telemetry"><span className="tw-telemetry-live-dot"/> WORKSPACE TELEMETRY</button>
      <div className="tw-telemetry-minimized-time"><strong>{clock}</strong><span>LOCAL TIME</span></div>
      <div className="tw-telemetry-minimized-week"><strong>{Math.round(telemetry.actualWeekProgress)}%</strong><span>WEEK</span></div>
      {focusIsActive && <span className="tw-telemetry-focus-live-badge">FOCUS LIVE</span>}
      <button type="button" className="tw-telemetry-mode-button" onClick={() => setMode("auto")} title="Return to automatic mode">AUTO</button>
      <button type="button" className="tw-telemetry-expand-button" onClick={() => setMode(activeModule === "overview" ? "expanded" : "compact")} aria-label="Expand telemetry">⌃</button>
    </div></div>;
  }

  if (resolvedMode === "compact") {
    return <div className="tw-telemetry-stack">{missionGauges}<div ref={dockRef} className={`tw-telemetry-dock is-compact ${widthClass} ${focusIsActive ? "has-running-pomodoro" : ""}`} aria-label="Workspace telemetry compact">
      <div className="tw-telemetry-compact-identity"><span className="tw-telemetry-live-dot"/><span>WORKSPACE TELEMETRY</span>{focusIsActive && <b className="tw-telemetry-focus-live-badge">FOCUS</b>}</div>
      <button type="button" className="tw-telemetry-compact-clock" onClick={() => onNavigate("time")} title="Open Time Tracking"><strong>{clock}</strong><small>LOCAL TIME</small></button>
      <button type="button" className="tw-telemetry-compact-metric" onClick={() => onNavigate("tasks")}><strong>{Math.round(telemetry.actualWeekProgress)}%</strong><small>WEEK ELAPSED</small></button>
      <button type="button" className="tw-telemetry-compact-metric" onClick={() => onNavigate("analytics")}><strong>{telemetry.elapsedDays ? formatAverage(telemetry.averageTasksPerDay) : "—"}</strong><small>TASKS / DAY</small></button>
      <button type="button" className="tw-telemetry-compact-metric" onClick={() => onNavigate("projects")}><strong>{pad2(telemetry.activeProjects)}</strong><small>ACTIVE PROJECTS</small></button>
      <button type="button" className="tw-telemetry-compact-metric" onClick={() => onNavigate("goals")}><strong>{telemetry.globalGoalProgress === null ? "—" : `${Math.round(telemetry.globalGoalProgress)}%`}</strong><small>GOALS</small></button>
      <div className="tw-telemetry-compact-actions">
        <button type="button" className="tw-telemetry-mode-button" onClick={() => setMode("auto")} title="Return to automatic mode">{modeLabel}</button>
        <button type="button" className="tw-telemetry-mode-button" onClick={() => setMode("expanded")} title="Expand telemetry">EXPAND</button>
        <button type="button" className="tw-telemetry-mode-button" onClick={() => setMode("minimized")} title="Minimize telemetry">MIN</button>
      </div>
    </div></div>;
  }

  return <div className="tw-telemetry-stack">{missionGauges}<div ref={dockRef} className={`tw-telemetry-dock is-expanded ${weekOffset < 0 ? "is-historical-week" : "is-current-week"} ${widthClass} ${focusIsActive ? "has-running-pomodoro" : ""} ${weeklyTargetReached ? "is-week-target-complete" : ""} ${goalTargetReached ? "is-goal-target-complete" : ""} ${milestoneIsImminent ? "has-imminent-milestone" : ""} ${telemetry.activeProjects === 0 ? "has-no-active-projects" : ""}`} aria-label="Workspace telemetry" role="region" data-focus-active={focusIsActive} data-week-offset={weekOffset} data-milestone-imminent={milestoneIsImminent} data-week-target-reached={weeklyTargetReached} data-goal-target-reached={goalTargetReached}>
    <div className="tw-telemetry-side tw-telemetry-task-side">
      <div className="tw-telemetry-side-heading"><span>TASK TELEMETRY</span><span className="tw-telemetry-side-index">01</span></div>
      <button type="button" className="tw-telemetry-primary-metric" onClick={() => onNavigate("analytics")} title="Open Analytics">
        <span className="tw-telemetry-primary-value">{telemetry.elapsedDays ? formatAverage(telemetry.averageTasksPerDay) : "—"}</span>
        <span className="tw-telemetry-primary-label">AVG. TASKS / DAY</span>
      </button>
      <div className="tw-telemetry-gauge-row">
        <div className="tw-telemetry-side-readouts">
          <button type="button" onClick={() => onNavigate("tasks")}><strong>{weekOffset === 0 ? telemetry.completedToday : telemetry.completedThisWeek}</strong><span>{weekOffset === 0 ? "COMPLETED TODAY" : "WEEK COMPLETIONS"}</span></button>
          <button type="button" onClick={() => onNavigate("analytics")}><strong>{telemetry.completedThisWeek}</strong><span>THIS WEEK</span></button>
        </div>
      </div>
    </div>

    <div className="tw-telemetry-center">
      <div className="tw-telemetry-center-topline">
        <span className={`tw-telemetry-live-label ${weekOffset < 0 ? "is-historical" : ""}`}><i/> WORKSPACE TELEMETRY · {currentWeek ? "LIVE" : "HISTORICAL REVIEW"}{focusIsActive && currentWeek && <b className="tw-telemetry-focus-live-badge">FOCUS LIVE</b>}</span>
        <div className="tw-telemetry-controls">
          <button type="button" onClick={() => setWeekOffset((value) => value - 1)} title="Previous week" aria-label="Previous week">‹</button>
          <span className={currentWeek ? "is-current-week" : "is-historical-week"}>{telemetry.weekLabel}{currentWeek ? " · CURRENT" : " · HISTORY"}</span>
          <button type="button" onClick={() => setWeekOffset((value) => Math.min(0, value + 1))} title="Next week" aria-label="Next week" disabled={currentWeek}>›</button>
          {!currentWeek && <button type="button" className="tw-telemetry-mode-button" onClick={() => setWeekOffset(0)} title="Return to current week">CURRENT</button>}
          <button type="button" className="tw-telemetry-mode-button" onClick={() => setMode("auto")} title="Automatic display mode">{modeLabel}</button>
          <button type="button" className="tw-telemetry-mode-button" onClick={() => setMode("compact")} title="Compact display">COMPACT</button>
          <button type="button" className="tw-telemetry-mode-button" onClick={() => setMode("minimized")} title="Minimize telemetry">MIN</button>
        </div>
      </div>
      <button type="button" className="tw-telemetry-clock-block" onClick={() => onNavigate("time")} title="Open Time Tracking">
        <strong>{clock}</strong>
        <span>LOCAL TIME · LIVE</span>
        <em>{workspaceName.toUpperCase()}</em>
      </button>
      <div className="tw-telemetry-timeline" aria-label={`Weekly timeline: ${telemetry.weekLabel}`}>
        <svg viewBox="0 0 760 128" preserveAspectRatio="none" role="img" aria-label="Weekly trajectory from Monday to Sunday">
          <path d="M16 96 Q380 -38 744 96" className="tw-telemetry-trajectory-shadow"/>
          <path d="M16 96 Q380 -38 744 96" className="tw-telemetry-trajectory"/>
          <path d="M16 96 Q380 -38 744 96" className="tw-telemetry-trajectory-sweep" pathLength={1000}/>
          {telemetry.dayRows.map((day, index) => {
            const point = pointOnCurve(index / 6);
            return <g key={day.date}>
              {day.isToday && <circle cx={point.x} cy={point.y} r="10" className="tw-telemetry-day-halo"/>}
              <circle cx={point.x} cy={point.y} r={day.isToday ? 4.5 : 3.4} className={`tw-telemetry-day-node ${day.isPast ? "is-past" : day.isToday ? "is-today" : "is-future"}`}/>
              <text x={point.x} y="119" className={`tw-telemetry-day-label ${day.isToday ? "is-today" : ""}`}>{day.label}</text>
            </g>;
          })}
          {currentWeek && <g className="tw-telemetry-live-position">
            <circle cx={timelinePoint.x} cy={timelinePoint.y} r="12" className="tw-telemetry-live-halo"/>
            <circle cx={timelinePoint.x} cy={timelinePoint.y} r="4.2" className="tw-telemetry-live-node"/>
            <path d={`M${timelinePoint.x} ${timelinePoint.y - 17} V${Math.max(4, timelinePoint.y - 30)}`} className="tw-telemetry-live-leader"/>
          </g>}
        </svg>
        {telemetry.dayRows.map((day, index) => {
          const point = pointOnCurve(index / 6);
          return <button key={`day-${day.date}`} type="button" className={`tw-telemetry-day-hit ${day.isToday ? "is-today" : ""} ${selectedDayDate === day.date ? "is-selected" : ""}`} style={{ left: `${point.x / 760 * 100}%`, top: `${point.y / 128 * 100}%` }} onClick={() => setSelectedDayDate((value) => value === day.date ? null : day.date)} title={`${new Date(day.date).toLocaleDateString()} · ${day.dueCount} due · ${day.completionCount} completed`} aria-label={`Inspect ${day.label}, ${new Date(day.date).toLocaleDateString()}, ${day.dueCount} tasks due, ${day.completionCount} completed`} aria-pressed={selectedDayDate === day.date}/>
        })}
        {telemetry.milestoneMarkers.map((marker) => {
          const index = Math.max(0, Math.min(6, getLocalDateOrdinal(marker.date) - getLocalDateOrdinal(telemetry.weekStart)));
          const point = pointOnCurve(index / 6);
          const first = marker.items[0];
          const imminent = marker.items.some((item) => { const dueAt = item.dueAt; if (typeof dueAt !== "number" || !Number.isFinite(dueAt) || item.status === "completed") return false; const days = getLocalDateOrdinal(dueAt) - getLocalDateOrdinal(now); return days >= 0 && days <= 2; });
          return <button key={marker.date} type="button" className={`tw-telemetry-milestone-marker ${first.status === "completed" ? "is-completed" : ""} ${imminent ? "is-imminent" : ""}`} style={{ left: `${point.x / 760 * 100}%`, top: `${Math.max(0, point.y / 128 * 66 - 18)}px` }} onClick={() => onSelectProject(first.projectId)} title={marker.items.map((item) => `${item.title} · ${item.projectName}`).join("\n")} aria-label={`${marker.count} milestone${marker.count === 1 ? "" : "s"} on ${new Date(marker.date).toLocaleDateString()}: ${marker.items.map((item) => item.title).join(", ")}`}>
            <span/>{marker.count > 1 && <b>{marker.count}</b>}
          </button>;
        })}
      </div>
      <div className="tw-telemetry-center-footer">
        <div className="tw-telemetry-week-progress-label"><span>WEEK ELAPSED</span><strong>{Math.round(telemetry.weekProgress)}%</strong></div>
        <div className="tw-telemetry-week-progress-track"><span style={{ width: `${telemetry.weekProgress}%` }}/></div>
        <button type="button" className={`tw-telemetry-focus-strip ${focusIsActive && currentWeek ? "is-active" : ""}`} onClick={() => onNavigate("time")} title="Open Time Tracking">
          <span>{focusIsActive && currentWeek ? "FOCUS LIVE" : "FOCUS THIS WEEK"}</span><strong>{formatDuration(telemetry.pomodoro.focusMinutes)}</strong><span>{telemetry.pomodoro.completedSessions} SESSIONS</span><span>{telemetry.pomodoro.treesGrown} FOREST TREES</span>
        </button>
      </div>
      {selectedDay && <div className="tw-telemetry-day-inspector">
        <div className="tw-telemetry-day-inspector-heading">
          <div><strong>{new Date(selectedDay.date).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }).toUpperCase()}</strong><span>{selectedDay.dueCount} DUE · {selectedDay.completionCount} COMPLETED</span></div>
          <button type="button" onClick={() => setSelectedDayDate(null)} aria-label="Close day details">×</button>
        </div>
        {selectedDayTasks.length ? <div className="tw-telemetry-day-task-list">{selectedDayTasks.slice(0, 4).map((task) => <button type="button" key={task.id} onClick={() => onSelectTask(task.id)}><span className={completedStatusIds.has(task.status) ? "is-completed" : ""}>{completedStatusIds.has(task.status) ? "▰" : "▱"}</span><strong>{task.title}</strong><small>{completedStatusIds.has(task.status) ? "COMPLETED" : "PENDING"}</small></button>)}{selectedDayTasks.length > 4 && <span className="tw-telemetry-day-more">+{selectedDayTasks.length - 4} MORE TASKS</span>}</div> : <div className="tw-telemetry-day-empty">NO TASKS SCHEDULED FOR THIS DAY</div>}
        <button type="button" className="tw-telemetry-day-open" onClick={() => onNavigate("tasks")}>OPEN TASK MANAGER ↗</button>
      </div>}
    </div>

    <div className="tw-telemetry-side tw-telemetry-project-side">
      <div className="tw-telemetry-side-heading"><span>PROJECT TELEMETRY</span><span className="tw-telemetry-side-index">02</span></div>
      <button type="button" className="tw-telemetry-primary-metric" onClick={() => onNavigate("projects")} title="Open Projects">
        <span className="tw-telemetry-primary-value">{pad2(telemetry.activeProjects)}</span>
        <span className="tw-telemetry-primary-label">{telemetry.activeProjects === 0 ? "NO ACTIVE PROJECTS" : "ACTIVE PROJECTS"}</span>
      </button>
      <div className="tw-telemetry-project-readouts">
        <button type="button" onClick={() => onNavigate("projects")}><strong>{pad2(milestonesThisWeek)}</strong><span>MILESTONES THIS WEEK</span></button>
        <button type="button" onClick={() => onNavigate("goals")}><strong>{telemetry.globalGoalProgress === null ? "—" : `${Math.round(telemetry.globalGoalProgress)}%`}</strong><span>{goalTargetReached ? "GOALS COMPLETE" : "GOALS PROGRESS"}</span></button>
      </div>
      <button type="button" className={`tw-telemetry-next-milestone ${telemetry.nextMilestoneDays !== null && telemetry.nextMilestoneDays < 0 ? "is-overdue" : ""} ${milestoneIsImminent ? "is-imminent" : ""}` } onClick={() => telemetry.nextMilestone && onSelectProject(telemetry.nextMilestone.projectId)} disabled={!telemetry.nextMilestone}>
        <span>NEXT MILESTONE</span>
        {telemetry.nextMilestone ? <><strong>{telemetry.nextMilestoneDays === 0 ? "DUE TODAY" : telemetry.nextMilestoneDays! < 0 ? `${Math.abs(telemetry.nextMilestoneDays!)}D OVERDUE` : telemetry.nextMilestoneDays! <= 2 ? `${telemetry.nextMilestoneDays}D · APPROACHING` : `${telemetry.nextMilestoneDays}D LEFT`}</strong><small>{telemetry.nextMilestone.title}</small><small>{telemetry.nextMilestone.projectName}</small></> : <strong>NO UPCOMING MILESTONES</strong>}
      </button>
    </div>
  </div></div>;
}

function MissionGauge({ value, label, detail, onClick }: { value: number | null; label: string; detail: string; onClick: () => void }) {
  const percentage = value === null ? 0 : Math.max(0, Math.min(100, value));
  const needleRotation = value === null ? -90 : (percentage - 50) * 1.8;
  const title = value === null ? `${label}: no data available` : `${Math.round(value)}% ${label.toLowerCase()}`;
  return <button type="button" className={`tw-mission-gauge ${value === null ? "is-empty" : ""}`} onClick={onClick} title={`${title} · ${detail}`}>
    <svg viewBox="0 0 176 104" aria-hidden="true">
      <path d="M24 80 A64 64 0 0 1 152 80" className="tw-mission-gauge-track"/>
      <path d="M24 80 A64 64 0 0 1 152 80" className="tw-mission-gauge-value" pathLength={100} style={{ strokeDasharray: `${percentage} 100` }}/>
      {Array.from({ length: 11 }, (_, index) => {
        const angle = Math.PI - (index / 10) * Math.PI;
        const major = index % 2 === 0;
        const innerRadius = major ? 68 : 70;
        const outerRadius = 75;
        return <line key={index} x1={88 + Math.cos(angle) * innerRadius} y1={80 - Math.sin(angle) * innerRadius} x2={88 + Math.cos(angle) * outerRadius} y2={80 - Math.sin(angle) * outerRadius} className={major ? "tw-mission-gauge-tick is-major" : "tw-mission-gauge-tick"}/>;
      })}
      {value !== null && <g className="tw-mission-gauge-needle" style={{ transform: `rotate(${needleRotation}deg)` }}><path d="M88 80 L88 42"/><circle cx="88" cy="80" r="3.2"/></g>}
      <text x="88" y="75" className="tw-mission-gauge-value-label" paintOrder="stroke">{value === null ? "—" : `${Math.round(value)}%`}</text>
    </svg>
    <span className="tw-mission-gauge-label">{label}</span>
    <span className="tw-mission-gauge-detail">{detail}</span>
  </button>;
}

function pointOnCurve(t: number): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * 16 + 2 * u * t * 380 + t * t * 744,
    y: u * u * 96 + 2 * u * t * -38 + t * t * 96
  };
}
function formatAverage(value: number): string { return Number.isFinite(value) ? value.toFixed(1) : "0.0"; }
function pad2(value: number): string { return String(value).padStart(2, "0"); }
function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return hours ? `${hours}H ${pad2(mins)}M` : `${mins}M`;
}

export const WorkspaceTelemetryBar = memo(WorkspaceTelemetryBarComponent);
