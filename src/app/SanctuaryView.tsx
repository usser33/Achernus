import React, { useEffect, useMemo, useState } from "react";
import type { ActivityRecord, GlobalGoal, Project, ProjectGoal, ProjectMilestone, Task, TaskStatusDefinition, TimeEntry } from "../core/models/entities";
import { buildSanctuarySnapshot } from "../domain/overview/sanctuary.mjs";

type Props = {
  tasks: Task[];
  projects: Project[];
  milestones: ProjectMilestone[];
  projectGoals: ProjectGoal[];
  globalGoals: GlobalGoal[];
  activityRecords: ActivityRecord[];
  timeEntries: TimeEntry[];
  statuses: TaskStatusDefinition[];
  onNavigate: (module: "tasks" | "time" | "projects") => void;
  onSelectTask: (taskId: string) => void;
  onSelectProject: (projectId: string) => void;
  sanctuaryBackgroundUrl: string;
};

/** Sanctuary reuses the supplied reference artwork as its exact visual canvas and overlays live workspace data. */
export function SanctuaryView({ tasks, projects, milestones, projectGoals, globalGoals, activityRecords, timeEntries, statuses, onNavigate, onSelectTask, onSelectProject, sanctuaryBackgroundUrl }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const completedStatusIds = useMemo(() => new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id)), [statuses]);
  const snapshot = useMemo(() => buildSanctuarySnapshot({
    now, tasks, projects, milestones, projectGoals, globalGoals, activityRecords, timeEntries, statuses, completedStatusIds
  }), [now, tasks, projects, milestones, projectGoals, globalGoals, activityRecords, timeEntries, statuses, completedStatusIds]);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 30_000);
    const onVisibility = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  const timeLabel = formatSanctuaryTime(snapshot.focusMinutes);
  const weekLabel = formatSanctuaryWeek(snapshot.weekStart, snapshot.weekEnd);
  const scoreExplanation = "1 punto por tarea completada · 2 por árbol Pomodoro · 5 por hito completado esta semana";
  const nextItem = snapshot.nextItem;

  return <div className="tw-sanctuary" aria-label="Sanctuary weekly workspace summary">
    <div className="tw-sanctuary-art" aria-hidden="true" style={{ backgroundImage: `url("${sanctuaryBackgroundUrl}")` }} />
    <div className="tw-sanctuary-vignette" aria-hidden="true" />

    {/* The clean reference artwork contains the empty stone capsule; the streak flame and value are live overlays. */}
    <div className="tw-sanctuary-streak" title={`${snapshot.focusStreakDays} días consecutivos con tiempo registrado`} aria-label={`${snapshot.focusStreakDays} días consecutivos con tiempo registrado`}>
      <svg className="tw-sanctuary-streak-icon" viewBox="0 0 32 40" aria-hidden="true" focusable="false">
        <path d="M18.4 1.5c1.1 7.2 7.7 11.3 7.7 19.5 0 9.2-5.7 16.2-13.1 16.2C6 37.2 1.9 31.8 1.9 24.8c0-5.8 3.3-10.4 7.6-14.5-.2 5.2 1.8 7.2 3.6 9.1C15.2 14.2 20.1 10 18.4 1.5Z" fill="#F4773E"/>
        <path d="M15.8 19.2c.4 4.1 4.4 6 3.8 10.5-.4 3.1-2.7 5.4-5.7 5.4-3.1 0-5.3-2.2-5.3-5.1 0-2.5 1.8-4.8 3.5-7 .5 2 1.4 2.8 2.2 3.4 1.1-2.2 1.9-4.1 1.5-7.2Z" fill="#FFD06A"/>
      </svg>
      <strong>{snapshot.focusStreakDays}</strong>
    </div>

    <div className="tw-sanctuary-content">
      <section className="tw-sanctuary-score" title={`${scoreExplanation} · ${weekLabel}`} aria-label={`Puntuación semanal: ${snapshot.weeklyScore} puntos · ${weekLabel}`}>
        <span className="tw-sanctuary-kicker">Puntuación</span>
        <strong>{snapshot.weeklyScore}</strong>
      </section>

      {/* The wrench, hourglass and tree are part of the exact reference artwork. Buttons overlay only their live values and labels. */}
      <section className="tw-sanctuary-metrics" aria-label="Weekly Sanctuary metrics">
        <button type="button" className="tw-sanctuary-metric" onClick={() => onNavigate("tasks")} title="Abrir tareas · completadas esta semana">
          <span className="tw-sanctuary-metric-value">{snapshot.completedTasks}</span>
          <span className="tw-sanctuary-metric-label">Tareas completadas</span>
        </button>
        <button type="button" className="tw-sanctuary-metric" onClick={() => onNavigate("tasks")} title="Abrir Task Manager · tareas pendientes en todo el workspace">
          <span className="tw-sanctuary-metric-value">{snapshot.remainingTasks}</span>
          <span className="tw-sanctuary-metric-label">Tareas pendientes</span>
        </button>
        <button type="button" className="tw-sanctuary-metric" onClick={() => onNavigate("time")} title="Abrir Time Tracking · árboles plantados esta semana">
          <span className="tw-sanctuary-metric-value">{snapshot.treesGrown}</span>
          <span className="tw-sanctuary-metric-label">Árboles crecidos</span>
        </button>
      </section>

      <section className="tw-sanctuary-usage-panel">
        <div className="tw-sanctuary-usage-time" aria-label="Tiempo de uso esta semana">
          <span className="tw-sanctuary-usage-semantic">Tiempo de uso</span>
          <strong>{timeLabel}</strong>
          <small>ESTA SEMANA · TIEMPO ENFOCADO</small>
        </div>
        {/* The infinity emblem and the original stone panel divider remain visible underneath. */}
        <div className="tw-sanctuary-next-item-wrap">
          <button type="button" className="tw-sanctuary-next-item" onClick={() => {
            if (!nextItem) return;
            if (nextItem.kind === "milestone" && nextItem.projectId) onSelectProject(nextItem.projectId);
            else if (nextItem.kind === "task") onSelectTask(nextItem.id);
          }} disabled={!nextItem} title={nextItem ? `Abrir ${nextItem.kind === "milestone" ? "milestone" : "tarea"}: ${nextItem.title}` : "No hay hitos ni tareas con fecha próxima"}>
            <span className="tw-sanctuary-next-icon"><CheckpointIcon /></span>
            <span className="tw-sanctuary-next-copy">
              <small>{nextItem?.kind === "milestone" ? "PRÓXIMO HITO" : nextItem?.kind === "task" ? "PRÓXIMA TAREA" : "PRÓXIMO CHECKPOINT"}</small>
              <strong>{nextItem?.title ?? "No hay pendientes programados"}</strong>
              <em>{nextItem?.projectName ?? "Tu workspace está en calma"}</em>
            </span>
            <span className="tw-sanctuary-next-progress">
              <span className="tw-sanctuary-progress-track"><i style={{ width: `${nextItem?.progress ?? 0}%` }} /></span>
              <b>{nextItem ? formatDueLabel(nextItem.daysUntil) : "ZEN"}</b>
            </span>
          </button>
        </div>
      </section>

      <button type="button" className={`tw-sanctuary-status-pill ${snapshot.overdueTasks ? "is-warning" : "is-calm"}`} onClick={() => onNavigate("tasks")} title="Abrir Task Manager">
        <span>{snapshot.overdueTasks ? "⚠" : "✦"}</span>
        <strong>{snapshot.overdueTasks ? `${snapshot.overdueTasks} ${snapshot.overdueTasks === 1 ? "TAREA ATRASADA" : "TAREAS ATRASADAS"}` : "SIN TAREAS ATRASADAS · TODO EN ORDEN"}</strong>
      </button>
    </div>
  </div>;
}

function CheckpointIcon() {
  return <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 36 20 20 37 4 20Z"/><path d="M20 11 28 20 20 29 12 20Z"/></svg>;
}

function formatSanctuaryTime(totalMinutes: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalMinutes) ? totalMinutes : 0));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  if (hours) return `${hours}h ${minutes}min`;
  return `${minutes}min`;
}
function formatSanctuaryWeek(start: number, end: number): string {
  const first = new Date(start);
  const last = new Date(end - 1);
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  return `SEMANA ${first.toLocaleDateString("es-AR", options).toUpperCase()} — ${last.toLocaleDateString("es-AR", options).toUpperCase()}`;
}
function formatDueLabel(days: number): string {
  if (days < 0) return `ATRASADO ${Math.abs(days)}D`;
  if (days === 0) return "VENCE HOY";
  if (days === 1) return "MAÑANA";
  return `EN ${days} DÍAS`;
}
