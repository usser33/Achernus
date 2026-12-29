import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nextOccurrence,
  shiftCalendarCursor,
  shiftTimestampToCalendarDay,
  taskOccursOnDay
} from '../src/domain/tasks/scheduling.mjs';

const local = (year, month, day, hour = 9, minute = 45) => new Date(year, month, day, hour, minute, 0, 0);
const sameClock = (actual, expected) => {
  const a = new Date(actual);
  const e = new Date(expected);
  assert.deepEqual(
    [a.getFullYear(), a.getMonth(), a.getDate(), a.getHours(), a.getMinutes()],
    [e.getFullYear(), e.getMonth(), e.getDate(), e.getHours(), e.getMinutes()]
  );
};

test('daily recurrence preserves wall-clock time over a full year of sampled dates', () => {
  for (let day = 0; day < 365; day += 7) {
    const start = local(2026, 0, 1 + day).getTime();
    const expected = new Date(start);
    expected.setDate(expected.getDate() + 1);
    sameClock(nextOccurrence(start, 'daily', 1), expected);
  }
});

test('monthly recurrence preserves anchors 28 through 31 without cumulative drift', () => {
  for (let anchorDay = 28; anchorDay <= 31; anchorDay += 1) {
    let cursor = local(2027, 0, anchorDay).getTime();
    for (let month = 1; month <= 12; month += 1) {
      const next = nextOccurrence(cursor, 'monthly', 1, anchorDay);
      const current = new Date(cursor);
      const targetMonth = new Date(current.getFullYear(), current.getMonth() + 1, 1);
      const expectedDay = Math.min(anchorDay, new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate());
      sameClock(next, local(targetMonth.getFullYear(), targetMonth.getMonth(), expectedDay));
      cursor = next;
    }
  }
});

test('moving multi-day task ranges preserves local time and calendar-day span', () => {
  for (let offset = 0; offset < 350; offset += 11) {
    const originalStart = local(2026, 0, 1 + offset, 8, 20);
    const originalEnd = local(2026, 0, 3 + offset, 17, 5);
    const targetDay = local(2026, 5, 1 + (offset % 25), 0, 0);
    const start = shiftTimestampToCalendarDay(originalStart.getTime(), originalStart, targetDay);
    const end = shiftTimestampToCalendarDay(originalEnd.getTime(), originalStart, targetDay);
    sameClock(start, local(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate(), 8, 20));
    const expectedEnd = new Date(targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate() + 2, 17, 5);
    sameClock(end, expectedEnd);
    assert.equal(taskOccursOnDay({ startAt: start, dueAt: end }, new Date(start)), true);
    const finalDay = new Date(end);
    assert.equal(taskOccursOnDay({ startAt: start, dueAt: end }, finalDay), true);
  }
});

test('month cursor navigation remains within the target month over repeated moves', () => {
  for (let day = 28; day <= 31; day += 1) {
    let cursor = local(2026, 0, day, 0, 0);
    for (let month = 0; month < 24; month += 1) {
      const next = shiftCalendarCursor(cursor, 'month', 1);
      assert.equal(next.getMonth(), (cursor.getMonth() + 1) % 12);
      assert.equal(next.getDate() <= 31, true);
      cursor = next;
    }
  }
});
