import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTaskSchedule, validateParentLink, validateDependencySelection } from '../src/domain/tasks/validation.mjs';

const task = (id, parentId = null, projectId = null) => ({ id, parentId, projectId });

test('task schedule accepts all-day dates, timed dates and zero estimate', () => {
  assert.doesNotThrow(() => validateTaskSchedule(null, Date.UTC(2026, 11, 11), null));
  assert.doesNotThrow(() => validateTaskSchedule(Date.UTC(2026, 11, 11, 9), Date.UTC(2026, 11, 11, 10), 60));
  assert.doesNotThrow(() => validateTaskSchedule(100, 100, 0));
});

test('task schedule rejects non-finite timestamps', () => {
  assert.throws(() => validateTaskSchedule(Number.NaN, null, null), /start date must be a valid timestamp/);
  assert.throws(() => validateTaskSchedule(null, Number.POSITIVE_INFINITY, null), /due date must be a valid timestamp/);
});

test('task schedule rejects due dates before start dates', () => {
  assert.throws(() => validateTaskSchedule(200, 100, null), /earlier than its start date/);
});

test('task schedule rejects negative or non-finite estimates', () => {
  assert.throws(() => validateTaskSchedule(null, null, -1), /non-negative/);
  assert.throws(() => validateTaskSchedule(null, null, Number.NaN), /non-negative/);
});

test('parent links require an existing parent in the same project', () => {
  const tasks = [task('parent', null, 'p1')];
  assert.doesNotThrow(() => validateParentLink('child', 'parent', 'p1', tasks));
  assert.throws(() => validateParentLink('child', 'missing', 'p1', tasks), /no longer exists/);
  assert.throws(() => validateParentLink('child', 'parent', 'p2', tasks), /same project/);
});

test('parent links reject self-parenting and ancestor cycles', () => {
  const tasks = [task('A', 'B', 'p1'), task('B', null, 'p1')];
  assert.throws(() => validateParentLink('A', 'A', 'p1', tasks), /own parent/);
  assert.throws(() => validateParentLink('B', 'A', 'p1', tasks), /circular task hierarchy/);
});

test('parent links detect already-corrupted ancestor chains', () => {
  const tasks = [task('A', 'B', 'p1'), task('B', 'A', 'p1'), task('C', null, 'p1')];
  assert.throws(() => validateParentLink('C', 'A', 'p1', tasks), /existing task hierarchy contains a circular/);
});

test('dependency selection removes duplicates and accepts a valid acyclic graph', () => {
  const result = validateDependencySelection('C', ['A', 'A', 'B'], new Set(['A', 'B', 'C']), [
    { taskId: 'B', dependsOnTaskId: 'A' }
  ]);
  assert.deepEqual(result, ['A', 'B']);
});

test('dependency selection rejects self-links and missing tasks', () => {
  const ids = new Set(['A', 'B']);
  assert.throws(() => validateDependencySelection('A', ['A'], ids, []), /cannot depend on itself/);
  assert.throws(() => validateDependencySelection('A', ['missing'], ids, []), /no longer exists/);
});

test('dependency selection rejects direct and transitive cycles', () => {
  const ids = new Set(['A', 'B', 'C']);
  const edges = [
    { taskId: 'A', dependsOnTaskId: 'B' },
    { taskId: 'B', dependsOnTaskId: 'C' }
  ];
  assert.throws(() => validateDependencySelection('C', ['A'], ids, edges), /circular relationship/);
});

test('dependency replacement ignores the task own old edges but protects other paths', () => {
  const ids = new Set(['A', 'B', 'C']);
  const edges = [
    { taskId: 'A', dependsOnTaskId: 'B' },
    { taskId: 'B', dependsOnTaskId: 'C' }
  ];
  assert.throws(() => validateDependencySelection('C', ['A'], ids, edges), /circular relationship/);
  assert.deepEqual(validateDependencySelection('A', ['C'], ids, edges), ['C']);
});
