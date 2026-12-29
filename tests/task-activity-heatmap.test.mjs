import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTaskActivityHeatmap, intensityLevel, localDateKey } from '../src/domain/tasks/task-activity-heatmap.mjs';

const local = (year, month, day) => new Date(year, month - 1, day, 12, 0, 0, 0);
const task = (id, startAt, dueAt, extra = {}) => ({ id, startAt: startAt?.getTime() ?? null, dueAt: dueAt?.getTime() ?? null, archivedAt: null, ...extra });

 test('empty schedules create a zero-count calendar without fabricated activity', () => {
  const model = buildTaskActivityHeatmap([], local(2026, 1, 1), local(2026, 1, 7));
  assert.equal(model.validRange, true);
  assert.equal(model.taskCount, 0);
  assert.equal(model.activeDays, 0);
  assert.equal(model.maxDailyCount, 0);
  assert.ok(model.cells.filter((cell) => cell.inRange).every((cell) => cell.count === 0 && cell.level === 0));
});

test('tasks with a start and due date contribute to every scheduled local day in the range', () => {
  const model = buildTaskActivityHeatmap([
    task('one', local(2026, 1, 2), local(2026, 1, 4)),
  ], local(2026, 1, 1), local(2026, 1, 5));
  const counts = Object.fromEntries(model.cells.filter((cell) => cell.inRange).map((cell) => [cell.dateKey, cell.count]));
  assert.equal(counts['2026-01-01'], 0);
  assert.equal(counts['2026-01-02'], 1);
  assert.equal(counts['2026-01-03'], 1);
  assert.equal(counts['2026-01-04'], 1);
  assert.equal(counts['2026-01-05'], 0);
  assert.equal(model.taskCount, 1);
});

test('single-date tasks contribute on their only scheduled date', () => {
  const model = buildTaskActivityHeatmap([
    task('due-only', null, local(2026, 2, 3)),
    task('start-only', local(2026, 2, 4), null),
  ], local(2026, 2, 1), local(2026, 2, 7));
  const byDate = new Map(model.cells.map((cell) => [cell.dateKey, cell.count]));
  assert.equal(byDate.get('2026-02-03'), 1);
  assert.equal(byDate.get('2026-02-04'), 1);
  assert.equal(model.taskCount, 2);
});

test('undated and archived tasks are excluded', () => {
  const model = buildTaskActivityHeatmap([
    task('undated', null, null),
    task('archived', local(2026, 3, 2), local(2026, 3, 2), { archivedAt: Date.now() }),
  ], local(2026, 3, 1), local(2026, 3, 7));
  assert.equal(model.taskCount, 0);
  assert.equal(model.activeDays, 0);
});

test('the period total counts unique tasks, not the number of occupied day-cells', () => {
  const model = buildTaskActivityHeatmap([
    task('multi-day', local(2026, 4, 1), local(2026, 4, 5)),
    task('same-days', local(2026, 4, 3), local(2026, 4, 3)),
  ], local(2026, 4, 1), local(2026, 4, 7));
  assert.equal(model.taskCount, 2);
  const peak = model.cells.find((cell) => cell.dateKey === '2026-04-03');
  assert.equal(peak.count, 2);
  assert.equal(model.activeDays, 5);
});

test('tasks spanning beyond the selected range are clipped to the visible period', () => {
  const model = buildTaskActivityHeatmap([
    task('long', local(2025, 12, 20), local(2026, 1, 10)),
  ], local(2026, 1, 1), local(2026, 1, 5));
  assert.equal(model.taskCount, 1);
  assert.equal(model.cells.filter((cell) => cell.inRange && cell.count === 1).length, 5);
});

test('invalid date ranges are rejected rather than showing false counts', () => {
  const model = buildTaskActivityHeatmap([], local(2026, 5, 8), local(2026, 5, 1));
  assert.equal(model.validRange, false);
  assert.equal(model.cells.length, 0);
});

test('heatmap intensity uses five real levels and zero remains neutral', () => {
  assert.deepEqual([0, 1, 2, 3, 5].map(intensityLevel), [0, 1, 2, 3, 4]);
});

test('calendar layout is Monday-first and labels months in range', () => {
  const model = buildTaskActivityHeatmap([], local(2026, 1, 1), local(2026, 2, 1));
  assert.equal(model.weeks[0][0].date.getDay(), 1);
  assert.ok(model.months.some((month) => month.label === 'Jan'));
  assert.ok(model.months.some((month) => month.label === 'Feb'));
  assert.equal(model.weekCount, model.weeks.length);
});

test('local date keys use the calendar date rather than UTC conversion', () => {
  assert.equal(localDateKey(local(2026, 12, 12)), '2026-12-12');
});

test('custom ranges beginning mid-month place the first month label inside the visible grid', () => {
  const model = buildTaskActivityHeatmap([], local(2026, 12, 12), local(2027, 2, 4));
  assert.equal(model.months[0].label, 'Dec');
  assert.equal(model.months[0].dayOffset, 5);
  assert.ok(model.months.every((month) => month.dayOffset >= 0));
});

import { readFile } from 'node:fs/promises';
const heatmapComponent = await readFile(new URL('../src/app/TaskActivityHeatmap.tsx', import.meta.url), 'utf8');
const taskManagerComponent = await readFile(new URL('../src/app/TaskManagerView.tsx', import.meta.url), 'utf8');
const heatmapStyles = await readFile(new URL('../src/styles/overview-tasks.css', import.meta.url), 'utf8');

test('heatmap exposes the three rolling periods and a real custom date range', () => {
  assert.match(heatmapComponent, /Last 12 Months/);
  assert.match(heatmapComponent, /Last 6 Months/);
  assert.match(heatmapComponent, /Last 3 Months/);
  assert.match(heatmapComponent, /type="date"/);
  assert.match(heatmapComponent, /setCustomStart/);
  assert.match(heatmapComponent, /setCustomEnd/);
});

test('the task manager supplies its actual filtered task records to the heatmap', () => {
  assert.match(taskManagerComponent, /<TaskActivityHeatmap tasks=\{filtered\}\/>/);
  assert.match(heatmapComponent, /model\?\.taskCount/);
  assert.match(heatmapComponent, /Tasks this period/);
});

test('zero activity uses a dark neutral cell and nonzero activity uses green intensity levels', () => {
  assert.match(heatmapStyles, /--tw-heatmap-empty:\s*#242a37/);
  assert.match(heatmapStyles, /\.tw-task-activity-cell\.level-0[^\{]*\{[^}]*background:\s*var\(--tw-heatmap-empty\)/s);
  assert.match(heatmapStyles, /--tw-heatmap-level-4:\s*#71d8a0/);
  assert.match(heatmapStyles, /\.tw-task-activity-cell\.level-4[^\{]*\{[^}]*background:\s*var\(--tw-heatmap-level-4\)/s);
  assert.match(heatmapStyles, /\.tw-task-activity-spectrum\s*\{/);
  assert.match(heatmapStyles, /@media \(max-width: 680px\)/);
});

test('heatmap aggregates a 10,000-task schedule with interval deltas', () => {
  const tasks = Array.from({ length: 10_000 }, (_, index) => task(`load-${index}`, local(2026, 1, 1), local(2026, 12, 31)));
  const model = buildTaskActivityHeatmap(tasks, local(2026, 1, 1), local(2026, 12, 31));
  assert.equal(model.taskCount, 10_000);
  assert.equal(model.activeDays, 365);
  assert.equal(model.maxDailyCount, 10_000);
});


test('desktop heatmap measures its available panel width and fits all week columns without unused horizontal space', () => {
  assert.match(heatmapComponent, /const scrollRef = useRef<HTMLDivElement>\(null\)/);
  assert.match(heatmapComponent, /new ResizeObserver\(updateWidth\)/);
  assert.match(heatmapComponent, /availableGridWidth - \(weekCount - 1\) \* cellGap/);
  assert.match(heatmapComponent, /ref=\{scrollRef\} className="tw-task-activity-scroll"/);
  assert.match(heatmapStyles, /\.tw-task-activity-content \{[^}]*grid-template-columns: minmax\(0,1fr\) clamp\(170px, 12vw, 245px\)/s);
});
