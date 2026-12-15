import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTaskRecord } from '../src/domain/tasks/task-record.mjs';

test('legacy task records are normalized with safe defaults', () => {
  const normalized = normalizeTaskRecord({ id: 'legacy-1', title: 'Older task', createdAt: 100, updatedAt: 120 });
  assert.equal(normalized.description, '');
  assert.equal(normalized.status, 'todo');
  assert.equal(normalized.priority, 1);
  assert.equal(normalized.projectId, null);
  assert.equal(normalized.parentId, null);
  assert.equal(normalized.startAt, null);
  assert.equal(normalized.dueAt, null);
  assert.equal(normalized.completedAt, null);
  assert.equal(normalized.estimatedMinutes, null);
  assert.equal(normalized.actualMinutes, 0);
  assert.deepEqual(normalized.customFields, {});
  assert.equal(normalized.taskTypeId, null);
  assert.deepEqual(normalized.assigneeIds, []);
  assert.equal(normalized.archivedAt, null);
  assert.equal(normalized.order, 100);
});

test('task normalization preserves valid properties and deduplicates assignees', () => {
  const task = {
    id: 'full-1', title: 'Full task', description: 'Keep me', status: 'in-progress', priority: 3,
    projectId: 'p1', parentId: 'parent', startAt: 1000, dueAt: 2000, completedAt: null,
    estimatedMinutes: 45, actualMinutes: 12, customFields: { source: 'test' }, taskTypeId: 'type-a',
    assigneeIds: ['m1', 'm1', 'm2'], order: 2, createdAt: 1, updatedAt: 3, archivedAt: null
  };
  const normalized = normalizeTaskRecord(task);
  assert.deepEqual(normalized, { ...task, assigneeIds: ['m1', 'm2'] });
});

test('task normalization repairs corrupt optional fields without losing the core record', () => {
  const normalized = normalizeTaskRecord({
    id: 'bad-optional', title: 'Still visible', dueAt: Number.NaN, startAt: 'tomorrow',
    estimatedMinutes: -4, actualMinutes: Number.POSITIVE_INFINITY, customFields: null,
    assigneeIds: ['m1', null, 4, 'm1'], archivedAt: 'no'
  });
  assert.equal(normalized.title, 'Still visible');
  assert.equal(normalized.dueAt, null);
  assert.equal(normalized.startAt, null);
  assert.equal(normalized.estimatedMinutes, null);
  assert.equal(normalized.actualMinutes, 0);
  assert.deepEqual(normalized.customFields, {});
  assert.deepEqual(normalized.assigneeIds, ['m1']);
  assert.equal(normalized.archivedAt, null);
});

test('task record normalization preserves an immutable issue key when present', () => {
  const normalized = normalizeTaskRecord({ id: 'issue-1', title: 'A task', issueKey: 'uvo-42' });
  assert.equal(normalized.issueKey, 'UVO-42');
});
