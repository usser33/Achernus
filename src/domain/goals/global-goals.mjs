const DAY = 86400000;
const PRIORITIES = new Set(['low', 'normal', 'high', 'critical']);
const STATUSES = new Set(['active', 'completed', 'on-hold']);

export function normalizeGlobalGoal(value, now = Date.now()) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('A global goal must be a record.');
  const title = clean(value.title);
  if (!title) throw new Error('A goal needs a title.');
  const currentValue = finiteNonNegativeOrNull(value.currentValue, 'Current value');
  const targetValue = finitePositiveOrNull(value.targetValue, 'Target value');
  const keyResults = normalizeKeyResults(value.keyResults);
  return {
    id: clean(value.id),
    title,
    description: clean(value.description),
    category: clean(value.category) || 'General',
    priority: PRIORITIES.has(value.priority) ? value.priority : 'normal',
    status: STATUSES.has(value.status) ? value.status : 'active',
    dueAt: finiteOrNull(value.dueAt),
    currentValue,
    targetValue,
    unit: clean(value.unit),
    owner: clean(value.owner),
    linkedProjectIds: uniqueStrings(value.linkedProjectIds),
    linkedProjectGoalIds: uniqueStrings(value.linkedProjectGoalIds),
    linkedTaskIds: uniqueStrings(value.linkedTaskIds),
    keyResults,
    createdAt: finitePositive(value.createdAt, now),
    updatedAt: finitePositive(value.updatedAt, now)
  };
}

export function getGlobalGoalProgress(goal, { projectGoals = [], linkedTasks = [], statuses = [] } = {}) {
  const rows = normalizeKeyResults(goal?.keyResults);
  if (rows.length) {
    const progress = rows.map((row) => clamp(row.currentValue / row.targetValue * 100));
    return {
      percent: Math.round(progress.reduce((sum, item) => sum + item, 0) / progress.length),
      source: 'key-results', completed: progress.filter((item) => item >= 100).length,
      total: progress.length, label: `${progress.filter((item) => item >= 100).length}/${progress.length} key results complete`
    };
  }
  if (Number.isFinite(goal?.targetValue) && goal.targetValue > 0 && Number.isFinite(goal?.currentValue)) {
    const percent = goal.status === 'completed' ? 100 : clamp(goal.currentValue / goal.targetValue * 100);
    return { percent: Math.round(percent), source: 'numeric', completed: percent >= 100 ? 1 : 0, total: 1, label: `${goal.currentValue}/${goal.targetValue}${goal.unit ? ` ${goal.unit}` : ''}` };
  }
  if (projectGoals.length) {
    const values = projectGoals.map((item) => clamp(Number(item.progress?.percent ?? item.percent ?? 0)));
    const percent = values.reduce((sum, item) => sum + item, 0) / values.length;
    const completed = values.filter((item) => item >= 100).length;
    return { percent: Math.round(percent), source: 'project-goals', completed, total: values.length, label: `${completed}/${values.length} linked project goals complete` };
  }
  const completedIds = new Set((statuses ?? []).filter((item) => item.isCompleted).map((item) => item.id));
  if (linkedTasks.length) {
    const completed = linkedTasks.filter((task) => completedIds.has(task.status)).length;
    return { percent: Math.round(completed / linkedTasks.length * 100), source: 'linked-tasks', completed, total: linkedTasks.length, label: `${completed}/${linkedTasks.length} linked tasks complete` };
  }
  return { percent: goal?.status === 'completed' ? 100 : 0, source: 'manual', completed: goal?.status === 'completed' ? 1 : 0, total: 1, label: goal?.status === 'completed' ? 'Completed' : 'No progress source' };
}

export function buildGlobalGoalsDashboard(goals = [], now = Date.now()) {
  const rows = Array.isArray(goals) ? goals : [];
  const active = rows.filter((goal) => goal.status === 'active');
  const completed = rows.filter((goal) => goal.status === 'completed');
  const onHold = rows.filter((goal) => goal.status === 'on-hold');
  const overdue = active.filter((goal) => goal.dueAt != null && goal.dueAt < startOfLocalDay(now));
  const dueSoon = active.filter((goal) => goal.dueAt != null && goal.dueAt >= startOfLocalDay(now) && goal.dueAt <= now + 7 * DAY).sort((a, b) => a.dueAt - b.dueAt);
  const progressRows = rows.map((goal) => ({ goal, percent: clamp(Number(goal.progress?.percent ?? (goal.status === 'completed' ? 100 : 0))) }));
  const averageProgress = progressRows.length ? Math.round(progressRows.reduce((sum, item) => sum + item.percent, 0) / progressRows.length) : 0;
  // Project-local goals do not define priority; only count goals with an explicit workspace priority.
  const priorityRows = active.filter((goal) => goal.source === 'global' || !goal.source);
  const priorityBreakdown = ['critical', 'high', 'normal', 'low'].map((priority) => ({ priority, count: priorityRows.filter((goal) => goal.priority === priority).length }));
  const statusBreakdown = [
    { status: 'active', count: active.length }, { status: 'completed', count: completed.length }, { status: 'on-hold', count: onHold.length }
  ];
  const projectMap = new Map();
  for (const goal of rows) for (const project of goal.projects ?? []) {
    const item = projectMap.get(project.id) ?? { id: project.id, name: project.name, count: 0, completed: 0, progressTotal: 0 };
    item.count += 1;
    item.completed += goal.status === 'completed' ? 1 : 0;
    item.progressTotal += Number(goal.progress?.percent ?? 0);
    projectMap.set(project.id, item);
  }
  const byProject = [...projectMap.values()].map((item) => ({ ...item, averageProgress: item.count ? Math.round(item.progressTotal / item.count) : 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const upcoming = [...active].filter((goal) => goal.dueAt != null).sort((a, b) => a.dueAt - b.dueAt).slice(0, 6);
  const atRisk = overdue.slice().sort((a, b) => a.dueAt - b.dueAt).slice(0, 6);
  const recent = rows.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  return {
    total: rows.length, active: active.length, completed: completed.length, onHold: onHold.length,
    overdue: overdue.length, dueSoon: dueSoon.length, averageProgress,
    completionRate: rows.length ? Math.round(completed.length / rows.length * 100) : 0,
    priorityBreakdown, statusBreakdown, byProject, upcoming, atRisk, recent,
    dueSoonRows: dueSoon.slice(0, 6)
  };
}

export function filterAndSortGlobalGoals(goals, options = {}) {
  const query = clean(options.query).toLowerCase();
  const status = options.status ?? 'all';
  const priority = options.priority ?? 'all';
  const projectId = options.projectId ?? 'all';
  const source = options.source ?? 'all';
  const sort = options.sort ?? 'updated';
  const rows = (Array.isArray(goals) ? goals : []).filter((goal) => {
    if (status !== 'all' && goal.status !== status) return false;
    if (priority !== 'all' && goal.priority !== priority) return false;
    if (projectId !== 'all' && !(goal.projects ?? []).some((project) => project.id === projectId)) return false;
    if (source !== 'all' && goal.source !== source) return false;
    if (query) {
      const haystack = [goal.title, goal.description, goal.category, goal.owner, ...(goal.projects ?? []).map((project) => project.name)].join(' ').toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
  const sorters = {
    updated: (a, b) => b.updatedAt - a.updatedAt,
    created: (a, b) => b.createdAt - a.createdAt,
    due: (a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity),
    progress: (a, b) => Number(b.progress?.percent ?? 0) - Number(a.progress?.percent ?? 0),
    priority: (a, b) => priorityRank(b.priority) - priorityRank(a.priority)
  };
  return rows.sort(sorters[sort] ?? sorters.updated);
}

function normalizeKeyResults(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item === 'object').map((item, index) => {
    const title = clean(item.title);
    const currentValue = Number(item.currentValue ?? 0);
    const targetValue = Number(item.targetValue);
    if (!title || !Number.isFinite(currentValue) || currentValue < 0 || !Number.isFinite(targetValue) || targetValue <= 0) throw new Error(`Key result ${index + 1} needs a title, non-negative current value and positive target.`);
    return { id: clean(item.id) || `kr-${index + 1}`, title, currentValue, targetValue, unit: clean(item.unit) };
  });
}
function uniqueStrings(value) { return [...new Set((Array.isArray(value) ? value : []).filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean))]; }
function clean(value) { return typeof value === 'string' ? value.trim() : ''; }
function finiteOrNull(value) { return value == null || value === '' ? null : (Number.isFinite(Number(value)) ? Number(value) : null); }
function finiteNonNegativeOrNull(value, label) { const number = finiteOrNull(value); if (number !== null && number < 0) throw new Error(`${label} cannot be negative.`); return number; }
function finitePositiveOrNull(value, label) { const number = finiteOrNull(value); if (number !== null && number <= 0) throw new Error(`${label} must be greater than zero.`); return number; }
function finitePositive(value, fallback) { return Number.isFinite(value) && value > 0 ? value : fallback; }
function clamp(value) { return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)); }
function startOfLocalDay(value) { const date = new Date(value); date.setHours(0, 0, 0, 0); return date.getTime(); }
function priorityRank(value) { return ({ critical: 4, high: 3, normal: 2, low: 1 })[value] ?? 0; }
