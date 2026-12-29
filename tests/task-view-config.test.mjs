import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TASK_VIEW_CONFIG,
  normalizeTaskViewConfig,
  countTaskViewFilters,
  compareNullableDates
} from '../src/domain/tasks/task-view-config.mjs';
import { dateInputToTimestamp } from '../src/domain/tasks/task-date-input.mjs';

test('saved task view preserves supported mode, grouping, sorting and page size', () => {
  const config = normalizeTaskViewConfig({ mode: 'cards', groupBy: 'project', sortBy: 'dueAt', sortDirection: 'asc', pageSize: 100 });
  assert.equal(config.mode, 'cards');
  assert.equal(config.groupBy, 'project');
  assert.equal(config.sortBy, 'dueAt');
  assert.equal(config.sortDirection, 'asc');
  assert.equal(config.pageSize, 100);
});

test('saved task view sanitizes invalid values and restores a usable Task column', () => {
  const config = normalizeTaskViewConfig({ mode: 'tabletop', groupBy: 'unknown', sortBy: 'random', pageSize: 500, columns: ['made-up', 'status', 'status'] });
  assert.equal(config.mode, 'table');
  assert.equal(config.groupBy, 'none');
  assert.equal(config.sortBy, 'updated');
  assert.equal(config.pageSize, 50);
  assert.deepEqual(config.columns, ['task', 'status']);
});

test('malformed saved view input falls back to defaults without throwing', () => {
  for (const input of [null, undefined, [], 'bad', 42]) {
    const normalized = normalizeTaskViewConfig(input);
    assert.equal(normalized.mode, DEFAULT_TASK_VIEW_CONFIG.mode);
    assert.ok(normalized.columns.includes('task'));
  }
});

test('active filter count reflects only non-default filters', () => {
  assert.equal(countTaskViewFilters(DEFAULT_TASK_VIEW_CONFIG), 0);
  assert.equal(countTaskViewFilters(normalizeTaskViewConfig({ statusId: 'doing', projectId: 'p1', tagId: 't1' })), 3);
});

test('unscheduled tasks remain last in ascending and descending date order', () => {
  assert.equal(compareNullableDates(null, 100, 'asc'), 1);
  assert.equal(compareNullableDates(null, 100, 'desc'), 1);
  assert.equal(compareNullableDates(100, null, 'asc'), -1);
  assert.equal(compareNullableDates(100, null, 'desc'), -1);
  assert.equal(compareNullableDates(100, 200, 'asc'), -100);
  assert.equal(compareNullableDates(100, 200, 'desc'), 100);
});

test('date edits preserve the original local clock time', () => {
  const previous = new Date(2026, 11, 11, 9, 37, 21, 123).getTime();
  const changed = new Date(dateInputToTimestamp('2026-12-15', previous));
  assert.deepEqual([changed.getFullYear(), changed.getMonth(), changed.getDate(), changed.getHours(), changed.getMinutes(), changed.getSeconds(), changed.getMilliseconds()], [2026, 11, 15, 9, 37, 21, 123]);
});

test('new date-only values use local noon and clearing removes the date', () => {
  const timestamp = dateInputToTimestamp('2026-12-15', null);
  const date = new Date(timestamp);
  assert.equal(date.getHours(), 12);
  assert.equal(date.getMinutes(), 0);
  assert.equal(dateInputToTimestamp('', timestamp), null);
});

test('invalid calendar dates leave the existing value unchanged', () => {
  const previous = new Date(2026, 11, 11, 8, 15).getTime();
  assert.equal(dateInputToTimestamp('2026-02-30', previous), previous);
  assert.equal(dateInputToTimestamp('not-a-date', previous), previous);
});

test('saved views accept sorting by every visible task-table field', () => {
  const sorters = ['title', 'status', 'priority', 'type', 'project', 'assignees', 'startAt', 'dueAt', 'tags', 'created', 'updated'];
  for (const sortBy of sorters) assert.equal(normalizeTaskViewConfig({ sortBy }).sortBy, sortBy);
});
