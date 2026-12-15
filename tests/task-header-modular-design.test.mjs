import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const component = await readFile(new URL('../src/app/TaskManagerView.tsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/styles/overview-tasks.css', import.meta.url), 'utf8');

test('integrated task command center keeps the emblem rail and the connected heatmap', () => {
  assert.match(component, /className="tw-task-header-rail"/);
  assert.match(component, /className="tw-task-header-content"/);
  assert.match(component, /tw-task-command-center/);
  assert.match(component, /className="tw-task-new-button" onClick=\{onCreate\} aria-label="Create new task"/);
  assert.match(component, /aria-label="Saved views"/);
});

test('angular panel uses layered geometry, diagonal linework and dark metallic surface tones', () => {
  assert.match(styles, /grid-template-columns: clamp\(58px, 5\.45vw, 112px\) minmax\(0, 1fr\)/);
  assert.match(styles, /\.tw-task-command-center::before/);
  assert.match(styles, /clip-path: polygon/);
  assert.match(styles, /repeating-linear-gradient\(135deg/);
  assert.match(styles, /--tw-task-panel-bg: #0c1019/);
  assert.match(styles, /--tw-task-panel-text: #edf0f7/);
});

test('task header remains responsive at tablet and mobile widths', () => {
  assert.match(styles, /@media \(max-width: 840px\)/);
  assert.match(styles, /@media \(max-width: 560px\)/);
  assert.match(styles, /grid-template-columns: 36px minmax\(0,1fr\)/);
});

test('filter, sort, grouping, quick filters, saved views and column controls remain in the header', () => {
  const start = component.indexOf('<section className="tw-task-header-card"');
  const end = component.indexOf('</section>', start);
  const panel = component.slice(start, end);
  for (const marker of ['Filter', 'Sort', 'Group', 'Quick Filters', 'Saved views', 'Configure columns', 'Rows per page']) assert.ok(panel.includes(marker), `missing ${marker}`);
  assert.match(panel, /className="tw-task-filter-panel"/);
  assert.match(panel, /className="tw-save-view-inline"/);
  assert.match(panel, /className="tw-column-picker"/);
});
