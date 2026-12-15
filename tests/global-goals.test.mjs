import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeGlobalGoal,
  getGlobalGoalProgress,
  buildGlobalGoalsDashboard,
  filterAndSortGlobalGoals
} from '../src/domain/goals/global-goals.mjs';

const now = new Date(2026, 11, 12, 12).getTime();
const mkGoal = (patch = {}) => normalizeGlobalGoal({
  id: 'g-1', title: 'Grow the product line', description: 'Workspace objective', category: 'Growth',
  priority: 'high', status: 'active', dueAt: now + 5 * 86400000, currentValue: 40, targetValue: 100,
  unit: '%', owner: 'Alex', linkedProjectIds: ['p-1'], linkedProjectGoalIds: [], linkedTaskIds: [], keyResults: [],
  createdAt: now - 10 * 86400000, updatedAt: now - 1000, ...patch
}, now);

const rows = [
  { ...mkGoal(), key: 'global:g-1', source: 'global', projects: [{ id: 'p-1', name: 'Website' }], progress: { percent: 40 } },
  { ...mkGoal({ id: 'g-2', title: 'Build the mobile beta', priority: 'critical', dueAt: now - 2 * 86400000, currentValue: 100, updatedAt: now }), key: 'global:g-2', source: 'global', projects: [{ id: 'p-2', name: 'Mobile' }], progress: { percent: 100 } },
  { ...mkGoal({ id: 'pg-1', title: 'Improve onboarding', status: 'completed', priority: 'normal', dueAt: null, linkedProjectIds: ['p-1'], currentValue: 1, targetValue: 1 }), key: 'project:p-1:pg-1', source: 'project', projects: [{ id: 'p-1', name: 'Website' }], progress: { percent: 100 } }
];

test('normalizes a workspace goal and deduplicates relationship IDs', () => {
  const goal = normalizeGlobalGoal({ id: 'g', title: '  Launch  ', linkedProjectIds: ['p1', 'p1', ' p2 '], linkedTaskIds: ['t1', 't1'] }, now);
  assert.equal(goal.title, 'Launch');
  assert.deepEqual(goal.linkedProjectIds, ['p1', 'p2']);
  assert.deepEqual(goal.linkedTaskIds, ['t1']);
  assert.equal(goal.priority, 'normal');
  assert.equal(goal.status, 'active');
});

test('rejects missing titles, negative values and invalid key results', () => {
  assert.throws(() => normalizeGlobalGoal({ id: 'g', title: '  ' }, now), /needs a title/);
  assert.throws(() => normalizeGlobalGoal({ id: 'g', title: 'Goal', currentValue: -1 }, now), /cannot be negative/);
  assert.throws(() => normalizeGlobalGoal({ id: 'g', title: 'Goal', keyResults: [{ title: 'KR', currentValue: 1, targetValue: 0 }] }, now), /positive target/);
});

test('goal progress uses key results before numeric and linked records', () => {
  const goal = mkGoal({ keyResults: [
    { id: 'kr1', title: 'Users', currentValue: 50, targetValue: 100, unit: 'users' },
    { id: 'kr2', title: 'Retention', currentValue: 25, targetValue: 50, unit: '%' }
  ] });
  assert.equal(getGlobalGoalProgress(goal).percent, 50);
  assert.equal(getGlobalGoalProgress(goal).source, 'key-results');
});

test('goal progress rolls up linked project goals when no direct target is defined', () => {
  const goal = mkGoal({ currentValue: null, targetValue: null, linkedProjectGoalIds: ['pg1', 'pg2'] });
  const result = getGlobalGoalProgress(goal, { projectGoals: [{ progress: { percent: 30 } }, { progress: { percent: 70 } }] });
  assert.equal(result.percent, 50);
  assert.equal(result.source, 'project-goals');
  assert.equal(result.label, '0/2 linked project goals complete');
});

test('goal progress can derive completion from linked task statuses', () => {
  const goal = mkGoal({ currentValue: null, targetValue: null, linkedTaskIds: ['t1', 't2'] });
  const result = getGlobalGoalProgress(goal, {
    linkedTasks: [{ id: 't1', status: 'done' }, { id: 't2', status: 'todo' }],
    statuses: [{ id: 'done', isCompleted: true }, { id: 'todo', isCompleted: false }]
  });
  assert.equal(result.percent, 50);
  assert.equal(result.label, '1/2 linked tasks complete');
});

test('dashboard metrics combine global and project goals into one portfolio view', () => {
  const result = buildGlobalGoalsDashboard(rows, now);
  assert.equal(result.total, 3);
  assert.equal(result.active, 2);
  assert.equal(result.completed, 1);
  assert.equal(result.overdue, 1);
  assert.equal(result.averageProgress, 80);
  assert.equal(result.dueSoon, 1);
  assert.equal(result.priorityBreakdown.find((item) => item.priority === 'normal').count, 0, 'project goals without a priority field are excluded from priority analytics');
  assert.equal(result.byProject.find((item) => item.id === 'p-1').count, 2);
  assert.equal(result.atRisk[0].id, 'g-2');
});

test('filters search across title, project and category and sorts by due date', () => {
  const result = filterAndSortGlobalGoals(rows, { query: 'mobile', sort: 'due' });
  assert.deepEqual(result.map((item) => item.id), ['g-2']);
});

test('filters preserve global-only and project-only scope', () => {
  assert.equal(filterAndSortGlobalGoals(rows, { source: 'global' }).length, 2);
  assert.equal(filterAndSortGlobalGoals(rows, { source: 'project' }).length, 1);
  assert.equal(filterAndSortGlobalGoals(rows, { status: 'completed' }).length, 1);
});
