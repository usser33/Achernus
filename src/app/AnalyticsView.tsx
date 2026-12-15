import React, { useEffect, useMemo, useState } from "react";
import type { PriorityDefinition, Project, Task, TaskStatusDefinition, TimeEntry } from "../core/models/entities";
import { buildAnalyticsReport, type AnalyticsPeriod } from "../domain/analytics/analytics.mjs";
import { formatMinutes } from "../domain/tasks/time-tracking.mjs";

interface Props {
  tasks: Task[];
  projects: Project[];
  entries: TimeEntry[];
  statuses: TaskStatusDefinition[];
  priorities: PriorityDefinition[];
  search: string;
  onSelectTask: (taskId: string) => void;
}

const PERIODS: Array<{ id: AnalyticsPeriod; label: string }> = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "all", label: "All time" }
];

export function AnalyticsView({ tasks, projects, entries, statuses, priorities, search, onSelectTask }: Props) {
  const [period, setPeriod] = useState<AnalyticsPeriod>("30d");
  const [projectId, setProjectId] = useState("all");
  const [now, setNow] = useState(Date.now());
  const hasRunningEntry = entries.some((entry) => entry.endedAt === null);
  useEffect(() => {
    if (!hasRunningEntry) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasRunningEntry]);
  const report = useMemo(() => buildAnalyticsReport({ tasks, projects, entries, statuses, priorities, period, projectId, now }), [tasks, projects, entries, statuses, priorities, period, projectId, now]);
  const query = search.trim().toLocaleLowerCase();
  const visibleTopTasks = report.topTasks.filter((task) => !query || `${task.issueKey ?? ""} ${task.title} ${task.projectName}`.toLocaleLowerCase().includes(query));
  const maxActivity = Math.max(1, ...report.trend.flatMap((item) => [item.created, item.completed]));
  const maxProjectMinutes = Math.max(1, ...report.projectRows.map((item) => item.minutes));
  const maxStatusCount = Math.max(1, ...report.statusDistribution.map((item) => item.count));
  const maxPriorityCount = Math.max(1, ...report.priorityDistribution.map((item) => item.count));

  const exportCsv = () => {
    const rows: Array<Array<string | number>> = [
      ["Analytics report", report.periodLabel],
      ["Project filter", projectId === "all" ? "All projects" : projects.find((item) => item.id === projectId)?.name ?? "Unknown project"],
      [],
      ["Metric", "Value"],
      ["Tasks created", report.current.createdTasks],
      ["Tasks completed", report.current.completedTasks],
      ["Currently active tasks", report.current.activeTasks],
      ["Overdue tasks", report.current.overdueTasks],
      ["Tracked minutes in period (includes Pomodoro)", Math.round(report.current.trackedMinutes)],
      ["Pomodoro focus minutes in period", Math.round(report.current.pomodoroMinutes)],
      ["Pomodoro sessions started in period", report.current.pomodoroSessions],
      ["Pomodoro sessions completed in period", report.current.pomodoroCompletedSessions],
      ["Forest trees grown (all time)", report.current.treesGrown],
      ["Lifetime Pomodoro focus minutes", Math.round(report.current.lifetimePomodoroMinutes)],
      ["Daily tracked average minutes", Math.round(report.current.dailyAverageMinutes)],
      ["Estimated minutes", Math.round(report.current.estimatedMinutes)],
      ["Tracked minutes for estimated tasks (all time)", Math.round(report.current.trackedForEstimatedTasks)],
      ["Created tasks in previous period", report.previous.createdTasks ?? "N/A"],
      ["Completed tasks in previous period", report.previous.completedTasks ?? "N/A"],
      ["Tracked minutes in previous period", report.previous.trackedMinutes === null ? "N/A" : Math.round(report.previous.trackedMinutes)],
      [],
      ["Trend bucket", "Created", "Completed", "Tracked minutes", "Pomodoro focus minutes"],
      ...report.trend.map((item) => [item.label, item.created, item.completed, Math.round(item.minutes), Math.round(item.pomodoroMinutes)]),
      [],
      ["Project", "Tracked minutes", "Visible tasks", "Completed tasks", "Progress percent"],
      ...report.projectRows.map((item) => [item.name, Math.round(item.minutes), item.taskCount, item.completed, Math.round(item.progress)]),
      [],
      ["Status", "Current task count"],
      ...report.statusDistribution.map((item) => [item.label, item.count]),
      [],
      ["Priority", "Current task count"],
      ...report.priorityDistribution.map((item) => [item.label, item.count]),
      [],
      ["Task", "Project", "Tracked minutes in period"],
      ...report.topTasks.map((item) => [item.title, item.projectName, Math.round(item.minutes)])
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `achernus-analytics-${period}-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="tw-page tw-analytics-page">
      <div className="tw-page-heading tw-analytics-heading">
        <div><div className="tw-eyebrow">WORKSPACE / INSIGHTS</div><h1>Analytics</h1><p>Understand how work moves across your tasks, projects and time.</p></div>
        <div className="tw-analytics-heading-actions"><span className="tw-date-chip">{report.periodLabel}</span><button className="tw-primary-button" onClick={exportCsv}>↓ Export report</button></div>
      </div>

      <div className="tw-analytics-toolbar">
        <div className="tw-time-range-tabs" role="tablist" aria-label="Analytics period">
          {PERIODS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={period === item.id} className={period === item.id ? "is-active" : ""} onClick={() => setPeriod(item.id)}>{item.label}</button>)}
        </div>
        <select className="tw-field-input tw-analytics-project-filter" aria-label="Filter analytics by project" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
          <option value="all">All projects</option>
          {projects.filter((project) => project.archivedAt == null).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </div>

      <div className="tw-analytics-stat-grid">
        <AnalyticsStat label="TASKS COMPLETED" value={String(report.current.completedTasks)} detail={`${report.current.createdTasks} created in period`} tone="green" glyph="✓" change={comparisonLabel(report.current.completedTasks, report.previous.completedTasks)} />
        <AnalyticsStat label="TRACKED TIME" value={formatMinutes(report.current.trackedMinutes)} detail={`${formatMinutes(report.current.dailyAverageMinutes)} daily average`} tone="violet" glyph="◷" change={report.previous.trackedMinutes === null ? "All-time view" : comparisonMinutes(report.current.trackedMinutes, report.previous.trackedMinutes)} />
        <AnalyticsStat label="ACTIVE TASKS" value={String(report.current.activeTasks)} detail={`${report.current.visibleTasks} visible tasks in scope`} tone="blue" glyph="◉" />
        <AnalyticsStat label="OVERDUE TASKS" value={String(report.current.overdueTasks)} detail="Currently overdue and unfinished" tone={report.current.overdueTasks > 0 ? "red" : "green"} glyph="!" />
      </div>

      <div className="tw-analytics-main-grid">
        <section className="tw-panel tw-analytics-trend-panel">
          <div className="tw-panel-heading"><div><h2>Task activity</h2><p>Tasks created and completed · {period === "all" ? "monthly trend, last 12 months" : period === "90d" ? "weekly trend" : "daily trend"}</p></div><div className="tw-analytics-heading-stat"><strong>{report.current.completionRate === null ? "—" : `${Math.round(report.current.completionRate)}%`}</strong><small>COMPLETED / CREATED</small></div></div>
          <div className="tw-analytics-legend"><span><i className="is-created"/> Created</span><span><i className="is-completed"/> Completed</span></div>
          <div className="tw-analytics-chart-scroll">
            <div className={`tw-analytics-activity-chart ${report.trend.length > 14 ? "is-wide" : ""}`} style={{ minWidth: report.trend.length > 14 ? `${report.trend.length * 25}px` : undefined }}>
              {report.trend.map((item) => <div className="tw-analytics-chart-column" key={item.key} title={`${item.label}: ${item.created} created, ${item.completed} completed`}>
                <div className="tw-analytics-paired-bars"><span className="is-created" style={{ height: `${item.created / maxActivity * 100}%` }}/><span className="is-completed" style={{ height: `${item.completed / maxActivity * 100}%` }}/></div>
                <small>{item.label}</small>
              </div>)}
            </div>
          </div>
          <div className="tw-analytics-chart-foot"><span>Activity is based on task creation and completion timestamps.</span><span>{report.trend.length} periods</span></div>
        </section>

        <section className="tw-panel tw-analytics-estimate-panel">
          <div className="tw-panel-heading"><div><h2>Estimate vs. tracked</h2><p>Tracked time relative to estimates · all time</p></div><span className="tw-panel-symbol">◎</span></div>
          {report.current.estimateAccuracy === null ? <div className="tw-analytics-empty">No estimated tasks yet.<small>Add estimated minutes to tasks to unlock this comparison.</small></div> : <>
            <div className="tw-analytics-estimate-main"><strong>{Math.round(report.current.estimateAccuracy)}%</strong><span>of estimated time used</span></div>
            <div className="tw-analytics-estimate-track"><span style={{ width: `${Math.min(100, report.current.estimateAccuracy)}%` }}/></div>
            <div className="tw-analytics-estimate-values"><div><small>ESTIMATED</small><strong>{formatMinutes(report.current.estimatedMinutes)}</strong></div><div><small>TRACKED</small><strong>{formatMinutes(report.current.trackedForEstimatedTasks)}</strong></div></div>
            <p className="tw-analytics-muted">{estimateVarianceLabel(report.current.estimateAccuracy)}. Tracked time includes all saved sessions attached to tasks with an estimate, not just the selected period.</p>
          </>}
        </section>
      </div>

      <div className="tw-analytics-two-grid">
        <section className="tw-panel">
          <div className="tw-panel-heading"><div><h2>Time by project</h2><p>Tracked during {report.periodLabel.toLowerCase()}</p></div><span className="tw-panel-symbol">◷</span></div>
          {report.projectRows.length === 0 ? <AnalyticsEmpty text="No tracked time in this period." /> : <div className="tw-analytics-bars-list">
            {report.projectRows.slice(0, 8).map((item) => <div className="tw-analytics-bar-row" key={item.id}><div className="tw-analytics-bar-label"><span className="tw-analytics-project-dot" style={{ background: item.color }}/><strong>{item.name}</strong><small>{formatMinutes(item.minutes)}</small></div><div className="tw-analytics-track"><span style={{ width: `${item.minutes / maxProjectMinutes * 100}%`, background: item.color }}/></div><div className="tw-analytics-bar-meta">{item.completed}/{item.taskCount} completed · {Math.round(item.progress)}%</div></div>)}
          </div>}
        </section>

        <section className="tw-panel tw-analytics-forest-panel">
          <div className="tw-panel-heading"><div><h2>Forest / Pomodoro</h2><p>Focus time is included in tracked time above</p></div><span className="tw-panel-symbol">🌳</span></div>
          <div className="tw-analytics-forest-summary">
            <div><strong>{formatMinutes(report.current.pomodoroMinutes)}</strong><span>FOCUS THIS PERIOD</span></div>
            <div><strong>{report.current.pomodoroCompletedSessions}</strong><span>COMPLETED SESSIONS</span></div>
            <div><strong>{report.current.treesGrown}</strong><span>TREES GROWN</span></div>
          </div>
          <div className="tw-analytics-forest-grove" aria-label={`${report.current.treesGrown} trees grown in total`}>
            {Array.from({ length: Math.min(report.current.treesGrown, 12) }, (_, index) => <span className={`tw-pomodoro-tree ${index % 3 === 0 ? "is-small" : index % 3 === 1 ? "is-medium" : "is-large"}`} key={index}><i/><i/><i/><b/></span>)}
            {report.current.treesGrown === 0 && <small>Complete a Pomodoro focus session in Time Tracking to plant your first tree.</small>}
          </div>
          <div className="tw-analytics-forest-foot">Lifetime focus: {formatMinutes(report.current.lifetimePomodoroMinutes)} · {report.current.pomodoroSessions} Pomodoro sessions touched this period.</div>
        </section>

        <section className="tw-panel">
          <div className="tw-panel-heading"><div><h2>Task status</h2><p>Current distribution across visible tasks</p></div><span className="tw-panel-symbol">▤</span></div>
          {report.statusDistribution.length === 0 ? <AnalyticsEmpty text="No tasks in this scope." /> : <div className="tw-analytics-bars-list">
            {report.statusDistribution.map((item) => <div className="tw-analytics-bar-row" key={item.id}><div className="tw-analytics-bar-label"><span className="tw-analytics-project-dot" style={{ background: item.color }}/><strong>{item.label}</strong><small>{item.count}</small></div><div className="tw-analytics-track"><span style={{ width: `${item.count / maxStatusCount * 100}%`, background: item.color }}/></div></div>)}
          </div>}
        </section>

        <section className="tw-panel">
          <div className="tw-panel-heading"><div><h2>Priority distribution</h2><p>Current distribution across visible tasks</p></div><span className="tw-panel-symbol">◇</span></div>
          {report.priorityDistribution.length === 0 ? <AnalyticsEmpty text="No tasks in this scope." /> : <div className="tw-analytics-bars-list">
            {report.priorityDistribution.map((item) => <div className="tw-analytics-bar-row" key={item.level}><div className="tw-analytics-bar-label"><span className="tw-analytics-project-dot" style={{ background: item.color }}/><strong>{item.label}</strong><small>{item.count}</small></div><div className="tw-analytics-track"><span style={{ width: `${item.count / maxPriorityCount * 100}%`, background: item.color }}/></div></div>)}
          </div>}
        </section>

        <section className="tw-panel">
          <div className="tw-panel-heading"><div><h2>Tracked time trend</h2><p>Time captured in each activity period</p></div><span className="tw-panel-symbol">◴</span></div>
          <div className="tw-analytics-time-trend">
            {(() => { const max = Math.max(1, ...report.trend.map((item) => item.minutes)); return report.trend.slice(-7).map((item) => <div className="tw-analytics-time-day" key={item.key} title={`${item.label}: ${formatMinutes(item.minutes)}`}><div className="tw-analytics-time-track"><span style={{ height: `${item.minutes / max * 100}%` }}/></div><small>{item.label}</small><b>{item.minutes >= 60 ? `${(item.minutes / 60).toFixed(1)}h` : `${Math.round(item.minutes)}m`}</b></div>); })()}
          </div>
        </section>
      </div>

      <section className="tw-panel tw-analytics-top-tasks">
        <div className="tw-panel-heading"><div><h2>Most time-consuming tasks</h2><p>Top tasks by tracked time within the selected period</p></div><span className="tw-panel-symbol">↗</span></div>
        {visibleTopTasks.length === 0 ? <AnalyticsEmpty text={query ? "No matching tasks." : "No tracked sessions in this period."} /> : <div className="tw-analytics-task-table"><div className="tw-analytics-table-head"><span>TASK</span><span>PROJECT</span><span>TRACKED TIME</span></div>{visibleTopTasks.map((task) => <button type="button" className="tw-analytics-table-row" key={task.id} onClick={() => onSelectTask(task.id)}><strong>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</strong><span>{task.projectName}</span><b>{formatMinutes(task.minutes)}</b></button>)}</div>}
      </section>

      <div className="tw-analytics-footnote">Reports are calculated from locally stored task timestamps and time entries. Historical status changes are not available unless they were recorded as task completion events.</div>
    </div>
  );
}

function AnalyticsStat({ label, value, detail, tone, glyph, change }: { label: string; value: string; detail: string; tone: string; glyph: string; change?: string }) {
  return <div className={`tw-stat-card tw-analytics-stat tone-${tone}`}><div className="tw-stat-top"><span>{label}</span><i>{glyph}</i></div><strong>{value}</strong><small>{detail}</small>{change && <em>{change}</em>}</div>;
}

function AnalyticsEmpty({ text }: { text: string }) {
  return <div className="tw-analytics-empty">{text}</div>;
}

function estimateVarianceLabel(percentage: number | null): string {
  if (percentage === null) return "No estimate data";
  if (percentage === 100) return "Tracked time matches the estimate";
  if (percentage > 100) return `${Math.round(percentage - 100)}% over the estimated time`;
  return `${Math.round(100 - percentage)}% under the estimated time`;
}

function comparisonLabel(current: number, previous: number | null): string {
  if (previous === null) return "All-time view";
  if (previous === 0) return current > 0 ? `+${current} vs previous period` : "No change vs previous period";
  const delta = ((current - previous) / previous) * 100;
  return `${delta >= 0 ? "↑" : "↓"} ${Math.abs(Math.round(delta))}% vs previous period`;
}

function comparisonMinutes(current: number, previous: number | null): string {
  if (previous === null) return "All-time view";
  if (previous === 0) return current > 0 ? `+${formatMinutes(current)} vs previous` : "No change vs previous";
  const delta = ((current - previous) / previous) * 100;
  return `${delta >= 0 ? "↑" : "↓"} ${Math.abs(Math.round(delta))}% vs previous period`;
}

function csvCell(value: string | number): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
