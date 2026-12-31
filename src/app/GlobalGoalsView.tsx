import React, { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { GlobalGoal, Project, ProjectGoal, Task, TaskStatusDefinition } from '../core/models/entities';
import { GlobalGoalsService, type GlobalGoalInput } from '../domain/goals/GlobalGoalsService';
import { getGlobalGoalProgress, buildGlobalGoalsDashboard, filterAndSortGlobalGoals, type GoalDashboardItem } from '../domain/goals/global-goals.mjs';
import { getGoalOutcomeProgress } from '../domain/projects/project-operations.mjs';
import { ProjectWorkspaceService } from '../domain/projects/ProjectWorkspaceService';

interface Props {
  service: GlobalGoalsService;
  projectWorkspaceService: ProjectWorkspaceService;
  projects: Project[];
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  onSelectProject: (id: string, tab?: 'overview' | 'goals') => void;
  onSelectTask: (id: string) => void;
  initialGoalId?: string | null;
  onInitialGoalHandled?: () => void;
}

type SourceKind = 'global' | 'project';
type GoalRow = {
  id: string;
  key: string;
  source: SourceKind;
  title: string;
  description: string;
  status: 'active' | 'completed' | 'on-hold';
  priority: 'low' | 'normal' | 'high' | 'critical';
  category: string;
  owner: string;
  dueAt: number | null;
  createdAt: number;
  updatedAt: number;
  progress: { percent: number; source: string; completed: number; total: number; label: string };
  projects: Array<{ id: string; name: string }>;
  linkedTaskIds: string[];
  record: GlobalGoal | ProjectGoal;
};
type ProjectGoalRow = { goal: ProjectGoal; project: Project };
type EditorValue = {
  title: string; description: string; category: string; priority: GlobalGoal['priority']; status: GlobalGoal['status'];
  dueDate: string; currentValue: string; targetValue: string; unit: string; owner: string;
  linkedProjectIds: string[]; linkedProjectGoalIds: string[]; linkedTaskIds: string[];
};

const EMPTY_EDITOR: EditorValue = {
  title: '', description: '', category: 'Strategic', priority: 'high', status: 'active', dueDate: '',
  currentValue: '', targetValue: '', unit: '', owner: '', linkedProjectIds: [], linkedProjectGoalIds: [], linkedTaskIds: []
};

export function GlobalGoalsView({ service, projectWorkspaceService, projects, tasks, statuses, onSelectProject, onSelectTask, initialGoalId, onInitialGoalHandled }: Props) {
  const [globalGoals, setGlobalGoals] = useState<GlobalGoal[]>([]);
  const [projectGoalRows, setProjectGoalRows] = useState<ProjectGoalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'overview' | 'all'>('overview');
  const [sourceFilter, setSourceFilter] = useState<'all' | SourceKind>('all');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [sort, setSort] = useState('updated');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [editing, setEditing] = useState<GlobalGoal | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorValue>(EMPTY_EDITOR);
  const handledInitialGoalId = useRef<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const [globalRows, projectRows] = await Promise.all([
        service.list(),
        Promise.all(projects.map(async (project) => {
          const data = await projectWorkspaceService.load(project.id);
          return data.goals.map((goal) => ({ goal, project }));
        }))
      ]);
      setGlobalGoals(globalRows);
      setProjectGoalRows(projectRows.flat());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load goals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [globalRows, projectRows] = await Promise.all([
          service.list(),
          Promise.all(projects.map(async (project) => {
            try {
              const data = await projectWorkspaceService.load(project.id);
              return data.goals.map((goal) => ({ goal, project }));
            } catch (cause) {
              console.warn(`Achernus: goals for project ${project.id} could not be loaded`, cause);
              return [] as ProjectGoalRow[];
            }
          }))
        ]);
        if (active) { setGlobalGoals(globalRows); setProjectGoalRows(projectRows.flat()); setError(null); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load goals.');
      } finally { if (active) setLoading(false); }
    };
    void load();
    const unsubscribe = service.subscribe(() => { void load(); });
    return () => { active = false; unsubscribe(); };
  }, [service, projectWorkspaceService, projects]);

  const projectGoalProgress = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getGoalOutcomeProgress>>();
    for (const row of projectGoalRows) {
      const linkedTasks = tasks.filter((task) => (row.goal.linkedTaskIds ?? []).includes(task.id));
      map.set(row.goal.id, getGoalOutcomeProgress(row.goal, linkedTasks, statuses));
    }
    return map;
  }, [projectGoalRows, tasks, statuses]);

  const goalRows = useMemo<GoalDashboardItem[]>(() => {
    const globalRows: GoalRow[] = globalGoals.map((goal) => {
      const contributingGoals = (goal.linkedProjectGoalIds ?? []).map((id) => ({ progress: projectGoalProgress.get(id) })).filter((item) => item.progress);
      const linkedTasks = tasks.filter((task) => goal.linkedTaskIds.includes(task.id));
      const projectIds = new Set(goal.linkedProjectIds);
      for (const linked of goal.linkedProjectGoalIds) {
        const row = projectGoalRows.find((item) => item.goal.id === linked);
        if (row) projectIds.add(row.project.id);
      }
      for (const task of linkedTasks) if (task.projectId) projectIds.add(task.projectId);
      const linkedProjects = projects.filter((project) => projectIds.has(project.id)).map((project) => ({ id: project.id, name: project.name }));
      return {
        id: goal.id, key: `global:${goal.id}`, source: 'global', title: goal.title, description: goal.description,
        status: goal.status, priority: goal.priority, category: goal.category, owner: goal.owner, dueAt: goal.dueAt,
        createdAt: goal.createdAt, updatedAt: goal.updatedAt,
        progress: getGlobalGoalProgress(goal, { projectGoals: contributingGoals, linkedTasks, statuses }),
        projects: linkedProjects, linkedTaskIds: goal.linkedTaskIds, record: goal
      };
    });
    const projectRows: GoalRow[] = projectGoalRows.map(({ goal, project }) => ({
      id: goal.id, key: `project:${project.id}:${goal.id}`, source: 'project', title: goal.title, description: goal.description,
      status: goal.status, priority: 'normal', category: 'Project goal', owner: '', dueAt: goal.dueAt,
      createdAt: goal.createdAt, updatedAt: goal.updatedAt,
      progress: projectGoalProgress.get(goal.id) ?? { percent: 0, source: 'manual', completed: 0, total: 1, label: 'No progress source' },
      projects: [{ id: project.id, name: project.name }], linkedTaskIds: goal.linkedTaskIds ?? [], record: goal
    }));
    return [...globalRows, ...projectRows];
  }, [globalGoals, projectGoalRows, projectGoalProgress, tasks, projects, statuses]);

  const metrics = useMemo(() => buildGlobalGoalsDashboard(goalRows), [goalRows]);
  const filtered = useMemo(() => filterAndSortGlobalGoals(goalRows, { query, status: statusFilter, priority: priorityFilter, projectId: projectFilter, source: sourceFilter, sort }), [goalRows, query, statusFilter, priorityFilter, projectFilter, sourceFilter, sort]);
  const globalCount = globalGoals.length;
  const projectCount = projectGoalRows.length;

  const openCreate = () => { setEditing(null); setEditor(EMPTY_EDITOR); setError(null); setNotice(null); setShowEditor(true); };
  const openEdit = (goal: GlobalGoal) => {
    setEditing(goal);
    setEditor({
      title: goal.title, description: goal.description, category: goal.category, priority: goal.priority, status: goal.status,
      dueDate: toDateInput(goal.dueAt), currentValue: goal.currentValue?.toString() ?? '', targetValue: goal.targetValue?.toString() ?? '',
      unit: goal.unit, owner: goal.owner, linkedProjectIds: goal.linkedProjectIds, linkedProjectGoalIds: goal.linkedProjectGoalIds, linkedTaskIds: goal.linkedTaskIds
    });
    setError(null); setNotice(null); setShowEditor(true);
  };

  useEffect(() => {
    if (!initialGoalId || loading || handledInitialGoalId.current === initialGoalId) return;
    const target = globalGoals.find((goal) => goal.id === initialGoalId);
    handledInitialGoalId.current = initialGoalId;
    if (target) openEdit(target);
    onInitialGoalHandled?.();
  }, [globalGoals, initialGoalId, loading, onInitialGoalHandled]);

  const setEditorField = <K extends keyof EditorValue>(key: K, value: EditorValue[K]) => setEditor((current) => ({ ...current, [key]: value }));
  const toggleEditorArray = (key: 'linkedProjectIds' | 'linkedProjectGoalIds' | 'linkedTaskIds', id: string) => {
    setEditor((current) => ({ ...current, [key]: current[key].includes(id) ? current[key].filter((item) => item !== id) : [...current[key], id] }));
  };

  const saveGoal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor.title.trim()) return;
    setSaving(true); setError(null);
    try {
      const selectedProjectGoalIds = editor.linkedProjectGoalIds;
      const derivedProjectIds = projectGoalRows.filter((row) => selectedProjectGoalIds.includes(row.goal.id)).map((row) => row.project.id);
      const input: GlobalGoalInput = {
        title: editor.title, description: editor.description, category: editor.category, priority: editor.priority, status: editor.status,
        dueAt: editor.dueDate ? fromDateInput(editor.dueDate) : null,
        currentValue: editor.currentValue.trim() ? Number(editor.currentValue) : null,
        targetValue: editor.targetValue.trim() ? Number(editor.targetValue) : null,
        unit: editor.unit, owner: editor.owner,
        linkedProjectIds: [...new Set([...editor.linkedProjectIds, ...derivedProjectIds])],
        linkedProjectGoalIds: selectedProjectGoalIds, linkedTaskIds: editor.linkedTaskIds
      };
      if (editing) await service.update(editing.id, input);
      else await service.create(input);
      setShowEditor(false); setNotice(editing ? 'Global goal updated.' : 'Global goal created.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this goal.');
    } finally { setSaving(false); }
  };

  const changeGlobalStatus = async (goal: GlobalGoal, status: GlobalGoal['status']) => {
    try { await service.update(goal.id, { status }); setNotice(`“${goal.title}” updated.`); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update goal.'); }
  };
  const deleteGlobalGoal = async (goal: GlobalGoal) => {
    if (!window.confirm(`Delete the global goal “${goal.title}”? This will not delete any linked project goals or tasks.`)) return;
    try { await service.delete(goal.id); setNotice('Global goal deleted.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete goal.'); }
  };
  const openProjectGoal = (row: GoalRow) => {
    const project = row.projects[0];
    if (project) onSelectProject(project.id, 'goals');
  };

  return (
    <div className="tw-goals-page">
      <div className="tw-page-heading tw-goals-heading">
        <div><span className="tw-eyebrow">WORKSPACE / STRATEGY</span><h1>Global Goals</h1><p>One strategic view of workspace objectives and every project's outcomes.</p></div>
        <div className="tw-goals-heading-actions"><button className="tw-secondary-button" onClick={() => { setTab('all'); setSourceFilter('project'); }}>↗ Project goals <span>{projectCount}</span></button><button className="tw-primary-button" onClick={openCreate}>＋ New global goal</button></div>
      </div>

      <div className="tw-goals-nav">
        <button className={tab === 'overview' ? 'is-active' : ''} onClick={() => setTab('overview')}>Overview</button>
        <button className={tab === 'all' ? 'is-active' : ''} onClick={() => { setTab('all'); setSourceFilter('all'); }}>All goals <small>{goalRows.length}</small></button>
        <button className={tab === 'all' && sourceFilter === 'global' ? 'is-active' : ''} onClick={() => { setTab('all'); setSourceFilter('global'); }}>Global <small>{globalCount}</small></button>
        <button className={tab === 'all' && sourceFilter === 'project' ? 'is-active' : ''} onClick={() => { setTab('all'); setSourceFilter('project'); }}>Project goals <small>{projectCount}</small></button>
      </div>

      {error && <div className="tw-error" role="alert">{error}<button className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}
      {notice && <div className="tw-goals-notice" role="status">{notice}<button onClick={() => setNotice(null)} aria-label="Dismiss notice">×</button></div>}

      {tab === 'overview' ? (
        <>
          <div className="tw-goals-kpis">
            <GoalKpi label="TOTAL GOALS" value={metrics.total} detail={`${globalCount} workspace · ${projectCount} project`} icon="◎" />
            <GoalKpi label="AVERAGE PROGRESS" value={`${metrics.averageProgress}%`} detail="Across all tracked outcomes" icon="↗" tone="accent" />
            <GoalKpi label="ON TRACK" value={Math.max(0, metrics.active - metrics.overdue)} detail="Active with no overdue target" icon="◉" tone="green" />
            <GoalKpi label="DUE SOON" value={metrics.dueSoon} detail="Deadlines within seven days" icon="◷" tone="amber" />
            <GoalKpi label="AT RISK" value={metrics.overdue} detail="Active goals past due" icon="!" tone="red" />
            <GoalKpi label="COMPLETED" value={metrics.completed} detail={`${metrics.completionRate}% completion rate`} icon="✓" tone="green" />
          </div>

          <div className="tw-goals-dashboard-grid">
            <section className="tw-panel tw-goals-overview-panel">
              <div className="tw-goals-panel-heading"><div><span className="tw-eyebrow">PORTFOLIO HEALTH</span><h2>Overall progress</h2><p>How close the workspace is to its current objectives.</p></div><span className="tw-goals-panel-icon">◎</span></div>
              <div className="tw-goals-progress-overview">
                <div className="tw-goals-progress-ring" style={{ '--goal-progress': `${metrics.averageProgress}%` } as React.CSSProperties & { '--goal-progress': string }}><div><strong>{metrics.averageProgress}%</strong><small>average</small></div></div>
                <div className="tw-goals-progress-summary">
                  <div><strong>{metrics.active}</strong><span>Active</span></div><div><strong>{metrics.completed}</strong><span>Completed</span></div><div><strong>{metrics.onHold}</strong><span>On hold</span></div>
                  <div className="tw-goals-mini-legend"><i className="is-active"/> Active <i className="is-complete"/> Completed <i className="is-hold"/> On hold</div>
                </div>
              </div>
              <div className="tw-goals-status-stack">{metrics.statusBreakdown.map((item) => <div className="tw-goals-status-row" key={item.status}><span>{titleCase(item.status)}</span><div><i className={`is-${item.status}`} style={{ width: `${metrics.total ? item.count / metrics.total * 100 : 0}%` }}/></div><b>{item.count}</b></div>)}</div>
            </section>

            <section className="tw-panel tw-goals-project-panel">
              <div className="tw-goals-panel-heading"><div><span className="tw-eyebrow">PROJECT ALIGNMENT</span><h2>Goals by project</h2><p>Project-linked outcomes and their average completion.</p></div><span className="tw-goals-panel-icon">▦</span></div>
              {metrics.byProject.length ? <div className="tw-goals-project-bars">{metrics.byProject.slice(0, 7).map((item) => <button key={item.id} className="tw-goals-project-bar" onClick={() => onSelectProject(item.id, 'goals')}><span>{item.name}</span><div><i style={{ width: `${item.averageProgress}%` }}/></div><b>{item.averageProgress}%</b><small>{item.count} goals</small></button>)}</div> : <GoalEmpty title="No project goals yet" detail="Project goals will appear here automatically when you create them inside a project." />}
            </section>

            <section className="tw-panel tw-goals-priority-panel">
              <div className="tw-goals-panel-heading"><div><span className="tw-eyebrow">FOCUS DISTRIBUTION</span><h2>Priority breakdown</h2><p>Workspace goals by strategic urgency. Project goals have no separate priority field.</p></div><span className="tw-goals-panel-icon">⌁</span></div>
              <div className="tw-goals-priority-list">{metrics.priorityBreakdown.map((item) => <div key={item.priority} className="tw-goals-priority-row"><span className={`tw-goals-priority-dot is-${item.priority}`}/><span>{titleCase(item.priority)}</span><div><i style={{ width: `${metrics.active ? item.count / metrics.active * 100 : 0}%` }}/></div><b>{item.count}</b></div>)}</div>
              <div className="tw-goals-priority-foot"><span>{globalGoals.filter((goal) => goal.status === 'active').length} active workspace goals</span><span>{metrics.overdue} overdue overall</span></div>
            </section>

            <section className="tw-panel tw-goals-deadline-panel">
              <div className="tw-goals-panel-heading"><div><span className="tw-eyebrow">DELIVERY RADAR</span><h2>Upcoming deadlines</h2><p>Near-term objectives requiring attention.</p></div><span className="tw-goals-panel-icon">◷</span></div>
              {metrics.upcoming.length ? <div className="tw-goals-deadline-list">{metrics.upcoming.map((goal: GoalRow) => <GoalCompactRow key={goal.key} goal={goal as GoalRow} onOpen={() => goal.source === 'project' ? openProjectGoal(goal as GoalRow) : openEdit(goal.record as GlobalGoal)} />)}</div> : <GoalEmpty title="No upcoming deadlines" detail="Goals with target dates will be shown here."/>}
            </section>

            <section className="tw-panel tw-goals-risk-panel">
              <div className="tw-goals-panel-heading"><div><span className="tw-eyebrow">ATTENTION REQUIRED</span><h2>At-risk goals</h2><p>Active goals whose target date has passed.</p></div><span className="tw-goals-risk-count">{metrics.overdue}</span></div>
              {metrics.atRisk.length ? <div className="tw-goals-risk-list">{metrics.atRisk.map((goal: GoalRow) => <GoalCompactRow key={goal.key} goal={goal} risk onOpen={() => goal.source === 'project' ? openProjectGoal(goal) : openEdit(goal.record as GlobalGoal)} />)}</div> : <div className="tw-goals-clear-state"><span>✓</span><strong>All clear</strong><small>No active goals are past their deadline.</small></div>}
            </section>

            <section className="tw-panel tw-goals-recent-panel">
              <div className="tw-goals-panel-heading"><div><span className="tw-eyebrow">WORKSPACE MOMENTUM</span><h2>Recently updated</h2><p>Latest changes across global and project goals.</p></div><button className="tw-text-button" onClick={() => { setTab('all'); setSourceFilter('all'); }}>View all</button></div>
              {metrics.recent.length ? <div className="tw-goals-recent-list">{metrics.recent.map((goal: GoalRow) => <GoalCompactRow key={goal.key} goal={goal as GoalRow} onOpen={() => goal.source === 'project' ? openProjectGoal(goal as GoalRow) : openEdit(goal.record as GlobalGoal)} />)}</div> : <GoalEmpty title="No goals to show" detail="Create a global goal or add goals from a project."/>}
            </section>
          </div>
        </>
      ) : (
        <>
          <div className="tw-goals-toolbar">
            <label className="tw-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search goals, projects, owners..." /></label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="completed">Completed</option><option value="on-hold">On hold</option></select>
            <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option value="all">All priorities</option><option value="critical">Critical</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select>
            <select value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}><option value="all">All projects</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
            <select value={sort} onChange={(event) => setSort(event.target.value)}><option value="updated">Recently updated</option><option value="created">Recently created</option><option value="due">Due date</option><option value="progress">Progress</option><option value="priority">Priority</option></select>
            <div className="tw-goals-view-switch"><button className={view === 'grid' ? 'is-active' : ''} onClick={() => setView('grid')} aria-label="Grid view">▦</button><button className={view === 'list' ? 'is-active' : ''} onClick={() => setView('list')} aria-label="List view">☷</button></div>
          </div>
          <div className="tw-goals-results-line"><span>{filtered.length} goals</span><span>{sourceFilter === 'all' ? 'Global + project goals' : sourceFilter === 'global' ? 'Workspace goals' : 'Project goals'}</span></div>
          {loading ? <GoalEmpty title="Loading goals" detail="Collecting workspace and project outcomes..."/> : filtered.length ? <div className={view === 'grid' ? 'tw-goals-card-grid' : 'tw-goals-card-list'}>{filtered.map((goal) => <GoalCard key={goal.key} goal={goal as GoalRow} onEdit={goal.source === 'global' ? () => openEdit(goal.record as GlobalGoal) : undefined} onDelete={goal.source === 'global' ? () => void deleteGlobalGoal(goal.record as GlobalGoal) : undefined} onComplete={goal.source === 'global' ? () => void changeGlobalStatus(goal.record as GlobalGoal, goal.status === 'completed' ? 'active' : 'completed') : undefined} onOpenProject={goal.source === 'project' ? () => openProjectGoal(goal) : (projectId) => { if (projectId) onSelectProject(projectId, 'goals'); }} onSelectTask={onSelectTask} />)}</div> : <GoalEmpty title="No matching goals" detail="Adjust your filters or create a new global goal." action={<button className="tw-primary-button" onClick={openCreate}>＋ New global goal</button>}/>}
        </>
      )}

      {showEditor && <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setShowEditor(false); }}><form className="tw-composer tw-goals-editor" onSubmit={(event) => void saveGoal(event)}>
        <div className="tw-composer-top"><span>WORKSPACE OBJECTIVE</span><button type="button" className="tw-icon-button" onClick={() => setShowEditor(false)} aria-label="Close" disabled={saving}>×</button></div>
        <h2>{editing ? 'Edit global goal' : 'Create global goal'}</h2>
        <p className="tw-goals-editor-intro">Define a workspace-level outcome and connect it to projects, existing project goals and tasks.</p>
        <label className="tw-field-label">Goal title<input className="tw-field-input" autoFocus value={editor.title} onChange={(event) => setEditorField('title', event.target.value)} maxLength={140} placeholder="e.g. Launch the next product line" required /></label>
        <label className="tw-field-label">Description<textarea className="tw-field-input tw-textarea" rows={3} value={editor.description} onChange={(event) => setEditorField('description', event.target.value)} placeholder="What outcome are you trying to achieve?" /></label>
        <div className="tw-goals-form-grid">
          <label className="tw-field-label">Category<input className="tw-field-input" value={editor.category} onChange={(event) => setEditorField('category', event.target.value)} placeholder="Strategic, Growth, Personal..." /></label>
          <label className="tw-field-label">Owner<input className="tw-field-input" value={editor.owner} onChange={(event) => setEditorField('owner', event.target.value)} placeholder="Person responsible" /></label>
          <label className="tw-field-label">Priority<select className="tw-field-input" value={editor.priority} onChange={(event) => setEditorField('priority', event.target.value as GlobalGoal['priority'])}><option value="critical">Critical</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></label>
          <label className="tw-field-label">Status<select className="tw-field-input" value={editor.status} onChange={(event) => setEditorField('status', event.target.value as GlobalGoal['status'])}><option value="active">Active</option><option value="on-hold">On hold</option><option value="completed">Completed</option></select></label>
          <label className="tw-field-label">Target date<input className="tw-field-input" type="date" value={editor.dueDate} onChange={(event) => setEditorField('dueDate', event.target.value)} /></label>
          <label className="tw-field-label">Unit<input className="tw-field-input" value={editor.unit} onChange={(event) => setEditorField('unit', event.target.value)} placeholder="%, users, projects..." /></label>
          <label className="tw-field-label">Current value<input className="tw-field-input" type="number" min="0" step="any" value={editor.currentValue} onChange={(event) => setEditorField('currentValue', event.target.value)} placeholder="0" /></label>
          <label className="tw-field-label">Target value<input className="tw-field-input" type="number" min="0.000001" step="any" value={editor.targetValue} onChange={(event) => setEditorField('targetValue', event.target.value)} placeholder="100" /></label>
        </div>
        <div className="tw-goals-link-section"><div><strong>Related projects</strong><small>Projects connected to this workspace objective.</small></div><div className="tw-goals-check-grid">{projects.map((project) => <label key={project.id}><input type="checkbox" checked={editor.linkedProjectIds.includes(project.id)} onChange={() => toggleEditorArray('linkedProjectIds', project.id)}/><span>{project.name}</span></label>)}</div></div>
        <div className="tw-goals-link-section"><div><strong>Contributing project goals</strong><small>Link existing project goals to calculate roll-up progress.</small></div>{projectGoalRows.length ? <div className="tw-goals-link-list">{projectGoalRows.map(({ goal, project }) => <label key={goal.id}><input type="checkbox" checked={editor.linkedProjectGoalIds.includes(goal.id)} onChange={() => toggleEditorArray('linkedProjectGoalIds', goal.id)}/><span><b>{goal.title}</b><small>{project.name}</small></span></label>)}</div> : <small className="tw-goals-muted">No project goals available yet.</small>}</div>
        <div className="tw-goals-link-section"><div><strong>Supporting tasks</strong><small>Task completion can contribute to goal progress when no numeric target or linked project goal is set.</small></div><select className="tw-field-input tw-goals-task-select" multiple value={editor.linkedTaskIds} onChange={(event) => setEditorField('linkedTaskIds', Array.from(event.currentTarget.selectedOptions).map((option) => option.value))}>{tasks.map((task) => <option key={task.id} value={task.id}>{task.issueKey ? `${task.issueKey} · ` : ''}${task.title}</option>)}</select></div>
        <div className="tw-modal-actions"><button type="button" className="tw-secondary-button" onClick={() => setShowEditor(false)} disabled={saving}>Cancel</button><button type="submit" className="tw-primary-button" disabled={saving || !editor.title.trim()}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Create goal'}</button></div>
      </form></div>}
    </div>
  );
}

function GoalKpi({ label, value, detail, icon, tone = '' }: { label: string; value: string | number; detail: string; icon: string; tone?: string }) {
  return <div className={`tw-goals-kpi ${tone ? `is-${tone}` : ''}`}><div><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{detail}</small></div>;
}

function GoalCard({ goal, onEdit, onDelete, onComplete, onOpenProject, onSelectTask }: { goal: GoalRow; onEdit?: () => void; onDelete?: () => void; onComplete?: () => void; onOpenProject?: (projectId?: string) => void; onSelectTask: (id: string) => void }) {
  const duePast = goal.status === 'active' && goal.dueAt !== null && goal.dueAt < startOfToday();
  return <article className={`tw-goals-card ${goal.status === 'completed' ? 'is-complete' : ''} ${duePast ? 'is-overdue' : ''}`}>
    <div className="tw-goals-card-top"><span className={`tw-goals-source is-${goal.source}`}>{goal.source === 'global' ? 'GLOBAL GOAL' : 'PROJECT GOAL'}</span><span className={`tw-goals-priority is-${goal.priority}`}>{goal.priority}</span></div>
    <div className="tw-goals-card-title"><h3>{goal.title}</h3><span className={`tw-goals-status is-${goal.status}`}>{duePast ? 'At risk' : titleCase(goal.status)}</span></div>
    {goal.description && <p className="tw-goals-card-description">{goal.description}</p>}
    <div className="tw-goals-card-progress"><div><span>Progress</span><strong>{goal.progress.percent}%</strong></div><div className="tw-goals-progress-track"><i style={{ width: `${goal.progress.percent}%` }}/></div><small>{goal.progress.label}</small></div>
    <div className="tw-goals-card-tags">{goal.category && <span>{goal.category}</span>}{goal.projects.slice(0, 2).map((project) => <button key={project.id} onClick={() => onOpenProject?.(project.id)} title={`Open ${project.name}`}>▦ {project.name}</button>)}{goal.projects.length > 2 && <span>+{goal.projects.length - 2} projects</span>}</div>
    <div className="tw-goals-card-meta"><span>◷ {goal.dueAt ? formatDate(goal.dueAt) : 'No target date'}</span><span>☷ {goal.linkedTaskIds.length} tasks</span>{goal.owner && <span>♙ {goal.owner}</span>}</div>
    {goal.linkedTaskIds.length > 0 && <div className="tw-goals-card-task-links">{goal.linkedTaskIds.slice(0, 2).map((id) => <button key={id} onClick={() => onSelectTask(id)}>↗ Open linked task</button>)}</div>}
    <div className="tw-goals-card-actions">{goal.source === 'global' ? <>{onEdit && <button onClick={onEdit}>Edit goal</button>}{onComplete && <button onClick={onComplete}>{goal.status === 'completed' ? 'Reopen' : 'Complete'}</button>}{onDelete && <button className="is-danger" onClick={onDelete}>Delete</button>}</> : <button onClick={() => onOpenProject?.()}>Open project goal ↗</button>}</div>
  </article>;
}

function GoalCompactRow({ goal, onOpen, risk = false }: { goal: GoalRow; onOpen: () => void; risk?: boolean }) {
  return <button className={`tw-goals-compact-row ${risk ? 'is-risk' : ''}`} onClick={onOpen}><span className="tw-goals-compact-icon">{goal.source === 'global' ? '◎' : '▦'}</span><span className="tw-goals-compact-copy"><strong>{goal.title}</strong><small>{goal.projects.map((project) => project.name).join(' · ') || 'Workspace goal'}</small><i><b style={{ width: `${goal.progress.percent}%` }}/></i></span><span className="tw-goals-compact-progress">{goal.progress.percent}%</span><time>{goal.dueAt ? formatDate(goal.dueAt) : 'No date'}</time></button>;
}

function GoalEmpty({ title, detail, action }: { title: string; detail: string; action?: React.ReactNode }) {
  return <div className="tw-goals-empty"><span>◎</span><strong>{title}</strong><p>{detail}</p>{action}</div>;
}

function titleCase(value: string): string { return value.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function startOfToday(): number { const date = new Date(); date.setHours(0, 0, 0, 0); return date.getTime(); }
function toDateInput(value: number | null): string { if (!Number.isFinite(value)) return ''; const date = new Date(value as number); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function fromDateInput(value: string): number { return new Date(`${value}T12:00:00`).getTime(); }
function formatDate(value: number): string { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value)); }
