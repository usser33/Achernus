import test from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'America/New_York';

import {
  addLocalCalendarDays,
  classifyTaskTemporalKind,
  createDailyTimelineWindow,
  projectTaskToTimeline,
  projectTasksToTimeline,
  toLocalDateKey
} from '../src/domain/tasks/timeline-projection.mjs';

const localDate = (year, monthIndex, day, hour = 0, minute = 0) =>
  new Date(year, monthIndex, day, hour, minute, 0, 0);
const task = (id, overrides = {}) => ({
  id,
  title: id,
  startAt: null,
  dueAt: null,
  estimatedMinutes: null,
  order: 0,
  ...overrides
});
const range = (start, end) => ({ startAt: start.getTime(), endAt: end.getTime() });

 test('classifies timed, legacy all-day, deadline and unscheduled tasks', () => {
  assert.equal(classifyTaskTemporalKind(task('timed', { startAt: localDate(2027, 0, 4, 0).getTime() })), 'timed');
  assert.equal(classifyTaskTemporalKind(task('all-day', { dueAt: localDate(2027, 0, 4).getTime() })), 'all-day');
  assert.equal(classifyTaskTemporalKind(task('deadline', { dueAt: localDate(2027, 0, 4, 17).getTime() })), 'deadline');
  assert.equal(classifyTaskTemporalKind(task('unscheduled')), 'unscheduled');
});

test('projects a timed event and clips its visible geometry without changing source timestamps', () => {
  const startAt = localDate(2027, 0, 4, 8).getTime();
  const dueAt = localDate(2027, 0, 4, 11).getTime();
  const value = task('meeting', { startAt, dueAt });
  const projected = projectTaskToTimeline(value, range(localDate(2027, 0, 4, 9), localDate(2027, 0, 4, 10)));
  assert.equal(projected.kind, 'timed');
  assert.equal(projected.startAt, startAt);
  assert.equal(projected.endAt, dueAt);
  assert.equal(projected.visibleStartAt, localDate(2027, 0, 4, 9).getTime());
  assert.equal(projected.visibleEndAt, localDate(2027, 0, 4, 10).getTime());
  assert.equal(projected.continuesBefore, true);
  assert.equal(projected.continuesAfter, true);
  assert.equal(value.startAt, startAt);
  assert.equal(value.dueAt, dueAt);
});

test('uses half-open intervals: an event ending at range start is excluded', () => {
  const value = task('ended', {
    startAt: localDate(2027, 0, 4, 8).getTime(),
    dueAt: localDate(2027, 0, 4, 9).getTime()
  });
  assert.equal(projectTaskToTimeline(value, range(localDate(2027, 0, 4, 9), localDate(2027, 0, 4, 10))), null);
});

test('start-only tasks remain punctual markers when no estimate exists', () => {
  const startAt = localDate(2027, 0, 4, 9, 7).getTime();
  const projected = projectTaskToTimeline(task('point', { startAt }), range(localDate(2027, 0, 4, 9), localDate(2027, 0, 4, 10)));
  assert.equal(projected.durationSource, 'point');
  assert.equal(projected.endAt, null);
  assert.equal(projected.visualEndAt, null);
  assert.equal(projected.startAt, startAt);
});

test('estimated duration affects layout only and does not become a stored dueAt', () => {
  const startAt = localDate(2027, 0, 4, 9, 7).getTime();
  const value = task('estimated', { startAt, estimatedMinutes: 45 });
  const projected = projectTaskToTimeline(value, range(localDate(2027, 0, 4, 9), localDate(2027, 0, 4, 10)));
  assert.equal(projected.durationSource, 'estimated');
  assert.equal(projected.visualEndAt, startAt + 45 * 60_000);
  assert.equal(projected.endAt, null);
  assert.equal(value.dueAt, null);
});

test('an invalid non-positive scheduled interval becomes a warned point, not a negative block', () => {
  const startAt = localDate(2027, 0, 4, 9).getTime();
  const projected = projectTaskToTimeline(task('invalid', { startAt, dueAt: startAt - 1 }), range(localDate(2027, 0, 4, 8), localDate(2027, 0, 4, 10)));
  assert.equal(projected.durationSource, 'point');
  assert.deepEqual(projected.warnings, ['non-positive-scheduled-interval']);
  assert.equal(projected.visualEndAt, null);
});

test('date-only midnight tasks become one-day all-day projections', () => {
  const dueAt = localDate(2027, 0, 4).getTime();
  const projected = projectTaskToTimeline(task('all-day', { dueAt }), range(localDate(2027, 0, 4), localDate(2027, 0, 5)));
  assert.equal(projected.kind, 'all-day');
  assert.equal(projected.startDate, '2027-01-04');
  assert.equal(projected.endDateExclusive, '2027-01-05');
});

test('multi-day all-day tasks keep one identity and expose continuation flags', () => {
  const dueAt = localDate(2027, 0, 2).getTime();
  const value = task('conference', { dueAt, allDayEndDateExclusive: '2027-01-07' });
  const projected = projectTaskToTimeline(value, range(localDate(2027, 0, 4, 9), localDate(2027, 0, 5, 9)));
  assert.equal(projected.sourceTaskId, 'conference');
  assert.equal(projected.startDate, '2027-01-02');
  assert.equal(projected.endDateExclusive, '2027-01-07');
  assert.equal(projected.visibleStartDate, '2027-01-04');
  assert.equal(projected.visibleEndDateExclusive, '2027-01-06');
  assert.equal(projected.visibleStartAt, localDate(2027, 0, 4, 9).getTime());
  assert.equal(projected.visibleEndAt, localDate(2027, 0, 5, 9).getTime());
  assert.equal(projected.continuesBefore, true);
  assert.equal(projected.continuesAfter, true);
});

test('hour-specific due-only tasks are deadline markers, not timed blocks', () => {
  const dueAt = localDate(2027, 0, 4, 16, 30).getTime();
  const projected = projectTaskToTimeline(task('deadline', { dueAt }), range(localDate(2027, 0, 4, 9), localDate(2027, 0, 4, 18)));
  assert.equal(projected.kind, 'deadline');
  assert.equal(projected.startAt, dueAt);
  assert.equal(projected.endAt, dueAt);
  assert.equal(projected.durationSource, 'point');
});

test('unscheduled tasks and items outside the visible range are not projected', () => {
  const visible = range(localDate(2027, 0, 4, 9), localDate(2027, 0, 4, 18));
  assert.equal(projectTaskToTimeline(task('unscheduled'), visible), null);
  assert.equal(projectTaskToTimeline(task('outside', { dueAt: localDate(2027, 0, 5, 9).getTime() }), visible), null);
});

test('collection projections are stable and ordered by kind and local chronology', () => {
  const visible = range(localDate(2027, 0, 4), localDate(2027, 0, 5));
  const result = projectTasksToTimeline([
    task('deadline', { dueAt: localDate(2027, 0, 4, 12).getTime() }),
    task('timed-late', { startAt: localDate(2027, 0, 4, 14).getTime() }),
    task('all-day', { dueAt: localDate(2027, 0, 4).getTime() }),
    task('timed-early', { startAt: localDate(2027, 0, 4, 9).getTime() })
  ], visible);
  assert.deepEqual(result.map(item => item.sourceTaskId), ['all-day', 'timed-early', 'deadline', 'timed-late']);
});

test('local date arithmetic does not assume 24-hour days across spring DST', () => {
  const start = localDate(2027, 2, 14).getTime();
  const next = localDate(2027, 2, 15).getTime();
  assert.equal(addLocalCalendarDays('2027-03-14', 1), '2027-03-15');
  assert.equal(next - start, 23 * 60 * 60 * 1000);
  assert.equal(toLocalDateKey(start), '2027-03-14');
});

test('daily timeline window uses local calendar boundaries and default 22:00–06:00 curtains', () => {
  const window = createDailyTimelineWindow(localDate(2027, 0, 4, 15));
  assert.equal(window.selectedDateKey, '2027-01-04');
  assert.equal(new Date(window.previousNight.startAt).getHours(), 22);
  assert.equal(new Date(window.previousNight.endAt).getHours(), 6);
  assert.equal(new Date(window.day.startAt).getHours(), 6);
  assert.equal(new Date(window.day.endAt).getHours(), 22);
  assert.equal(new Date(window.nextNight.endAt).getHours(), 6);
  assert.equal(window.endAt > window.startAt, true);
});

test('daily timeline window respects DST day lengths rather than forcing 32 elapsed hours', () => {
  const spring = createDailyTimelineWindow(localDate(2027, 2, 14, 12));
  assert.equal(spring.endAt - spring.startAt, 31 * 60 * 60 * 1000);
  const autumn = createDailyTimelineWindow(localDate(2027, 10, 7, 12));
  assert.equal(autumn.endAt - autumn.startAt, 33 * 60 * 60 * 1000);
});

test('night curtain configuration rejects invalid or non-crossing ranges', () => {
  assert.throws(() => createDailyTimelineWindow(localDate(2027, 0, 4), { nightStartMinutes: 360, nightEndMinutes: 1320 }), /cross midnight/);
  assert.throws(() => createDailyTimelineWindow(localDate(2027, 0, 4), { nightStartMinutes: 1440 }), /0 to 1439/);
});

test('invalid date ranges and malformed inputs are rejected', () => {
  assert.throws(() => projectTaskToTimeline(task('x'), { startAt: 2, endAt: 1 }), /positive duration/);
  assert.throws(() => addLocalCalendarDays('2027-02-30', 1), /Invalid local calendar date/);
  assert.throws(() => projectTaskToTimeline(task('bad', { dueAt: Number.NaN }), range(localDate(2027, 0, 4), localDate(2027, 0, 5))), /finite epoch/);
});
