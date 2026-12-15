import test from 'node:test';
import assert from 'node:assert/strict';

// Use a timezone with DST so wall-clock scheduling regressions are reproducible.
process.env.TZ = 'America/New_York';
import {
  getSchedulePatchForDate,
  shiftCalendarCursor,
  taskOccursOnDay,
  taskHourOnDay,
  taskTimestampOnDay,
  shiftTimestampToCalendarDay,
  nextOccurrence,
  isWithinRecurrenceEndDate
} from '../src/domain/tasks/scheduling.mjs';

const localDate = (year, monthIndex, day, hour = 0, minute = 0) =>
  new Date(year, monthIndex, day, hour, minute, 0, 0);
const task = (overrides = {}) => ({ startAt: null, dueAt: null, estimatedMinutes: null, ...overrides });
const sameLocalDateTime = (actual, expected) => {
  const a = new Date(actual);
  const e = new Date(expected);
  assert.deepEqual(
    [a.getFullYear(), a.getMonth(), a.getDate(), a.getHours(), a.getMinutes()],
    [e.getFullYear(), e.getMonth(), e.getDate(), e.getHours(), e.getMinutes()]
  );
};

test('month navigation clamps the 31st to February instead of skipping the month', () => {
  const january31 = localDate(2027, 0, 31);
  const february = shiftCalendarCursor(january31, 'month', 1);
  sameLocalDateTime(february, localDate(2027, 1, 28));
  const march = shiftCalendarCursor(february, 'month', 1);
  sameLocalDateTime(march, localDate(2027, 2, 28));
});

test('week and day navigation move by calendar dates', () => {
  const date = localDate(2027, 2, 13, 12);
  sameLocalDateTime(shiftCalendarCursor(date, 'week', 1), localDate(2027, 2, 20));
  sameLocalDateTime(shiftCalendarCursor(date, 'day', 1), localDate(2027, 2, 14));
});

test('an unscheduled task dropped on a date becomes an all-day due task', () => {
  const day = localDate(2026, 11, 12);
  const patch = getSchedulePatchForDate(task(), day);
  assert.equal(patch.startAt, null);
  sameLocalDateTime(patch.dueAt, day);
});

test('an all-day drop clears an existing time block', () => {
  const taskValue = task({ startAt: localDate(2026, 11, 10, 9, 30).getTime(), dueAt: localDate(2026, 11, 10, 10, 30).getTime() });
  const day = localDate(2026, 11, 12);
  const patch = getSchedulePatchForDate(taskValue, day, { allDay: true });
  assert.equal(patch.startAt, null);
  sameLocalDateTime(patch.dueAt, day);
});

test('dropping into an hourly slot preserves an existing duration', () => {
  const taskValue = task({ startAt: localDate(2026, 11, 10, 9).getTime(), dueAt: localDate(2026, 11, 10, 10, 15).getTime() });
  const patch = getSchedulePatchForDate(taskValue, localDate(2026, 11, 12), { hour: 14 });
  const start = localDate(2026, 11, 12, 14).getTime();
  assert.equal(patch.startAt, start);
  assert.equal(patch.dueAt - patch.startAt, 75 * 60000);
});

test('dropping an estimated task into an hourly slot uses its estimate', () => {
  const patch = getSchedulePatchForDate(task({ estimatedMinutes: 45 }), localDate(2026, 11, 12), { hour: 14 });
  assert.equal(patch.dueAt - patch.startAt, 45 * 60000);
});

test('moving a timed task to another date preserves its local clock time', () => {
  const original = task({ startAt: localDate(2026, 11, 10, 9, 20).getTime(), dueAt: localDate(2026, 11, 10, 10, 5).getTime() });
  const patch = getSchedulePatchForDate(original, localDate(2026, 11, 13));
  sameLocalDateTime(patch.startAt, localDate(2026, 11, 13, 9, 20));
  sameLocalDateTime(patch.dueAt, localDate(2026, 11, 13, 10, 5));
});

test('moving a timed task across a DST boundary preserves wall-clock time', () => {
  const original = task({ startAt: localDate(2027, 2, 13, 9, 30).getTime(), dueAt: localDate(2027, 2, 13, 10, 15).getTime() });
  const patch = getSchedulePatchForDate(original, localDate(2027, 2, 14));
  sameLocalDateTime(patch.startAt, localDate(2027, 2, 14, 9, 30));
  sameLocalDateTime(patch.dueAt, localDate(2027, 2, 14, 10, 15));
});

test('a multi-day task appears on every local day in its inclusive date range', () => {
  const value = task({ startAt: localDate(2026, 11, 10, 9).getTime(), dueAt: localDate(2026, 11, 12, 17).getTime() });
  assert.equal(taskOccursOnDay(value, localDate(2026, 11, 10)), true);
  assert.equal(taskOccursOnDay(value, localDate(2026, 11, 11)), true);
  assert.equal(taskOccursOnDay(value, localDate(2026, 11, 12)), true);
  assert.equal(taskOccursOnDay(value, localDate(2026, 11, 13)), false);
});

test('date-only tasks appear in the all-day row; timed tasks expose their local hour', () => {
  const dateOnly = task({ dueAt: localDate(2026, 11, 12).getTime() });
  const timed = task({ startAt: localDate(2026, 11, 12, 9, 45).getTime() });
  const day = localDate(2026, 11, 12);
  assert.equal(taskHourOnDay(dateOnly, day), null);
  assert.equal(taskHourOnDay(timed, day), 9);
});

test('local-day membership uses 23-hour DST days correctly', () => {
  const start = localDate(2027, 2, 14).getTime();
  const nextDay = localDate(2027, 2, 15).getTime();
  const dayTask = task({ dueAt: start });
  assert.equal(taskOccursOnDay(dayTask, localDate(2027, 2, 14, 23, 30)), true);
  assert.equal(taskOccursOnDay(dayTask, localDate(2027, 2, 15)), false);
  assert.equal(nextDay - start, 23 * 60 * 60 * 1000);
});

test('daily recurrence preserves local clock time', () => {
  const start = localDate(2026, 11, 10, 9, 15).getTime();
  const next = nextOccurrence(start, 'daily', 1);
  sameLocalDateTime(next, localDate(2026, 11, 11, 9, 15));
});

test('weekly recurrence preserves weekday and clock time', () => {
  const start = localDate(2026, 11, 10, 8, 45).getTime();
  const next = nextOccurrence(start, 'weekly', 2);
  sameLocalDateTime(next, localDate(2026, 11, 24, 8, 45));
});

test('daily recurrence preserves local clock time across the spring DST transition', () => {
  const start = localDate(2027, 2, 13, 9, 30).getTime();
  const next = nextOccurrence(start, 'daily', 1);
  sameLocalDateTime(next, localDate(2027, 2, 14, 9, 30));
});

test('monthly recurrence retains the original day after February clamping', () => {
  const jan31 = localDate(2027, 0, 31, 10, 0).getTime();
  const feb28 = nextOccurrence(jan31, 'monthly', 1, 31);
  sameLocalDateTime(feb28, localDate(2027, 1, 28, 10, 0));
  const mar31 = nextOccurrence(feb28, 'monthly', 1, 31);
  sameLocalDateTime(mar31, localDate(2027, 2, 31, 10, 0));
});

test('yearly recurrence returns to February 29 in leap years', () => {
  const feb29 = localDate(2024, 1, 29, 7, 30).getTime();
  const feb28NonLeap = nextOccurrence(feb29, 'yearly', 1, 29, 1);
  sameLocalDateTime(feb28NonLeap, localDate(2025, 1, 28, 7, 30));
  const feb28Next = nextOccurrence(feb28NonLeap, 'yearly', 1, 29, 1);
  sameLocalDateTime(feb28Next, localDate(2026, 1, 28, 7, 30));
  const feb29Leap = nextOccurrence(feb28Next, 'yearly', 2, 29, 1);
  sameLocalDateTime(feb29Leap, localDate(2028, 1, 29, 7, 30));
});

test('recurrence end date includes the exact boundary and rejects the next millisecond', () => {
  const end = localDate(2026, 11, 31, 23, 59).getTime();
  assert.equal(isWithinRecurrenceEndDate(end, end), true);
  assert.equal(isWithinRecurrenceEndDate(end + 1, end), false);
  assert.equal(isWithinRecurrenceEndDate(end + 1, null), true);
});

test('invalid recurrence intervals and hours are rejected', () => {
  assert.throws(() => nextOccurrence(Date.now(), 'daily', 0), /positive integer/);
  assert.throws(() => getSchedulePatchForDate(task(), localDate(2026, 11, 12), { hour: 24 }), /between 0 and 23/);
});


test('a timed task beginning at midnight is scheduled in hour zero', () => {
  const startAt = localDate(2026, 11, 12, 0, 0).getTime();
  const dueAt = localDate(2026, 11, 12, 1, 0).getTime();
  const value = task({ startAt, dueAt });
  const day = localDate(2026, 11, 12);
  assert.equal(taskHourOnDay(value, day), 0);
  assert.equal(taskTimestampOnDay(value, day), startAt);
});

test('an all-day task at midnight is not mistaken for a timed midnight task', () => {
  const dueAt = localDate(2026, 11, 12, 0, 0).getTime();
  const value = task({ startAt: null, dueAt });
  const day = localDate(2026, 11, 12);
  assert.equal(taskHourOnDay(value, day), null);
  assert.equal(taskTimestampOnDay(value, day), null);
});

test('multi-day timed tasks appear in the day timeline on every covered day', () => {
  const value = task({ startAt: localDate(2027, 2, 13, 9, 0).getTime(), dueAt: localDate(2027, 2, 15, 17, 0).getTime() });
  const firstDay = localDate(2027, 2, 13);
  const middleDay = localDate(2027, 2, 14);
  const lastDay = localDate(2027, 2, 15);
  assert.equal(taskOccursOnDay(value, firstDay), true);
  assert.equal(taskOccursOnDay(value, middleDay), true);
  assert.equal(taskOccursOnDay(value, lastDay), true);
  assert.equal(taskHourOnDay(value, firstDay), 9);
  assert.equal(taskHourOnDay(value, middleDay), 0);
  assert.equal(taskTimestampOnDay(value, middleDay), null);
  assert.equal(taskHourOnDay(value, lastDay), 17);
  assert.equal(taskTimestampOnDay(value, lastDay), value.dueAt);
});

test('moving a multi-day task across DST preserves both wall-clock boundaries and day span', () => {
  const value = task({ startAt: localDate(2027, 2, 13, 9, 0).getTime(), dueAt: localDate(2027, 2, 14, 10, 0).getTime() });
  const patch = getSchedulePatchForDate(value, localDate(2027, 2, 14));
  sameLocalDateTime(patch.startAt, localDate(2027, 2, 14, 9, 0));
  sameLocalDateTime(patch.dueAt, localDate(2027, 2, 15, 10, 0));
});

test('recurring multi-day timed tasks preserve each boundary across DST', () => {
  const originalStart = localDate(2027, 2, 13, 9, 0).getTime();
  const originalDue = localDate(2027, 2, 14, 10, 0).getTime();
  const nextDue = nextOccurrence(originalDue, 'daily', 1);
  const nextStart = shiftTimestampToCalendarDay(originalStart, new Date(originalDue), new Date(nextDue));
  sameLocalDateTime(nextStart, localDate(2027, 2, 14, 9, 0));
  sameLocalDateTime(nextDue, localDate(2027, 2, 15, 10, 0));
});

test('moving a timed task preserves wall-clock times across the autumn DST transition', () => {
  const original = task({ startAt: localDate(2027, 10, 6, 9, 15).getTime(), dueAt: localDate(2027, 10, 6, 10, 0).getTime() });
  const patch = getSchedulePatchForDate(original, localDate(2027, 10, 8));
  sameLocalDateTime(patch.startAt, localDate(2027, 10, 8, 9, 15));
  sameLocalDateTime(patch.dueAt, localDate(2027, 10, 8, 10, 0));
});
