import test from 'node:test';
import assert from 'node:assert/strict';
import {
  differenceInCalendarDays,
  getGanttBarBounds,
  getGanttWindow,
  getTaskGanttRange,
  placeUnscheduledTask,
  resizeGanttTask,
  shiftGanttCursor,
  shiftGanttTask
} from '../src/domain/tasks/gantt.mjs';

const localDate = (year, month, day, hour = 0) => new Date(year, month, day, hour, 0, 0, 0).getTime();

test('Gantt derives an inclusive range from start and due dates', () => {
  const task = { startAt: localDate(2026, 11, 10, 9), dueAt: localDate(2026, 11, 12, 17) };
  const range = getTaskGanttRange(task);
  assert.equal(range.durationDays, 3);
  assert.equal(new Date(range.startAt).getDate(), 10);
  assert.equal(new Date(range.endAt).getDate(), 12);
});

test('Gantt supports tasks with only a start date or only a due date', () => {
  const startOnly = getTaskGanttRange({ startAt: localDate(2026, 11, 10), dueAt: null });
  const dueOnly = getTaskGanttRange({ startAt: null, dueAt: localDate(2026, 11, 12) });
  assert.equal(startOnly.durationDays, 1);
  assert.equal(dueOnly.durationDays, 1);
  assert.equal(getTaskGanttRange({ startAt: null, dueAt: null }), null);
});

test('Gantt clips task bars to the visible timeline without losing their actual schedule', () => {
  const windowStart = localDate(2026, 11, 10);
  const task = { startAt: localDate(2026, 11, 8), dueAt: localDate(2026, 11, 13) };
  assert.deepEqual(getGanttBarBounds(task, windowStart, 10), { left: 0, span: 4, clippedStart: true, clippedEnd: false });
  assert.equal(getGanttBarBounds({ startAt: localDate(2026, 10, 1), dueAt: localDate(2026, 10, 2) }, windowStart, 10), null);
});

test('Gantt creates day, week and month windows around the selected cursor', () => {
  const cursor = localDate(2026, 11, 12);
  const day = getGanttWindow(cursor, 'day');
  const week = getGanttWindow(cursor, 'week');
  const month = getGanttWindow(cursor, 'month');
  assert.equal(day.dayCount, 35);
  assert.equal(week.dayCount, 84);
  assert.ok(month.dayCount >= 180 && month.dayCount <= 184);
  assert.ok(day.startAt < cursor && day.endAt > cursor);
  assert.ok(week.startAt < cursor && week.endAt > cursor);
  assert.ok(month.startAt < cursor && month.endAt > cursor);
});

test('moving a scheduled task preserves its duration and date precision', () => {
  const task = { startAt: localDate(2026, 2, 7, 9), dueAt: localDate(2026, 2, 9, 17) };
  const patch = shiftGanttTask(task, 4);
  assert.equal(differenceInCalendarDays(patch.startAt, patch.dueAt), 2);
  assert.equal(new Date(patch.startAt).getHours(), 9);
  assert.equal(new Date(patch.dueAt).getHours(), 17);
});


test('Gantt date shifts preserve local clock time across daylight-saving transitions', () => {
  const beforeTransition = localDate(2026, 2, 7, 9);
  const shifted = shiftGanttTask({ startAt: beforeTransition, dueAt: localDate(2026, 2, 9, 17) }, 4);
  assert.equal(new Date(shifted.startAt).getHours(), 9);
  assert.equal(new Date(shifted.dueAt).getHours(), 17);
  assert.equal(differenceInCalendarDays(shifted.startAt, shifted.dueAt), 2);
});

test('moving a due-only task leaves its missing start date unset', () => {
  const patch = shiftGanttTask({ startAt: null, dueAt: localDate(2026, 2, 7) }, 2);
  assert.equal(patch.startAt, null);
  assert.equal(new Date(patch.dueAt).getDate(), 9);
});

test('resizing the start edge never moves it beyond the end edge', () => {
  const task = { startAt: localDate(2026, 2, 7), dueAt: localDate(2026, 2, 9) };
  const patch = resizeGanttTask(task, 'start', 8);
  assert.equal(patch.startAt, patch.dueAt);
});

test('resizing the end edge never moves it before the start edge', () => {
  const task = { startAt: localDate(2026, 2, 7), dueAt: localDate(2026, 2, 9) };
  const patch = resizeGanttTask(task, 'end', -8);
  assert.equal(patch.startAt, patch.dueAt);
});

test('resizing one-sided dates creates the missing boundary without dropping the existing one', () => {
  const startOnly = resizeGanttTask({ startAt: localDate(2026, 2, 7), dueAt: null }, 'end', 3);
  const dueOnly = resizeGanttTask({ startAt: null, dueAt: localDate(2026, 2, 9) }, 'start', -2);
  assert.equal(new Date(startOnly.startAt).getDate(), 7);
  assert.equal(new Date(startOnly.dueAt).getDate(), 10);
  assert.equal(new Date(dueOnly.startAt).getDate(), 7);
  assert.equal(new Date(dueOnly.dueAt).getDate(), 9);
});


test('resizing preserves the local clock time of task boundaries', () => {
  const task = { startAt: localDate(2026, 2, 7, 9), dueAt: localDate(2026, 2, 9, 17) };
  const patch = resizeGanttTask(task, 'start', 1);
  assert.equal(new Date(patch.startAt).getHours(), 9);
  assert.equal(new Date(patch.dueAt).getHours(), 17);
  assert.equal(new Date(patch.startAt).getDate(), 8);
});

test('an unscheduled task can be placed on a local calendar day only once', () => {
  const target = new Date(2026, 2, 15, 15, 30);
  const patch = placeUnscheduledTask({ startAt: null, dueAt: null }, target);
  assert.equal(patch.startAt, null);
  assert.equal(new Date(patch.dueAt).getHours(), 0);
  assert.throws(() => placeUnscheduledTask({ startAt: localDate(2026, 2, 1), dueAt: null }, target), /Only unscheduled/);
});

test('Gantt cursor navigation moves by the selected planning interval', () => {
  const cursor = new Date(2026, 2, 15);
  assert.equal(shiftGanttCursor(cursor, 'day', 1).getDate(), 22);
  assert.equal(shiftGanttCursor(cursor, 'week', 1).getDate(), 12);
  assert.equal(shiftGanttCursor(cursor, 'month', -1).getMonth(), 11);
  const endOfMonth = new Date(2026, 0, 31);
  assert.equal(shiftGanttCursor(endOfMonth, 'month', 1).getDate(), 30);
  assert.equal(shiftGanttCursor(endOfMonth, 'month', 1).getMonth(), 3);
});
