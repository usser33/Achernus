import React, { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { App } from "obsidian";
import { confirmWithModal } from "../platform/obsidian/NativeDialogs";
import { createPortal } from "react-dom";
import type { PriorityDefinition, Project, Task, TaskStatusDefinition, TimeEntry } from "../core/models/entities";
import type { TimeTrackingService } from "../domain/tasks/TimeTrackingService.mjs";
import type { WorkspaceSkinId } from "../domain/skins/skin-registry.mjs";
import { formatDuration, formatMinutes } from "../domain/tasks/time-tracking.mjs";
import { getPomodoroEntryLabel, getPomodoroUserNote, parsePomodoroEntryNote, summarizePomodoroEntries, createPomodoroEntryNote, splitPomodoroCountdown } from "../domain/time-tracking/pomodoro.mjs";
import {
  buildTimeTrackingDashboard, formatTrackingDelta, shiftTimeTrackingAnchor,
  type TimeTrackingDashboardPeriod
} from "../domain/time-tracking/time-dashboard.mjs";

interface Props {
  app: App;
  tasks: Task[];
  projects: Project[];
  entries: TimeEntry[];
  statuses: TaskStatusDefinition[];
  priorities: PriorityDefinition[];
  timeTrackingService: TimeTrackingService;
  search: string;
  onSelectTask: (taskId: string) => void;
  workspaceSkin: WorkspaceSkinId;
}

const PERIODS: Array<{ id: TimeTrackingDashboardPeriod; label: string }> = [
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "season", label: "This quarter" },
  { id: "year", label: "This year" },
  { id: "all", label: "All time" }
];

export function TimeManagementView({
  app, tasks, projects, entries, statuses, priorities, timeTrackingService, search, onSelectTask, workspaceSkin
}: Props) {
  const [now, setNow] = useState(Date.now());
  const [period, setPeriod] = useState<TimeTrackingDashboardPeriod>("month");
  const [anchor, setAnchor] = useState(() => localDayStart(Date.now()));
  const [projectFilter, setProjectFilter] = useState("all");
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [timerNote, setTimerNote] = useState("");
  const [showEditor, setShowEditor] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [formTaskId, setFormTaskId] = useState("");
  const [formDate, setFormDate] = useState(toDateInput(Date.now() - 60 * 60000));
  const [formEndDate, setFormEndDate] = useState(toDateInput(Date.now()));
  const [formStart, setFormStart] = useState(toTimeInput(Date.now() - 60 * 60000));
  const [formEnd, setFormEnd] = useState(toTimeInput(Date.now()));
  const [formNote, setFormNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showAllEntries, setShowAllEntries] = useState(false);
  const [pomodoroDuration, setPomodoroDuration] = useState(readPomodoroDuration);
  const [pomodoroNote, setPomodoroNote] = useState("");
  const [pomodoroFullscreen, setPomodoroFullscreen] = useState(false);
  const [fullscreenSessionId, setFullscreenSessionId] = useState<string | null>(null);
  const [fullscreenEntrySnapshot, setFullscreenEntrySnapshot] = useState<TimeEntry | null>(null);
  const completingPomodoroRef = useRef<string | null>(null);

  const activeEntry = entries.find((entry) => entry.endedAt === null) ?? null;
  const activePomodoro = activeEntry ? parsePomodoroEntryNote(activeEntry.note) : null;
  const activePomodoroEndAt = activeEntry && activePomodoro?.status === "running"
    ? activeEntry.startedAt + activePomodoro.durationMinutes * 60000 : null;
  const pomodoroRemainingSeconds = activePomodoroEndAt === null
    ? null : Math.max(0, Math.ceil((activePomodoroEndAt - now) / 1000));
  const pomodoroProgress = activeEntry && activePomodoroEndAt !== null && activePomodoro
    ? Math.min(100, Math.max(0, (now - activeEntry.startedAt) / (activePomodoro.durationMinutes * 60000) * 100)) : 0;
  const pomodoroForest = entries.filter((entry) => parsePomodoroEntryNote(entry.note)?.status === "completed").sort((a, b) => a.startedAt - b.startedAt);
  const activeTask = activeEntry ? tasks.find((task) => task.id === activeEntry.taskId) ?? null : null;
  const fullscreenEntry = fullscreenSessionId
    ? entries.find((entry) => entry.id === fullscreenSessionId) ?? (fullscreenEntrySnapshot?.id === fullscreenSessionId ? fullscreenEntrySnapshot : null)
    : null;
  const fullscreenMetadata = fullscreenEntry ? parsePomodoroEntryNote(fullscreenEntry.note) : null;
  const fullscreenTask = fullscreenEntry ? tasks.find((task) => task.id === fullscreenEntry.taskId) ?? null : null;
  const fullscreenProject = fullscreenTask?.projectId ? projects.find((project) => project.id === fullscreenTask.projectId) ?? null : null;
  const fullscreenDurationSeconds = (fullscreenMetadata?.durationMinutes ?? pomodoroDuration) * 60;
  const fullscreenIsRunning = !!fullscreenEntry && fullscreenEntry.endedAt === null && fullscreenMetadata?.status === "running";
  const fullscreenElapsedSeconds = fullscreenEntry
    ? Math.max(0, Math.floor(((fullscreenEntry.endedAt ?? now) - fullscreenEntry.startedAt) / 1000))
    : 0;
  const fullscreenRemainingSeconds = fullscreenMetadata?.status === "completed"
    ? 0 : Math.max(0, fullscreenDurationSeconds - fullscreenElapsedSeconds);
  const fullscreenTimerParts = splitPomodoroCountdown(fullscreenRemainingSeconds);
  const fullscreenProgress = fullscreenDurationSeconds > 0
    ? Math.min(100, Math.max(0, fullscreenElapsedSeconds / fullscreenDurationSeconds * 100)) : 0;
  const fullscreenTodayStart = localDayStart(now);
  const fullscreenTomorrowStart = nextLocalDayStart(now);
  const fullscreenWeekStart = localWeekStart(now);
  const fullscreenNextWeekStart = new Date(fullscreenWeekStart);
  fullscreenNextWeekStart.setDate(fullscreenNextWeekStart.getDate() + 7);
  const fullscreenDailySummary = useMemo(
    () => summarizePomodoroEntries(entries, fullscreenTodayStart, fullscreenTomorrowStart, now),
    [entries, fullscreenTodayStart, fullscreenTomorrowStart, now]
  );
  const fullscreenWeeklySummary = useMemo(
    () => summarizePomodoroEntries(entries, fullscreenWeekStart, fullscreenNextWeekStart.getTime(), now),
    [entries, fullscreenWeekStart, fullscreenNextWeekStart.getTime(), now]
  );
  const liveTasks = tasks.filter((task) => task.archivedAt === null);
  const query = search.trim().toLocaleLowerCase();

  useEffect(() => {
    if (!pomodoroFullscreen) return;
    document.body.classList.add("tw-pomodoro-fullscreen-active");
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPomodoroFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.classList.remove("tw-pomodoro-fullscreen-active");
    };
  }, [pomodoroFullscreen]);

  useEffect(() => {
    if (!activeEntry) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [activeEntry?.id]);

  useEffect(() => {
    if (!activeEntry || activePomodoro?.status !== "running" || activePomodoroEndAt === null || now < activePomodoroEndAt) return;
    if (completingPomodoroRef.current === activeEntry.id) return;
    completingPomodoroRef.current = activeEntry.id;
    setBusy(true);
    setLocalError(null);
    void timeTrackingService.completePomodoroTimer(activeEntry.id)
      .catch((error) => setLocalError(error instanceof Error ? error.message : "Could not complete the Pomodoro session."))
      .finally(() => { completingPomodoroRef.current = null; setBusy(false); });
  }, [activeEntry?.id, activePomodoro?.status, activePomodoroEndAt, now, timeTrackingService]);

  const report = useMemo(() => buildTimeTrackingDashboard({
    tasks, projects, entries, statuses, priorities, period, anchor, projectId: projectFilter, now
  }), [tasks, projects, entries, statuses, priorities, period, anchor, projectFilter, now]);
  const pomodoroScopeEntries = useMemo(() => {
    if (projectFilter === "all") return entries;
    const scopedTaskIds = new Set(tasks.filter((task) => task.projectId === projectFilter).map((task) => task.id));
    return entries.filter((entry) => scopedTaskIds.has(entry.taskId));
  }, [entries, tasks, projectFilter]);
  const pomodoroPeriodSummary = useMemo(() => summarizePomodoroEntries(pomodoroScopeEntries, report.start, report.end, now), [pomodoroScopeEntries, report.start, report.end, now]);

  const inToday = useMemo(() => {
    const todayStart = localDayStart(now);
    return todayStart >= report.start && todayStart < report.end;
  }, [now, report.start, period]);

  const previousPeriod = () => setAnchor((value) => shiftTimeTrackingAnchor(value, period, -1));
  const nextPeriod = () => setAnchor((value) => shiftTimeTrackingAnchor(value, period, 1));
  const goToday = () => setAnchor(localDayStart(now));

  const startTimer = async () => {
    if (!selectedTaskId || busy || activeEntry) return;
    setBusy(true); setLocalError(null);
    try { await timeTrackingService.startTimer(selectedTaskId, timerNote); setTimerNote(""); }
    catch (error) { setLocalError(error instanceof Error ? error.message : "Could not start the timer."); }
    finally { setBusy(false); }
  };

  const stopTimer = async () => {
    if (!activeEntry || busy) return;
    setBusy(true); setLocalError(null);
    try {
      if (activePomodoro?.status === "running") await timeTrackingService.abandonPomodoroTimer(activeEntry.id);
      else await timeTrackingService.stopTimer(activeEntry.id);
    } catch (error) { setLocalError(error instanceof Error ? error.message : "Could not stop the timer."); }
    finally { setBusy(false); }
  };

  const startPomodoro = async (openFullscreen = false) => {
    if (!selectedTaskId || busy || activeEntry) return;
    setBusy(true); setLocalError(null);
    try {
      const createdEntry = await timeTrackingService.startPomodoroTimer(selectedTaskId, pomodoroDuration, pomodoroNote);
      setPomodoroNote("");
      if (openFullscreen) {
        setFullscreenSessionId(createdEntry.id);
        setFullscreenEntrySnapshot(createdEntry);
        setPomodoroFullscreen(true);
      }
    } catch (error) { setLocalError(error instanceof Error ? error.message : "Could not start the Pomodoro session."); }
    finally { setBusy(false); }
  };

  const openActivePomodoroFullscreen = () => {
    if (!activeEntry || activePomodoro?.status !== "running") return;
    setFullscreenSessionId(activeEntry.id);
    setFullscreenEntrySnapshot(activeEntry);
    setPomodoroFullscreen(true);
  };

  const closePomodoroFullscreen = () => setPomodoroFullscreen(false);

  const changePomodoroDuration = (minutes: number) => {
    setPomodoroDuration(minutes);
    try { window.localStorage.setItem("achernus.pomodoro.duration", String(minutes)); } catch { /* Storage can be unavailable in restricted vaults. */ }
  };

  const openNewEntry = () => {
    setEditingEntryId(null);
    setFormTaskId(selectedTaskId || liveTasks[0]?.id || "");
    const end = Date.now(); const start = end - 60 * 60000;
    setFormDate(toDateInput(start)); setFormEndDate(toDateInput(end));
    setFormStart(toTimeInput(start)); setFormEnd(toTimeInput(end)); setFormNote("");
    setShowEditor(true); setLocalError(null);
  };

  const openEditEntry = (entry: TimeEntry) => {
    if (entry.endedAt === null) return;
    setEditingEntryId(entry.id); setFormTaskId(entry.taskId);
    setFormDate(toDateInput(entry.startedAt)); setFormEndDate(toDateInput(entry.endedAt));
    setFormStart(toTimeInput(entry.startedAt)); setFormEnd(toTimeInput(entry.endedAt));
    setFormNote(getPomodoroUserNote(entry.note)); setShowEditor(true); setLocalError(null);
  };

  const saveEntry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const startedAt = combineLocalDateTime(formDate, formStart);
    const endedAt = combineLocalDateTime(formEndDate, formEnd);
    if (!formTaskId || startedAt === null || endedAt === null) {
      setLocalError("Choose a task and valid start/end times."); return;
    }
    setBusy(true); setLocalError(null);
    try {
      const editedEntry = editingEntryId ? entries.find((entry) => entry.id === editingEntryId) : null;
      const existingPomodoro = editedEntry ? parsePomodoroEntryNote(editedEntry.note) : null;
      const savedNote = existingPomodoro
        ? createPomodoroEntryNote(existingPomodoro.durationMinutes, existingPomodoro.status, formNote)
        : formNote;
      if (editingEntryId) await timeTrackingService.updateManualEntry(editingEntryId, { taskId: formTaskId, startedAt, endedAt, note: savedNote });
      else await timeTrackingService.addManualEntry({ taskId: formTaskId, startedAt, endedAt, note: formNote });
      setShowEditor(false);
    } catch (error) { setLocalError(error instanceof Error ? error.message : "Could not save the time entry."); }
    finally { setBusy(false); }
  };

  const deleteEntry = async (entry: TimeEntry) => {
    if (entry.endedAt === null) return;
    const confirmed = await confirmWithModal(app, { title: "Delete time entry?", message: "Delete this time entry? The tracked total for this task will be recalculated.", confirmLabel: "Delete" });
    if (!confirmed) return;
    setLocalError(null);
    try { await timeTrackingService.deleteEntry(entry.id); }
    catch (error) { setLocalError(error instanceof Error ? error.message : "Could not delete the time entry."); }
  };

  const exportCsv = () => {
    const rows: Array<Array<string | number>> = [
      ["Time Tracking report", report.label],
      ["Project", projectFilter === "all" ? "All projects" : projects.find((item) => item.id === projectFilter)?.name ?? "Unknown project"],
      ["Tracked minutes (includes Pomodoro)", Math.round(report.trackedMinutes * 100) / 100],
      ["Pomodoro focus minutes", Math.round(pomodoroPeriodSummary.focusMinutes * 100) / 100],
      ["Pomodoro sessions completed", pomodoroPeriodSummary.completedSessionsInRange],
      ["Forest trees grown", pomodoroForest.length],
      ["Active days", report.activeDays],
      ["Average minutes per active day", Math.round(report.dailyAverageMinutes * 100) / 100],
      ["Current streak", report.currentStreak],
      ["Open tasks", report.openTasks.length],
      ["Completed in period", report.doneTasks.length],
      ["Overdue tasks", report.overdueTasks.length],
      [],
      ["Date", "Task", "Project", "Started", "Ended", "Minutes", "Note"],
      ...report.entriesInRange.map((entry) => {
        const task = tasks.find((item) => item.id === entry.taskId);
        return [
          toDateInput(entry.startedAt), task?.title ?? "Deleted task",
          task?.projectId ? projects.find((item) => item.id === task.projectId)?.name ?? "Archived project" : "Personal",
          new Date(entry.startedAt).toISOString(),
          entry.endedAt === null ? "" : new Date(entry.endedAt).toISOString(),
          Math.round(entry.minutesInRange * 100) / 100, [getPomodoroEntryLabel(entry.note), getPomodoroUserNote(entry.note)].filter(Boolean).join(" · ")
        ];
      })
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchorElement = document.body.createEl("a");
    anchorElement.href = url;
    anchorElement.download = `achernus-time-tracking-${new Date(now).toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchorElement); anchorElement.click(); anchorElement.remove(); URL.revokeObjectURL(url);
  };

  const sessionEntries = useMemo(() => {
    return report.entriesInRange.filter((entry) => {
      if (!query) return true;
      const task = tasks.find((item) => item.id === entry.taskId);
      const project = task?.projectId ? projects.find((item) => item.id === task.projectId) : null;
      return `${task?.title ?? "Deleted task"} ${getPomodoroUserNote(entry.note)} ${getPomodoroEntryLabel(entry.note)} ${project?.name ?? ""}`.toLocaleLowerCase().includes(query);
    });
  }, [report.entriesInRange, tasks, projects, query]);

  const filteredTopTasks = report.topTasks.filter((task) => !query || `${task.issueKey ?? ""} ${task.title} ${task.projectName}`.toLocaleLowerCase().includes(query));
  const maxDayMinutes = Math.max(1, ...report.dayBuckets.map((item) => item.minutes));
  const maxProjectMinutes = Math.max(1, ...report.projectRows.map((item) => item.minutes));
  const maxTaskMinutes = Math.max(1, ...report.topTasks.map((item) => item.minutes));
  const maxStatusCount = Math.max(1, ...report.statusDistribution.map((item) => item.count));
  const maxPriorityCount = Math.max(1, ...report.priorityDistribution.map((item) => item.count));
  const visibleEntries = showAllEntries ? sessionEntries : sessionEntries.slice(0, 12);

  return (
    <div className="tw-page tw-time-page tw-time-dashboard">
      <div className="tw-page-heading tw-time-dashboard-heading">
        <div>
          <div className="tw-eyebrow">PERSONAL OPERATIONS / TIME TRACKING</div>
          <h1>Time Tracking</h1>
          <p>See where your time went, how consistently you worked and what needs attention.</p>
        </div>
        <div className="tw-time-heading-actions">
          <span className="tw-date-chip">{report.label}</span>
          <button className="tw-secondary-button" onClick={exportCsv}>↓ Export report</button>
          <button className="tw-primary-button" onClick={openNewEntry}>＋ Log time</button>
        </div>
      </div>

      {localError && <div className="tw-error" role="alert">{localError}<button type="button" className="tw-error-dismiss" onClick={() => setLocalError(null)}>Dismiss</button></div>}

      <div className="tw-time-dashboard-toolbar">
        <div className="tw-time-dashboard-toolbar-main">
          <select className="tw-field-input tw-time-period-select" value={period} onChange={(event) => { setPeriod(event.target.value as TimeTrackingDashboardPeriod); setAnchor(localDayStart(now)); }}>
            {PERIODS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <div className="tw-time-period-nav" aria-label="Navigate time period">
            <button type="button" title="Previous period" aria-label="Previous period" disabled={period === "all"} onClick={previousPeriod}>‹</button>
            <strong>{report.label}</strong>
            <button type="button" title="Next period" aria-label="Next period" disabled={period === "all"} onClick={nextPeriod}>›</button>
            <button type="button" className="tw-time-today-button" disabled={period === "all" || inToday} onClick={goToday}>Today</button>
          </div>
        </div>
        <select className="tw-field-input tw-time-project-filter" value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)} aria-label="Filter time tracking by project">
          <option value="all">All projects</option>
          {projects.filter((project) => project.archivedAt === null).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </div>

      <section className={`tw-time-active ${activeEntry ? "is-running" : ""}`}>
        <div className="tw-time-active-copy">
          <div className="tw-eyebrow">{activeEntry ? "CURRENT SESSION / TIMER RUNNING" : "TIME TRACKER / READY"}</div>
          <h2>{activeEntry ? (activeTask?.title ?? "Running session") : "What are you working on?"}</h2>
          <p>{activeEntry ? (activePomodoro?.status === "running" ? `Pomodoro focus · ${activePomodoro.durationMinutes} minutes. Your tree is growing.` : getPomodoroUserNote(activeEntry.note) || "Your session is being tracked locally.") : "Start a timer or add a completed session manually."}</p>
          {activeEntry && <div className="tw-time-active-meta"><span>{activeTask?.projectId ? projects.find((project) => project.id === activeTask.projectId)?.name ?? "Project" : "Personal task"}</span><span>Started {formatClock(activeEntry.startedAt)}</span></div>}
        </div>
        <div className="tw-time-live-controls">
          <div className="tw-time-live-clock">{activeEntry ? formatDuration((now - activeEntry.startedAt) / 60000) : "00:00:00"}</div>
          {activeEntry
            ? <button className="tw-time-stop" onClick={() => void stopTimer()} disabled={busy}>{activePomodoro?.status === "running" ? "■ Abandon focus" : "■ Stop timer"}</button>
            : <div className="tw-time-start-controls">
                <select className="tw-field-input" value={selectedTaskId} onChange={(event) => setSelectedTaskId(event.target.value)} aria-label="Choose a task">
                  <option value="">Choose a task…</option>
                  {liveTasks.map((task) => <option key={task.id} value={task.id}>{task.issueKey ? `${task.issueKey} — ` : ""}{task.title}</option>)}
                </select>
                <input className="tw-field-input" value={timerNote} onChange={(event) => setTimerNote(event.target.value)} placeholder="What are you working on? (optional)" maxLength={180}/>
                <button className="tw-time-start" onClick={() => void startTimer()} disabled={busy || !selectedTaskId}>▶ Start timer</button>
              </div>}
        </div>
      </section>

      <section className={`tw-panel tw-pomodoro-panel ${activePomodoro?.status === "running" ? "is-growing" : ""}`}>
        <div className="tw-pomodoro-console">
          <div className="tw-pomodoro-heading">
            <span className="tw-pomodoro-eyebrow">FOCUS MODE / FOREST ENGINE</span>
            <h2>Grow your forest</h2>
            <p>Complete a focus session to plant a new tree. Your focus time is added to Time Tracking and Analytics.</p>
          </div>
          <div className="tw-pomodoro-ring" style={{ background: `conic-gradient(#78d7a6 ${activePomodoro?.status === "running" ? pomodoroProgress : 0}%, rgba(128,145,166,.15) 0)` }}>
            <div className="tw-pomodoro-ring-inner">
              <strong>{activePomodoro?.status === "running" && pomodoroRemainingSeconds !== null ? formatCountdown(pomodoroRemainingSeconds) : `${String(pomodoroDuration).padStart(2, "0")}:00`}</strong>
              <span>{activePomodoro?.status === "running" ? "FOCUS REMAINING" : "FOCUS SESSION"}</span>
            </div>
          </div>
          {activePomodoro?.status === "running" ? <div className="tw-pomodoro-session-status"><span className="tw-pomodoro-live-dot"/>Growing a tree for <strong>{activePomodoro.durationMinutes} minutes</strong><small>{activeTask?.title ?? "Selected task"}</small><button type="button" className="tw-pomodoro-fullscreen-open" onClick={openActivePomodoroFullscreen}>⛶ Open fullscreen focus</button></div> : <div className="tw-pomodoro-setup">
            <div className="tw-pomodoro-presets" aria-label="Pomodoro duration">
              {[15, 25, 45, 60].map((minutes) => <button type="button" key={minutes} className={pomodoroDuration === minutes ? "is-active" : ""} onClick={() => changePomodoroDuration(minutes)} disabled={!!activeEntry}>{minutes} min</button>)}
            </div>
            <select className="tw-field-input" value={selectedTaskId} onChange={(event) => setSelectedTaskId(event.target.value)} aria-label="Task for Pomodoro" disabled={!!activeEntry}>
              <option value="">Choose a task to focus on…</option>
              {liveTasks.map((task) => <option key={task.id} value={task.id}>{task.issueKey ? `${task.issueKey} — ` : ""}{task.title}</option>)}
            </select>
            <input className="tw-field-input" value={pomodoroNote} onChange={(event) => setPomodoroNote(event.target.value)} placeholder="Focus intention (optional)" maxLength={180} disabled={!!activeEntry}/>
            <div className="tw-pomodoro-start-actions">
              <button type="button" className="tw-pomodoro-start" onClick={() => void startPomodoro(false)} disabled={busy || !!activeEntry || !selectedTaskId}>🌱 Plant focus tree</button>
              <button type="button" className="tw-pomodoro-start-fullscreen" onClick={() => void startPomodoro(true)} disabled={busy || !!activeEntry || !selectedTaskId}>⛶ Start in fullscreen</button>
            </div>
            {activeEntry && <small className="tw-pomodoro-disabled-note">Stop the current timer before starting a Pomodoro.</small>}
          </div>}
        </div>
        <aside className="tw-pomodoro-forest">
          <div className="tw-pomodoro-forest-heading"><div><span className="tw-pomodoro-eyebrow">YOUR PERSONAL GROVE</span><h3>Forest</h3></div><strong>{pomodoroForest.length}<small> trees</small></strong></div>
          <div className="tw-pomodoro-tree-grid" aria-label={`${pomodoroForest.length} completed Pomodoro trees`}>
            {pomodoroForest.slice(-12).map((entry, index) => {
              const metadata = parsePomodoroEntryNote(entry.note);
              const size = (metadata?.durationMinutes ?? 25) >= 45 ? "is-large" : (metadata?.durationMinutes ?? 25) <= 15 ? "is-small" : "is-medium";
              return <div className="tw-pomodoro-tree-cell" key={entry.id} title={`Tree ${pomodoroForest.length - Math.min(12, pomodoroForest.length) + index + 1} · ${metadata?.durationMinutes ?? 25} minute focus`}><span className={`tw-pomodoro-tree ${size}`}><i/><i/><i/><b/></span></div>;
            })}
            {activePomodoro?.status === "running" && <div className="tw-pomodoro-tree-cell is-growing" title={`Growing · ${Math.round(pomodoroProgress)}%`}><span className="tw-pomodoro-tree is-growing-tree" style={{ transform: `scale(${0.42 + pomodoroProgress / 100 * 0.64})` }}><i/><i/><i/><b/></span></div>}
            {!pomodoroForest.length && activePomodoro?.status !== "running" && <div className="tw-pomodoro-forest-empty"><span>✧</span><strong>Your forest starts with one focus session.</strong><small>Stay focused until the timer ends to grow your first tree.</small></div>}
          </div>
          <div className="tw-pomodoro-forest-stats">
            <div><strong>{formatMinutes(pomodoroPeriodSummary.focusMinutes)}</strong><span>FOCUS THIS PERIOD</span></div>
            <div><strong>{pomodoroPeriodSummary.completedSessionsInRange}</strong><span>SESSIONS COMPLETED</span></div>
            <div><strong>{formatMinutes(pomodoroPeriodSummary.lifetimeFocusMinutes)}</strong><span>LIFETIME FOCUS</span></div>
          </div>
        </aside>
      </section>

      <div className="tw-time-dashboard-headline">
        <section className="tw-panel tw-time-dashboard-hero">
          <span className="tw-analytics-stat-label">TIME TRACKED · {report.label.toLocaleUpperCase()}</span>
          <div className="tw-time-dashboard-hero-row"><strong>{formatHours(report.trackedMinutes)}</strong><span>hours</span></div>
          <small>{toDateInput(report.start)} → {toDateInput(report.effectiveEnd > report.start ? report.effectiveEnd - 1 : report.effectiveEnd)} · {report.daysInRange} elapsed days</small>
          <div className="tw-time-dashboard-delta">{formatTrackingDelta(report.trackedMinutes, report.previousTrackedMinutes)}</div>
        </section>
        <div className="tw-time-dashboard-stat-grid">
          <TimeStat label="ACTIVE DAYS" value={`${report.activeDays} / ${report.daysInRange}`} detail={`${percent(report.activeDays, report.daysInRange)}% of elapsed days`} icon="◷"/>
          <TimeStat label="AVG / ACTIVE DAY" value={formatHours(report.dailyAverageMinutes)} detail={report.activeDays ? `over ${report.activeDays} active days` : "nothing logged yet"} icon="⌁"/>
          <TimeStat label="CURRENT STREAK" value={`${report.currentStreak} days`} detail={`Longest ${report.longestStreak} days`} icon="✦"/>
          <TimeStat label="OPEN TASKS" value={String(report.openTasks.length)} detail={`${report.tasksInScope - report.openTasks.length} other tasks in scope`} icon="◉"/>
          <TimeStat label="DONE" value={`${report.doneTasks.length} tasks`} detail={report.doneBefore === null ? "All-time period" : `${report.doneBefore} finished in previous period`} icon="✓"/>
          <TimeStat label="OVERDUE" value={String(report.overdueTasks.length)} detail={report.overdueTasks.length ? "Past their due date" : "Nothing past due"} icon="!"/>
        </div>
      </div>

      <section className="tw-panel tw-time-dashboard-wide-card">
        <div className="tw-panel-heading"><div><h2>Hours per {bucketUnit(report.period, report.daysInRange)}</h2><p>{report.label} · tracked time within each period</p></div><span className="tw-panel-symbol">◷</span></div>
        {report.dayBuckets.length === 0 || report.trackedMinutes <= 0
          ? <TimeEmpty text="No time logged in this period yet." detail="Start a timer or add a manual time entry to build your history."/>
          : <div className="tw-time-period-chart-scroll"><div className={`tw-time-period-chart ${report.dayBuckets.length > 18 ? "is-wide" : ""}`} style={{ minWidth: report.dayBuckets.length > 24 ? `${report.dayBuckets.length * 24}px` : undefined }}>
              {report.dayBuckets.map((bucket) => <div className="tw-time-period-column" key={bucket.key} title={`${bucket.title}: ${formatMinutes(bucket.minutes)}`}>
                <div className="tw-time-period-bar-wrap"><span style={{ height: `${bucket.minutes > 0 ? Math.max(2, bucket.minutes / maxDayMinutes * 100) : 0}%` }}/></div>
                <small>{bucket.label}</small>
              </div>)}
            </div></div>}
        <div className="tw-time-chart-foot"><span>{report.dayBuckets.length} buckets · local calendar time</span><span>{formatMinutes(report.trackedMinutes)} total</span></div>
      </section>

      <div className="tw-time-dashboard-grid">
        <section className="tw-panel tw-time-dashboard-card">
          <div className="tw-panel-heading"><div><h2>Time by project</h2><p>Where the selected period went</p></div><span className="tw-panel-symbol">▤</span></div>
          {report.projectRows.length === 0 ? <TimeEmpty text="No project time in this period."/> : <div className="tw-time-report-bars">
            {report.projectRows.slice(0, 8).map((row) => <div className="tw-time-report-bar-row" key={row.id}>
              <div className="tw-time-report-bar-label"><i style={{ background: row.color }}/><strong>{row.name}</strong><b>{formatMinutes(row.minutes)}</b></div>
              <div className="tw-time-report-track"><span style={{ width: `${row.minutes / maxProjectMinutes * 100}%`, background: row.color }}/></div>
            </div>)}
          </div>}
        </section>

        <section className="tw-panel tw-time-dashboard-card">
          <div className="tw-panel-heading"><div><h2>Most worked tasks</h2><p>Top tasks by tracked time</p></div><span className="tw-panel-symbol">↗</span></div>
          {filteredTopTasks.length === 0 ? <TimeEmpty text="No task time in this period."/> : <div className="tw-time-report-bars">
            {filteredTopTasks.map((row) => <button type="button" className="tw-time-report-bar-button" key={row.id} onClick={() => { if (!row.id.startsWith("deleted:")) onSelectTask(row.id); }}>
              <span className="tw-time-report-bar-label"><strong>{row.issueKey && <small className="tw-task-issue-key">{row.issueKey}</small>}{row.title}</strong><b>{formatMinutes(row.minutes)}</b></span>
              <span className="tw-time-report-track"><span style={{ width: `${row.minutes / maxTaskMinutes * 100}%` }}/></span>
              <small>{row.projectName}</small>
            </button>)}
          </div>}
        </section>

        <section className="tw-panel tw-time-dashboard-card">
          <div className="tw-panel-heading"><div><h2>Done</h2><p>Tasks finished in {report.label}</p></div><span className="tw-panel-symbol">✓</span></div>
          {report.doneTasks.length === 0 ? <TimeEmpty text="No tasks finished in this period."/> : <div className="tw-time-report-list">
            {report.doneTasks.slice(0, 8).map((task) => <button type="button" key={task.id} onClick={() => onSelectTask(task.id)}>
              <strong>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</strong><span>{formatDate(task.completedAt!)} · {task.projectId ? projects.find((item) => item.id === task.projectId)?.name ?? "Project" : "Personal"}</span>
            </button>)}
          </div>}
        </section>

        <section className="tw-panel tw-time-dashboard-card">
          <div className="tw-panel-heading"><div><h2>Task status</h2><p>{report.tasksInScope} tasks in this workspace</p></div><span className="tw-panel-symbol">▥</span></div>
          <DistributionBar items={report.statusDistribution.map((item) => ({ key: item.id, label: item.label, color: item.color, count: item.count }))} total={report.tasksInScope} max={maxStatusCount}/>
        </section>

        <section className="tw-panel tw-time-dashboard-card">
          <div className="tw-panel-heading"><div><h2>Priority mix</h2><p>{report.openTasks.length} open tasks</p></div><span className="tw-panel-symbol">◇</span></div>
          <DistributionBar items={report.priorityDistribution.map((item) => ({ key: String(item.level), label: item.label, color: item.color, count: item.count }))} total={report.openTasks.length} max={maxPriorityCount}/>
        </section>

        <section className="tw-panel tw-time-dashboard-card">
          <div className="tw-panel-heading"><div><h2>Needs attention</h2><p>Overdue and due within the next 7 days</p></div><span className="tw-panel-symbol">!</span></div>
          {report.needsAttention.length === 0 ? <TimeEmpty text="Nothing due in the next 7 days."/> : <div className="tw-time-report-list">
            {report.needsAttention.map((task) => {
              const overdue = task.dueAt !== null && task.dueAt < localDayStart(now);
              return <button type="button" className={overdue ? "is-overdue" : ""} key={task.id} onClick={() => onSelectTask(task.id)}>
                <strong>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</strong><span>{task.dueAt ? formatDate(task.dueAt) : "No due date"} · {statusLabel(statuses, task.status)} · {priorityLabel(priorities, task.priority)}</span>
              </button>;
            })}
          </div>}
        </section>
      </div>

      <section className="tw-panel tw-time-entries-panel">
        <div className="tw-panel-heading">
          <div><h2>Recently tracked</h2><p>{sessionEntries.length} sessions in this period · newest first</p></div>
          <button className="tw-text-button" onClick={exportCsv}>Export timesheet ↗</button>
        </div>
        {sessionEntries.length === 0 ? <div className="tw-time-empty"><span>◷</span><strong>No tracked sessions in this period</strong><p>Start a timer or log time manually to build your timesheet.</p></div> : <div className="tw-time-entry-list">
          {visibleEntries.map((entry) => {
            const task = tasks.find((item) => item.id === entry.taskId);
            const project = task?.projectId ? projects.find((item) => item.id === task.projectId) : null;
            const duration = entry.minutesInRange;
            return <div className={`tw-time-entry-row ${entry.endedAt === null ? "is-active" : ""}`} key={entry.id}>
              <div className="tw-time-entry-icon">{parsePomodoroEntryNote(entry.note) ? "🌱" : entry.endedAt === null ? "●" : "◷"}</div>
              <div className="tw-time-entry-main"><strong>{task?.title ?? "Deleted task"}</strong><span>{project?.name ?? "Personal"}{getPomodoroEntryLabel(entry.note) ? ` · ${getPomodoroEntryLabel(entry.note)}` : ""}{getPomodoroUserNote(entry.note) ? ` · ${getPomodoroUserNote(entry.note)}` : ""}</span></div>
              <div className="tw-time-entry-date"><strong>{formatEntryDate(entry.startedAt)}</strong><span>{formatClock(entry.startedAt)}{entry.endedAt === null ? " · Running" : ` – ${formatClock(entry.endedAt)}`}</span></div>
              <div className="tw-time-entry-duration">{formatDuration(duration)}</div>
              <div className="tw-time-entry-actions">{task && <button className="tw-icon-button" title="Open task" onClick={() => onSelectTask(task.id)}>↗</button>}{entry.endedAt !== null && <><button className="tw-icon-button" title="Edit entry" onClick={() => openEditEntry(entry)}>✎</button><button className="tw-icon-button" title="Delete entry" onClick={() => void deleteEntry(entry)}>×</button></>}</div>
            </div>;
          })}
          {sessionEntries.length > 12 && <button type="button" className="tw-time-show-more" onClick={() => setShowAllEntries((value) => !value)}>{showAllEntries ? "Show fewer sessions" : `Show all ${sessionEntries.length} sessions`}</button>}
        </div>}
      </section>

      {showEditor && <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setShowEditor(false); }}><form className="tw-composer tw-time-log-modal" onSubmit={(event) => void saveEntry(event)}>
        <div className="tw-composer-top"><span>{editingEntryId ? "EDIT TIME ENTRY" : "MANUAL TIME LOG"}</span><button type="button" className="tw-icon-button" onClick={() => setShowEditor(false)} aria-label="Close">×</button></div>
        <h2>{editingEntryId ? "Edit tracked time" : "Log time"}</h2>
        <label className="tw-field-label">Task<select className="tw-field-input" value={formTaskId} onChange={(event) => setFormTaskId(event.target.value)} required><option value="">Choose a task…</option>{liveTasks.map((task) => <option key={task.id} value={task.id}>{task.issueKey ? `${task.issueKey} — ` : ""}{task.title}</option>)}</select></label>
        <div className="tw-time-log-fields"><label className="tw-field-label">Start date<input className="tw-field-input" type="date" value={formDate} onChange={(event) => setFormDate(event.target.value)} required /></label><label className="tw-field-label">Start time<input className="tw-field-input" type="time" value={formStart} onChange={(event) => setFormStart(event.target.value)} required /></label><label className="tw-field-label">End date<input className="tw-field-input" type="date" value={formEndDate} onChange={(event) => setFormEndDate(event.target.value)} required /></label><label className="tw-field-label">End time<input className="tw-field-input" type="time" value={formEnd} onChange={(event) => setFormEnd(event.target.value)} required /></label></div>
        <label className="tw-field-label">Description / note<input className="tw-field-input" value={formNote} onChange={(event) => setFormNote(event.target.value)} placeholder="What did you work on?" maxLength={240}/></label>
        {localError && <div className="tw-error" role="alert">{localError}</div>}
        <div className="tw-composer-footer"><span>Overlapping time entries are not allowed.</span><button className="tw-primary-button" type="submit" disabled={busy || !formTaskId}>{busy ? "Saving…" : editingEntryId ? "Save changes" : "Save time entry"}</button></div>
      </form></div>}
      {pomodoroFullscreen && fullscreenEntry && createPortal(
        <div className="tw-pomodoro-fullscreen" data-skin={workspaceSkin} role="dialog" aria-modal="true" aria-label="Pomodoro focus display">
          <div className="tw-pomodoro-fullscreen-shell">
            <header className="tw-pomodoro-fullscreen-header">
              <div className="tw-pomodoro-fullscreen-brand">
                <span className="tw-pomodoro-fullscreen-brand-mark">✳</span>
                <div><strong>ACHERNUS</strong><small>FOCUS SANCTUARY</small></div>
              </div>
              <div className={`tw-pomodoro-fullscreen-live ${fullscreenIsRunning ? "is-live" : fullscreenMetadata?.status === "completed" ? "is-complete" : "is-ended"}`}>
                <i/>{fullscreenIsRunning ? "FOCUS SESSION IN PROGRESS" : fullscreenMetadata?.status === "completed" ? "FOCUS COMPLETED · TREE PLANTED" : "FOCUS SESSION ENDED"}
              </div>
              <button type="button" className="tw-pomodoro-fullscreen-close" onClick={closePomodoroFullscreen} aria-label="Close fullscreen focus">× <span>Exit focus view</span></button>
            </header>

            <main className="tw-pomodoro-fullscreen-main">
              <section className="tw-pomodoro-fullscreen-focus">
                <div className="tw-pomodoro-fullscreen-context">
                  <span className="tw-pomodoro-eyebrow">DEEP WORK / POMODORO {fullscreenMetadata?.status === "completed" ? "COMPLETE" : "SESSION"}</span>
                  <h1>{fullscreenTask?.title ?? "Focus session"}</h1>
                  <p>{fullscreenProject?.name ?? "Personal workspace"}{getPomodoroUserNote(fullscreenEntry.note) ? ` · ${getPomodoroUserNote(fullscreenEntry.note)}` : " · Protect this time for one thing."}</p>
                </div>

                <div className="tw-pomodoro-fullscreen-timer" aria-live="off" aria-label={`${fullscreenTimerParts.days} days ${fullscreenTimerParts.hours} hours ${fullscreenTimerParts.minutes} minutes ${fullscreenTimerParts.seconds} seconds remaining`}>
                  {([ ["days", fullscreenTimerParts.days], ["hours", fullscreenTimerParts.hours], ["minutes", fullscreenTimerParts.minutes], ["seconds", fullscreenTimerParts.seconds] ] as Array<[string, number]>).map(([label, value]) => <div className="tw-pomodoro-fullscreen-time-unit" key={label}><strong>{String(value).padStart(2, "0")}</strong><span>{label.toUpperCase()}</span></div>)}
                </div>

                <div className="tw-pomodoro-fullscreen-progress">
                  <div className="tw-pomodoro-fullscreen-progress-meta"><span>{fullscreenMetadata?.status === "completed" ? "SESSION COMPLETE" : fullscreenMetadata?.status === "abandoned" ? "SESSION INTERRUPTED" : "SESSION PROGRESS"}</span><strong>{Math.round(fullscreenProgress)}%</strong></div>
                  <div className="tw-pomodoro-fullscreen-progress-track"><span style={{ width: `${fullscreenProgress}%` }}/></div>
                  <div className="tw-pomodoro-fullscreen-progress-foot"><span>{formatElapsedClock(fullscreenElapsedSeconds)} elapsed</span><span>{fullscreenMetadata?.durationMinutes ?? pomodoroDuration} min planned</span></div>
                </div>

                <div className="tw-pomodoro-fullscreen-status-line">
                  <span className="tw-pomodoro-fullscreen-status-icon">{fullscreenMetadata?.status === "completed" ? "✦" : fullscreenMetadata?.status === "abandoned" ? "↗" : "◉"}</span>
                  <div><strong>{fullscreenMetadata?.status === "completed" ? "A new tree has taken root." : fullscreenMetadata?.status === "abandoned" ? "This session was interrupted." : "Stay with the work in front of you."}</strong><small>{fullscreenMetadata?.status === "completed" ? "Your focus has been saved to Time Tracking and Analytics." : fullscreenMetadata?.status === "abandoned" ? "Your actual focus time remains in your records." : "Your tree is growing with every second of focused time."}</small></div>
                </div>
              </section>

              <aside className="tw-pomodoro-fullscreen-grove">
                <div className="tw-pomodoro-fullscreen-grove-heading"><div><span className="tw-pomodoro-eyebrow">A LIVING RECORD</span><h2>Your forest</h2></div><strong>{pomodoroForest.length}<small> trees</small></strong></div>
                <div className={`tw-pomodoro-fullscreen-tree-scene ${fullscreenIsRunning ? "is-growing" : ""}`}>
                  <div className="tw-pomodoro-fullscreen-stars"><i/><i/><i/><i/><i/></div>
                  <div className="tw-pomodoro-fullscreen-tree-line">
                    {pomodoroForest.slice(-5).map((entry, index) => <span className={`tw-pomodoro-tree tw-pomodoro-fullscreen-mini-tree tree-${index}`} key={entry.id}><i/><i/><i/><b/></span>)}
                    {fullscreenIsRunning ? <span className="tw-pomodoro-tree tw-pomodoro-fullscreen-growing-tree" style={{ transform: `scale(${1.65 + fullscreenProgress / 100 * .8})` }}><i/><i/><i/><b/></span> : <span className={`tw-pomodoro-tree tw-pomodoro-fullscreen-growing-tree ${fullscreenMetadata?.status === "completed" ? "is-planted" : "is-interrupted"}`}><i/><i/><i/><b/></span>}
                  </div>
                  <div className="tw-pomodoro-fullscreen-ground"/>
                  <div className="tw-pomodoro-fullscreen-growth-label">{fullscreenIsRunning ? `GROWING · ${Math.round(fullscreenProgress)}%` : fullscreenMetadata?.status === "completed" ? "TREE PLANTED" : "GROWTH PAUSED"}</div>
                </div>
                <div className="tw-pomodoro-fullscreen-grove-stats">
                  <div><span>FOCUS TODAY</span><strong>{formatMinutes(fullscreenDailySummary.focusMinutes)}</strong></div>
                  <div><span>FOCUS THIS WEEK</span><strong>{formatMinutes(fullscreenWeeklySummary.focusMinutes)}</strong></div>
                  <div><span>SESSIONS THIS WEEK</span><strong>{fullscreenWeeklySummary.completedSessionsInRange}</strong></div>
                  <div><span>FOREST SIZE</span><strong>{pomodoroForest.length} trees</strong></div>
                </div>
              </aside>
            </main>

            <footer className="tw-pomodoro-fullscreen-footer">
              <div><span className="tw-pomodoro-live-dot"/><span>{fullscreenIsRunning ? "Timer continues while this view is open" : "Your session is saved in your time records"}</span></div>
              <div className="tw-pomodoro-fullscreen-footer-right"><span>ESC</span><small>to return to workspace</small><button type="button" onClick={closePomodoroFullscreen}>Return to Time Tracking ↗</button></div>
            </footer>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function TimeStat({ label, value, detail, icon }: { label: string; value: string; detail: string; icon: string }) {
  return <div className="tw-stat-card tw-time-dashboard-stat"><div className="tw-stat-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{detail}</small></div>;
}

function TimeEmpty({ text, detail }: { text: string; detail?: string }) {
  return <div className="tw-analytics-empty">{text}{detail && <small>{detail}</small>}</div>;
}

function DistributionBar({ items, total, max }: { items: Array<{ key: string; label: string; color: string; count: number }>; total: number; max: number }) {
  if (total === 0 || items.length === 0) return <TimeEmpty text="No records to display." />;
  return <div className="tw-time-distribution"><div className="tw-time-distribution-track">{items.filter((item) => item.count > 0).map((item) => <span key={item.key} title={`${item.label}: ${item.count}`} style={{ width: `${item.count / total * 100}%`, background: item.color }}/>)}</div><div className="tw-time-distribution-legend">{items.map((item) => <span key={item.key}><i style={{ background: item.color }}/>{item.label} <b>{item.count}</b></span>)}</div></div>;
}

function bucketUnit(period: TimeTrackingDashboardPeriod, days: number): string {
  if (period === "year") return "month";
  if (period === "all" && days > 800) return "year";
  if (period === "season" || days > 45) return "week";
  return "day";
}

function formatHours(minutes: number): string {
  const hours = minutes / 60;
  return hours >= 10 ? hours.toFixed(1) : hours.toFixed(2).replace(/0$/, "").replace(/\.$/, "");
}

function percent(value: number, total: number): number {
  return total > 0 ? Math.round(value / total * 100) : 0;
}

function statusLabel(statuses: TaskStatusDefinition[], id: string): string {
  return statuses.find((item) => item.id === id)?.label ?? id;
}
function priorityLabel(priorities: PriorityDefinition[], level: number): string {
  return priorities.find((item) => item.level === level)?.label ?? `Priority ${level}`;
}

function readPomodoroDuration(): number {
  try {
    const saved = Number(window.localStorage.getItem("achernus.pomodoro.duration"));
    return [15, 25, 45, 60].includes(saved) ? saved : 25;
  } catch { return 25; }
}

function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatElapsedClock(totalSeconds: number): string {
  const parts = splitPomodoroCountdown(totalSeconds);
  return `${String(parts.days).padStart(2, "0")}d ${String(parts.hours).padStart(2, "0")}h ${String(parts.minutes).padStart(2, "0")}m ${String(parts.seconds).padStart(2, "0")}s`;
}

function nextLocalDayStart(timestamp: number): number {
  const date = new Date(timestamp);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

function localWeekStart(timestamp: number): number {
  const date = new Date(timestamp);
  const day = date.getDay() || 7;
  date.setDate(date.getDate() - day + 1);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function combineLocalDateTime(dateValue: string, timeValue: string): number | null {
  const [year, month, day] = dateValue.split("-").map(Number);
  const [hours, minutes] = timeValue.split(":").map(Number);
  if (![year, month, day, hours, minutes].every(Number.isFinite)) return null;
  const value = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== day || value.getHours() !== hours || value.getMinutes() !== minutes) return null;
  return value.getTime();
}

function toDateInput(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function toTimeInput(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
function localDayStart(timestamp: number): number {
  const date = new Date(timestamp);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}
function formatClock(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(timestamp));
}
function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(timestamp));
}
function formatEntryDate(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(timestamp));
}
function csvCell(value: string | number): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
