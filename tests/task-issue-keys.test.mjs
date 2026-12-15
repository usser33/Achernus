import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TASK_ISSUE_PREFIX,
  formatTaskIssueKey,
  getNextTaskIssueNumber,
  normalizeTaskIssueKeys,
  parseTaskIssueNumber,
  selectStableTaskIssueKey
} from '../src/domain/tasks/task-issue-keys.mjs';
import { normalizeTaskRecord } from '../src/domain/tasks/task-record.mjs';

const task = (id, createdAt, issueKey) => ({ id, title: id, createdAt, ...(issueKey ? { issueKey } : {}) });

test('formats and parses stable UVO issue identifiers', () => {
  assert.equal(TASK_ISSUE_PREFIX, 'UVO');
  assert.equal(formatTaskIssueKey(1), 'UVO-1');
  assert.equal(formatTaskIssueKey(27), 'UVO-27');
  assert.equal(parseTaskIssueNumber('UVO-27'), 27);
  assert.equal(parseTaskIssueNumber('uvo-27'), 27);
  assert.equal(parseTaskIssueNumber('UVO-0'), null);
  assert.equal(parseTaskIssueNumber('UVO-x'), null);
  assert.equal(parseTaskIssueNumber('OTHER-27'), null);
  assert.throws(() => formatTaskIssueKey(0), /positive safe integer/);
});

test('assigns legacy task IDs in deterministic creation order without changing task IDs', () => {
  const legacy = [task('later', 300), task('first', 100), task('middle', 200)];
  const normalized = normalizeTaskIssueKeys(legacy);
  assert.deepEqual(normalized.tasks.map((item) => item.id), ['later', 'first', 'middle']);
  assert.deepEqual(normalized.tasks.map((item) => item.issueKey), ['UVO-3', 'UVO-1', 'UVO-2']);
  assert.equal(normalized.nextNumber, 4);
});

test('preserves valid issue keys and allocates above the highest existing sequence', () => {
  const normalized = normalizeTaskIssueKeys([
    task('legacy-a', 1),
    task('existing-14', 2, 'UVO-14'),
    task('legacy-b', 3),
    task('existing-4', 4, 'uvo-4')
  ]);
  assert.deepEqual(normalized.tasks.map((item) => item.issueKey), ['UVO-15', 'UVO-14', 'UVO-16', 'UVO-4']);
  assert.equal(normalized.nextNumber, 17);
});

test('repairs duplicate issue keys without reusing a valid identifier', () => {
  const normalized = normalizeTaskIssueKeys([
    task('original', 1, 'UVO-8'),
    task('duplicate', 2, 'UVO-8'),
    task('legacy', 3)
  ]);
  assert.deepEqual(normalized.tasks.map((item) => item.issueKey), ['UVO-8', 'UVO-9', 'UVO-10']);
  assert.equal(new Set(normalized.tasks.map((item) => item.issueKey)).size, 3);
});

test('an existing task keeps its issue key even if an incoming update contains a different one', () => {
  assert.equal(selectStableTaskIssueKey(task('task-a', 1, 'UVO-12'), task('task-a', 1, 'UVO-99')), 'UVO-12');
  assert.equal(selectStableTaskIssueKey(task('task-b', 1), task('task-b', 1, 'UVO-4')), 'UVO-4');
  assert.equal(selectStableTaskIssueKey(null, task('task-c', 1)), null);
});

test('counter never moves backwards after deletions or imported sequence restoration', () => {
  assert.equal(getNextTaskIssueNumber({ nextNumber: 21 }, [task('remaining', 1, 'UVO-8')]), 21);
  assert.equal(getNextTaskIssueNumber(undefined, [task('remaining', 1, 'UVO-8')]), 9);
});

test('task record normalization preserves a permanent identifier and leaves legacy IDs assignable', () => {
  const withKey = normalizeTaskRecord({ id: 'task-a', title: 'A', issueKey: 'uvo-7' });
  assert.equal(withKey.issueKey, 'UVO-7');
  const legacy = normalizeTaskRecord({ id: 'task-b', title: 'B' });
  assert.equal(Object.hasOwn(legacy, 'issueKey'), false);
});
