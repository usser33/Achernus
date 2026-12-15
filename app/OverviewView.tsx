import React, { useEffect, useMemo, useState } from "react";
import type {
  PriorityDefinition, Project, ProjectWorkspaceData, Task, TaskStatusDefinition, TimeEntry
} from "../core/models/entities";
import { EMPTY_PROJECT_WORKSPACE_DATA } from "../core/models/entities";
import { ProjectWorkspaceService } from "../domain/projects/ProjectWorkspaceService";
import { buildAuraMetrics } from "../domain/overview/aura-metrics.mjs";
import type { AuraMetrics } from "../domain/overview/aura-metrics.mjs";
import { WritingRhythmWidget } from "./WritingRhythmWidget";
import type { WritingRhythmData } from "../domain/writing-rhythm/writing-rhythm.mjs";
import { AstronomyClock } from "./AstronomyClock";
import type { AstronomyLocation } from "../domain/overview/astronomy-clock.mjs";

type ModuleId = "overview" | "inbox" | "tasks" | "projects" | "calendar" | "boards" | "time" | "analytics" | "studio";
type CrmQuickAction = "contact" | "company" | "activity";

interface Props {
  tasks: Task[];
  projects: Project[];
  completedStatusIds: Set<string>;
  statuses: TaskStatusDefinition[];
  priorities: PriorityDefinition[];
  timeEntries: TimeEntry[];
  projectWorkspaceService: ProjectWorkspaceService;
  loading: boolean;
  onNavigate: (module: ModuleId) => void;
  onSelectProject: (id: string) => void;
  onSelectTask: (id: string) => void;
  onToggleTask: (task: Task) => void;
  onCreateTask: (projectId?: string | null) => void;
  onCreateProject: () => void;
  onProjectCrmAction: (projectId: string, action: CrmQuickAction) => void;
  writingRhythmData: WritingRhythmData;
  onSetWritingGoal: (value: number) => void;
  onSetWritingUnit: (unit: "words" | "characters") => void;
  onOpenWritingFile: (path: string) => void;
  astronomyLocation: AstronomyLocation | null;
  onSaveAstronomyLocation: (location: AstronomyLocation | null) => Promise<void>;
}

export function OverviewView(props: Props) {
  const { tasks, projects, completedStatusIds, statuses, priorities, timeEntries, projectWorkspaceService, loading,
    onNavigate, onSelectProject, onSelectTask, onToggleTask, onCreateTask, onCreateProject, onProjectCrmAction,
    writingRhythmData, onSetWritingGoal, onSetWritingUnit, onOpenWritingFile, astronomyLocation, onSaveAstronomyLocation } = props;
  const activeProjects = useMemo(() => projects.filter((project) => project.archivedAt === null && project.status !== "completed"), [projects]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(activeProjects[0]?.id ?? null);
  const [projectData, setProjectData] = useState<ProjectWorkspaceData>(EMPTY_PROJECT_WORKSPACE_DATA);
  const [projectDataLoading, setProjectDataLoading] = useState(false);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedProjectId || !activeProjects.some((project) => project.id === selectedProjectId)) {
      setSelectedProjectId(activeProjects[0]?.id ?? null);
    }
  }, [activeProjects, selectedProjectId]);

  useEffect(() => {
    let current = true;
    if (!selectedProjectId) {
      setProjectData(EMPTY_PROJECT_WORKSPACE_DATA);
      setProjectDataLoading(false);
      return () => { current = false; };
    }
    setProjectDataLoading(true);
    projectWorkspaceService.load(selectedProjectId)
      .then((data) => { if (current) setProjectData(data); })
      .catch(() => { if (current) setProjectData(EMPTY_PROJECT_WORKSPACE_DATA); })
      .finally(() => { if (current) setProjectDataLoading(false); });
    return () => { current = false; };
  }, [selectedProjectId, projectWorkspaceService]);

  const selectedProject = activeProjects.find((project) => project.id === selectedProjectId) ?? null;
  const activeTasks = tasks.filter((task) => task.archivedAt === null && !completedStatusIds.has(task.status) && task.status !== "cancelled");
  const completedTasks = tasks.filter((task) => task.archivedAt === null && completedStatusIds.has(task.status));
  const allTasks = tasks.filter((task) => task.archivedAt === null);
  const today = useMemo(() => dayBounds(new Date(clock)), [clock]);
  const week = useMemo(() => weekBounds(new Date(clock)), [clock]);
  const dueSoonEnd = useMemo(() => { const end = new Date(today.start); end.setDate(end.getDate() + 7); return end.getTime(); }, [today.start]);
  const dueToday = allTasks.filter((task) => overlapsDay(task.startAt, task.dueAt, today.start, today.end));
  const completedToday = allTasks.filter((task) => task.completedAt !== null && task.completedAt >= today.start && task.completedAt < today.end);
  const todayCompleted = dueToday.filter((task) => completedStatusIds.has(task.status)).length;
  const todayProgress = dueToday.length ? Math.round((todayCompleted / dueToday.length) * 100) : 0;
  const createdThisWeek = allTasks.filter((task) => task.createdAt >= week.start && task.createdAt < week.end).length;
  const completedThisWeek = completedTasks.filter((task) => task.completedAt !== null && task.completedAt >= week.start && task.completedAt < week.end).length;
  const dueSoon = activeTasks.filter((task) => task.dueAt !== null && task.dueAt >= today.start && task.dueAt < dueSoonEnd).length;
  const overdue = activeTasks.filter((task) => task.dueAt !== null && task.dueAt < today.start).length;
  const totalCompletion = allTasks.length ? Math.round(completedTasks.length / allTasks.length * 100) : 0;
  const statusCounts = statuses.map((status) => ({ ...status, count: allTasks.filter((task) => task.status === status.id).length })).filter((item) => item.count > 0);
  const totalStatusCount = statusCounts.reduce((sum, item) => sum + item.count, 0);
  const donut = buildDonut(statusCounts.map((item) => ({ count: item.count, color: item.color })), totalStatusCount);
  const selectedProjectTasks = selectedProject ? allTasks.filter((task) => task.projectId === selectedProject.id) : [];
  const projectCompleted = selectedProjectTasks.filter((task) => completedStatusIds.has(task.status)).length;
  const projectTaskProgress = selectedProjectTasks.length ? Math.round(projectCompleted / selectedProjectTasks.length * 100) : 0;
  const projectProgress = selectedProject?.progressMode === "manual" && selectedProject.manualProgress !== null ? selectedProject.manualProgress : projectTaskProgress;
  const projectCompanies = projectData.crmRecords.filter((item) => item.type === "company").length;
  const projectContacts = projectData.crmRecords.filter((item) => item.type === "contact").length;
  const projectActivities = projectData.crmActivities.length;
  const projectCover = safeCoverUrl(selectedProject?.coverImage ?? null);
  const activeTimeEntries = timeEntries.filter((entry) => entry.endedAt === null);
  const focusTasks = activeTasks.filter((task) => task.dueAt !== null).sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity)).slice(0, 3);
  const auraMetrics = useMemo(() => buildAuraMetrics({ tasks, completedStatusIds, now: clock }), [tasks, completedStatusIds, clock]);

  return (
    <div className="tw-page tw-overview-page tw-overview-with-aura">
      <div className="tw-overview-main-column">
      <section className="tw-welcome-panel">
        <div className="tw-welcome-copy">
          <div className="tw-eyebrow">PERSONAL OPERATIONS / WORKSPACE</div>
          <h1>Welcome back.</h1>
          <p>{new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(new Date())}</p>
          <div className="tw-today-progress-card">
            <div className="tw-today-progress-copy"><span>Your progress today</span><small>{dueToday.length ? `${todayCompleted} of ${dueToday.length} scheduled tasks completed` : `${completedToday.length} task${completedToday.length === 1 ? "" : "s"} completed today`}</small></div>
            <div className="tw-today-progress-ring" style={{ "--tw-ring-progress": `${todayProgress}%` } as React.CSSProperties}><strong>{dueToday.length ? `${todayProgress}%` : "—"}</strong></div>
          </div>
        </div>
        <div className="tw-welcome-actions">
          <button className="tw-icon-button" title="Open Workspace Studio" onClick={() => onNavigate("studio")}>✣</button>
          <button className="tw-icon-button" title="Open calendar" onClick={() => onNavigate("calendar")}>▦</button>
          <button className="tw-icon-button" title="View analytics" onClick={() => onNavigate("analytics")}>⌁</button>
          <button className="tw-primary-button" onClick={() => onCreateTask(selectedProject?.id ?? null)}>＋ Create New Task</button>
        </div>
      </section>

      <section className="tw-prime-stat-grid">
        <PrimeStat icon="▦" label="Total Tasks" value={allTasks.length} chip={`${createdThisWeek} new this week`} tone="violet" onClick={() => onNavigate("tasks")} />
        <PrimeStat icon="✓" label="Completed" value={completedTasks.length} chip={`${completedThisWeek} this week`} tone="green" onClick={() => onNavigate("tasks")} />
        <PrimeStat icon="◷" label="Active" value={activeTasks.length} chip={`${dueSoon} due soon`} tone="blue" onClick={() => onNavigate("tasks")} />
        <PrimeStat icon="!" label="Overdue" value={overdue} chip={overdue ? "Needs attention" : "All on track"} tone="red" onClick={() => onNavigate("tasks")} />
      </section>

      <div className="tw-prime-overview-grid">
        <section className="tw-panel tw-prime-project-panel">
          <div className="tw-panel-heading tw-prime-panel-heading"><div><h2>▣ Project Overview</h2><p>Every project, in one place.</p></div><button className="tw-secondary-button" onClick={() => onNavigate("projects")}>All Projects</button></div>
          {activeProjects.length > 0 && <div className="tw-project-switcher" role="tablist" aria-label="Select project">
            {activeProjects.slice(0, 6).map((project) => <button key={project.id} role="tab" aria-selected={selectedProjectId === project.id} className={selectedProjectId === project.id ? "is-active" : ""} onClick={() => setSelectedProjectId(project.id)}><i style={{ background: project.color ?? "#827aff" }}/>{project.name}</button>)}
            {activeProjects.length > 6 && <button onClick={() => onNavigate("projects")}>+{activeProjects.length - 6} more</button>}
          </div>}
          {selectedProject ? <>
            <button type="button" className={`tw-project-hero ${projectCover ? "has-cover" : ""}`} onClick={() => onSelectProject(selectedProject.id)} style={projectCover ? { backgroundImage: `linear-gradient(90deg,rgba(7,10,15,.82),rgba(7,10,15,.18)),url("${projectCover}")` } : { "--project-accent": selectedProject.color ?? "#827aff" } as React.CSSProperties}>
              <span className="tw-project-hero-copy"><span className="tw-project-hero-status"><i style={{ background: selectedProject.color ?? "#827aff" }}/>{titleCase(selectedProject.status)}</span><strong>{selectedProject.name}</strong><small>{selectedProject.description || "Open your project workspace"}</small></span>
              <span className="tw-project-hero-open">Open project ↗</span>
            </button>
            <div className="tw-project-kpi-grid">
              <ProjectKpi label="Progress" value={`${projectProgress}%`} detail={selectedProject.progressMode === "manual" ? "Manual progress" : `${projectCompleted}/${selectedProjectTasks.length} tasks`} icon="◔" progress={projectProgress}/>
              <ProjectKpi label="Tasks" value={`${projectCompleted}/${selectedProjectTasks.length}`} detail={`${selectedProjectTasks.length ? 100 - projectTaskProgress : 0}% remaining`} icon="✓"/>
              <ProjectKpi label="Team" value={projectDataLoading ? "…" : String(projectData.teamMembers.length)} detail={projectData.teamMembers.length ? "Members" : "No members yet"} icon="♙"/>
              <ProjectKpi label="Goals" value={String(projectData.goals.length)} detail={`${projectData.goals.filter((goal) => goal.status === "completed").length} completed`} icon="◎"/>
              <ProjectKpi label="Milestones" value={String(projectData.milestones.filter((milestone) => milestone.status !== "cancelled").length)} detail={`${projectData.milestones.filter((milestone) => milestone.status === "completed").length} completed`} icon="⚑"/>
            </div>
            <div className="tw-project-lower-grid">
              <div className="tw-project-lower-card"><div className="tw-project-lower-heading"><strong>Goals & OKRs</strong><span>Avg. progress {averageGoalProgress(projectData.goals)}%</span></div><div className="tw-goal-mini-grid">{[{ label: "Goals", value: projectData.goals.length, tone: "neutral" }, { label: "Completed", value: projectData.goals.filter((goal) => goal.status === "completed").length, tone: "green" }, { label: "At Risk", value: projectData.goals.filter((goal) => goal.status === "on-hold" || (goal.dueAt !== null && goal.dueAt < today.start && goal.status !== "completed")).length, tone: "amber" }].map((item) => <div className={`tw-goal-mini ${item.tone}`} key={item.label}><strong>{item.value}</strong><small>{item.label}</small></div>)}</div></div>
              <div className="tw-project-lower-card"><div className="tw-project-lower-heading"><strong>Milestones</strong><span>{projectData.milestones.filter((milestone) => milestone.status === "completed").length}/{projectData.milestones.length} completed</span></div><div className="tw-progress-track"><span style={{ width: `${projectData.milestones.length ? projectData.milestones.filter((milestone) => milestone.status === "completed").length / projectData.milestones.length * 100 : 0}%` }}/></div>{projectData.milestones.length ? <small>{projectData.milestones.filter((milestone) => milestone.status !== "completed" && milestone.status !== "cancelled").sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))[0]?.title ?? (projectData.milestones.some((milestone) => milestone.status === "cancelled") ? "No active milestones" : "All milestones completed")}</small> : <small>No milestones yet</small>}</div>
            </div>
            <div className="tw-project-overview-footer"><span>{projectCompanies} compan{projectCompanies === 1 ? "y" : "ies"} · {projectContacts} contacts · {projectActivities} CRM activities</span><button className="tw-text-button" onClick={() => onSelectProject(selectedProject.id)}>Open full workspace ↗</button></div>
          </> : <div className="tw-overview-empty-project"><span>▣</span><strong>No active projects yet</strong><p>Create a project to see its progress, team, goals and milestones here.</p><button className="tw-primary-button" onClick={onCreateProject}>＋ New Project</button></div>}
        </section>

        <aside className="tw-prime-overview-side">
          <section className="tw-panel tw-quick-actions-panel">
            <div className="tw-panel-heading"><div><h2>ϟ Quick Actions</h2><p>Common operations</p></div></div>
            <div className="tw-quick-action-grid">
              <QuickAction icon="＋" label="Create Task" onClick={() => onCreateTask(selectedProject?.id ?? null)}/>
              <QuickAction icon="▣" label="New Project" onClick={onCreateProject}/>
              <QuickAction icon="♙" label="Add Contact" disabled={!selectedProject} onClick={() => selectedProject && onProjectCrmAction(selectedProject.id, "contact")}/>
              <QuickAction icon="▤" label="Add Company" disabled={!selectedProject} onClick={() => selectedProject && onProjectCrmAction(selectedProject.id, "company")}/>
              <QuickAction icon="◷" label="Log Activity" disabled={!selectedProject} onClick={() => selectedProject && onProjectCrmAction(selectedProject.id, "activity")}/>
              <QuickAction icon="▥" label="View Reports" onClick={() => onNavigate("analytics")}/>
            </div>
          </section>
          <section className="tw-panel tw-task-status-panel">
            <div className="tw-panel-heading"><div><h2>◉ Task Status Overview</h2><p>Current workspace distribution</p></div><span className="tw-panel-symbol">◎</span></div>
            <div className="tw-status-donut-row"><div className="tw-status-donut" style={{ background: donut }}><div><strong>{allTasks.length}</strong><small>Total Tasks</small></div></div></div>
            <div className="tw-status-legend">{statusCounts.map((status) => <div key={status.id}><span><i style={{ background: status.color }}/>{status.label}</span><strong>{status.count}</strong></div>)}</div>
            <div className="tw-overview-completion"><span>Overall completion</span><strong>{totalCompletion}%</strong></div>
            <div className="tw-progress-track"><span style={{ width: `${totalCompletion}%` }}/></div>
          </section>
        </aside>
      </div>
      <div className="tw-overview-bottom-row">
        <section className="tw-panel tw-overview-focus-panel"><div className="tw-panel-heading"><div><h2>Upcoming Focus</h2><p>Tasks with the nearest due dates</p></div><button className="tw-text-button" onClick={() => onNavigate("tasks")}>View all ↗</button></div>
          {loading ? <div className="tw-empty-inline">Loading workspace…</div> : focusTasks.length ? focusTasks.map((task) => <button className="tw-overview-focus-row" key={task.id} onClick={() => onSelectTask(task.id)}><span className="tw-overview-focus-dot" style={{ background: priorities.find((item) => item.level === task.priority)?.color ?? "#8994aa" }}/><span><strong>{task.title}</strong><small>{task.issueKey ? `${task.issueKey} · ` : ""}{projects.find((project) => project.id === task.projectId)?.name ?? "Personal task"}</small></span><time>{task.dueAt ? formatShortDate(task.dueAt) : "No due date"}</time></button>) : <div className="tw-empty-inline">No upcoming dated tasks.</div>}
        </section>
        <section className="tw-panel tw-today-activity-panel"><div className="tw-panel-heading"><div><h2>Today</h2><p>Daily activity summary</p></div><button className="tw-text-button" onClick={() => onNavigate("calendar")}>Open calendar ↗</button></div><div className="tw-today-summary-grid"><div><strong>{dueToday.length}</strong><small>Scheduled</small></div><div><strong>{todayCompleted}</strong><small>Completed</small></div><div><strong>{completedToday.length}</strong><small>Finished today</small></div><div><strong>{activeTimeEntries.length}</strong><small>Running timers</small></div></div></section>
      </div>

      <AstronomyClock location={astronomyLocation} onSaveLocation={onSaveAstronomyLocation} />
      </div>
      <AuraSidebar metrics={auraMetrics} completedStatusIds={completedStatusIds} onSelectTask={onSelectTask} writingRhythmData={writingRhythmData} onSetWritingGoal={onSetWritingGoal} onSetWritingUnit={onSetWritingUnit} onOpenWritingFile={onOpenWritingFile} />
    </div>
  );
}

function AuraSidebar({ metrics, completedStatusIds, onSelectTask, writingRhythmData, onSetWritingGoal, onSetWritingUnit, onOpenWritingFile }: { metrics: AuraMetrics; completedStatusIds: Set<string>; onSelectTask: (id: string) => void; writingRhythmData: WritingRhythmData; onSetWritingGoal: (value: number) => void; onSetWritingUnit: (unit: "words" | "characters") => void; onOpenWritingFile: (path: string) => void }) {
  return (
    <aside className="tw-aura-sidebar" aria-label="Personal productivity summary">
      <div className="tw-aura-card">
        <header className="tw-aura-profile">
          <div className="tw-aura-profile-name"><span aria-hidden="true">♥</span><strong>User</strong></div>
          <time>{metrics.dateLabel}</time>
        </header>

        <section className="tw-aura-level" title="One Aura point is earned for each currently completed task. Every 100 points advances one level.">
          <div className="tw-aura-label">AURA LEVEL : <strong>{metrics.auraLevel}</strong></div>
          <AuraMeter value={metrics.auraLevelProgress} tone="aura" label="Aura level progress" />
          <span className="tw-aura-percent">{metrics.auraLevelProgress}%</span>
        </section>

        <section className="tw-aura-total" title="Aura points equal the number of currently completed, non-archived tasks.">
          <h3>AURA ✧</h3>
          <div><strong>TOTAL: {metrics.auraTotal}</strong><span className="tw-aura-divider">|</span><span>TODAY: {metrics.auraToday}</span></div>
          <small>1 point per completed task · 100 per level</small>
        </section>

        <section className="tw-aura-today-tasks" aria-label="Tasks due today">
          <div className="tw-aura-section-heading">
            <span>TODAY TASKS</span><strong>TASKS: {metrics.todayTasksCount}</strong>
          </div>
          <div className="tw-aura-today-legend" aria-label={`${metrics.todayTasksPendingCount} pending, ${metrics.todayTasksCompletedCount} completed`}>
            <span><i className="is-pending" aria-hidden="true">▱</i>{metrics.todayTasksPendingCount} pending</span>
            <span><i className="is-completed" aria-hidden="true">▰</i>{metrics.todayTasksCompletedCount} completed</span>
          </div>
          {metrics.todayTasksCount > 0 ? (
            <div className="tw-aura-today-markers" aria-label={`${metrics.todayTasksCount} tasks due today`}>
              {metrics.visibleTodayTasks.map((task) => {
                const completed = completedStatusIds.has(task.status);
                return <button key={task.id} type="button" className={`tw-aura-today-marker ${completed ? "is-completed" : "is-pending"}`} title={`${task.issueKey ? `${task.issueKey} · ` : ""}${task.title} — ${completed ? "completed" : "pending"} today`} aria-label={`Open ${completed ? "completed" : "pending"} task: ${task.title}`} onClick={() => onSelectTask(task.id)}>{completed ? "▰" : "▱"}</button>;
              })}
              {metrics.todayTasksOverflow > 0 && <span className="tw-aura-today-overflow" title={`${metrics.todayTasksOverflow} more tasks due today`}>+{metrics.todayTasksOverflow}</span>}
            </div>
          ) : <p className="tw-aura-empty">No tasks scheduled for today</p>}
        </section>

        <WritingRhythmWidget data={writingRhythmData} onSetDailyGoal={onSetWritingGoal} onSetUnit={onSetWritingUnit} onOpenFile={onOpenWritingFile} />

        <section className="tw-aura-week" title="Each dot represents a day in the Monday-to-Sunday week. Bright dots are days elapsed so far.">
          <h3>W E E K</h3>
          <div className="tw-aura-week-dots">
            {metrics.weekDays.map((day) => (
              <span key={day.label} className={`tw-aura-week-dot ${day.elapsed ? "is-elapsed" : "is-future"} ${day.isToday ? "is-today" : ""} ${day.completedCount > 0 ? "has-completion" : ""}`} title={`${day.label}: ${day.completedCount} task${day.completedCount === 1 ? "" : "s"} completed${day.isToday ? " · Today" : ""}`} aria-label={`${day.label}, ${day.elapsed ? "elapsed" : "upcoming"}, ${day.completedCount} completed`} />
            ))}
          </div>
          <small>{metrics.weekElapsedDays}/7 days elapsed</small>
        </section>

        <section className="tw-aura-calendar-progress" title="Percentage of the current calendar month elapsed.">
          <h3>M O N T H</h3>
          <AuraMeter value={metrics.monthProgress} tone="calendar" label="Calendar month elapsed" />
          <span>{metrics.monthProgress}%</span>
        </section>

        <section className="tw-aura-calendar-progress" title="Percentage of the current calendar year elapsed.">
          <h3>Y E A R</h3>
          <AuraMeter value={metrics.yearProgress} tone="calendar" label="Calendar year elapsed" />
          <span>{metrics.yearProgress}%</span>
        </section>
      </div>
    </aside>
  );
}

function AuraMeter({ value, tone, label }: { value: number; tone: "aura" | "calendar"; label: string }) {
  const safeValue = Math.max(0, Math.min(100, value));
  return <div className={`tw-aura-meter is-${tone}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={safeValue}>
    <span style={{ width: `${safeValue}%` }} />
  </div>;
}

function PrimeStat({ icon, label, value, chip, tone, onClick }: { icon: string; label: string; value: number; chip: string; tone: string; onClick: () => void }) {
  return <button type="button" className="tw-prime-stat-card" onClick={onClick}><span className={`tw-prime-stat-icon tone-${tone}`}>{icon}</span><span className="tw-prime-stat-chip">{chip}</span><small>{label}</small><strong>{value}</strong></button>;
}
function ProjectKpi({ label, value, detail, icon, progress }: { label: string; value: string; detail: string; icon: string; progress?: number }) {
  return <div className="tw-project-kpi"><span className="tw-project-kpi-icon">{icon}</span><small>{label}</small><strong>{value}</strong><span>{detail}</span>{progress !== undefined && <div className="tw-progress-track"><span style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}/></div>}</div>;
}
function QuickAction({ icon, label, onClick, disabled = false }: { icon: string; label: string; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className="tw-quick-action" onClick={onClick} disabled={disabled}><span>{icon}</span><small>{label}</small></button>;
}
function dayBounds(date: Date): { start: number; end: number } { const start = new Date(date); start.setHours(0, 0, 0, 0); const end = new Date(start); end.setDate(end.getDate() + 1); return { start: start.getTime(), end: end.getTime() }; }
function weekBounds(date: Date): { start: number; end: number } { const start = new Date(date); start.setHours(0, 0, 0, 0); const day = (start.getDay() + 6) % 7; start.setDate(start.getDate() - day); const end = new Date(start); end.setDate(end.getDate() + 7); return { start: start.getTime(), end: end.getTime() }; }
function overlapsDay(startAt: number | null, dueAt: number | null, dayStart: number, dayEnd: number): boolean { if (startAt !== null && dueAt !== null) return startAt < dayEnd && dueAt >= dayStart; return (startAt !== null && startAt >= dayStart && startAt < dayEnd) || (dueAt !== null && dueAt >= dayStart && dueAt < dayEnd); }
function buildDonut(items: Array<{ count: number; color: string }>, total: number): string { if (!total) return "conic-gradient(#293243 0 100%)"; let cursor = 0; const stops = items.map((item) => { const start = cursor; cursor += item.count / total * 100; return `${item.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`; }); return `conic-gradient(${stops.join(",")})`; }
function averageGoalProgress(goals: ProjectWorkspaceData["goals"]): number { const measurable = goals.filter((goal) => goal.targetValue !== null && goal.targetValue > 0 && goal.currentValue !== null); if (!measurable.length) return goals.length ? Math.round(goals.filter((goal) => goal.status === "completed").length / goals.length * 100) : 0; return Math.round(measurable.reduce((sum, goal) => sum + Math.min(100, Math.max(0, (goal.currentValue ?? 0) / (goal.targetValue ?? 1) * 100)), 0) / measurable.length); }
function safeCoverUrl(value: string | null): string | null { if (!value) return null; try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.href : null; } catch { return null; } }
function titleCase(value: string): string { return value.replace(/[-_]/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()); }
function formatShortDate(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(timestamp)); }
