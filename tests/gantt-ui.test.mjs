import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('Gantt is exposed as a first-class workspace navigation module', async () => {
  const app = await read('src/app/TaskWorkspaceApp.tsx');
  assert.match(app, /id: "gantt", label: "Gantt"/);
  assert.match(app, /activeModule === "gantt" && <GanttView/);
  assert.match(app, /type ModuleId = "overview" \| "sanctuary" \| "inbox" \| "tasks" \| "gantt"/);
});

test('Gantt includes zoom, grouping, project/status filters and completed toggle', async () => {
  const view = await read('src/app/GanttView.tsx');
  for (const snippet of ['Group by project', 'Group by status', 'All projects', 'All statuses', 'All priorities', 'Show completed', '"day", "week", "month"']) {
    assert.ok(view.includes(snippet), `Missing Gantt control: ${snippet}`);
  }
});

test('Gantt provides draggable task bars, resizable edges and unscheduled placement', async () => {
  const view = await read('src/app/GanttView.tsx');
  assert.match(view, /onPointerDown/);
  assert.match(view, /data-gantt-edge="start"/);
  assert.match(view, /data-gantt-edge="end"/);
  assert.match(view, /Unscheduled tasks/);
  assert.match(view, /todayColumnIndex/);
  assert.match(view, /placeUnscheduledTask/);
});

test('Gantt styling is included in standalone production CSS', async () => {
  const build = await read('scripts/build-css.mjs');
  assert.match(build, /src\/styles\/gantt\.css/);
});
