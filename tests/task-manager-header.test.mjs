import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const component = await readFile(new URL('../src/app/TaskManagerView.tsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/styles/overview-tasks.css', import.meta.url), 'utf8');

test('task header includes functional view controls and a New Task action', () => {
  assert.match(component, /className="tw-task-header-card"/);
  assert.match(component, /className="tw-task-manager-heading"/);
  assert.match(component, /aria-label="Task view"/);
  assert.match(component, /className="tw-task-new-button" onClick=\{onCreate\} aria-label="Create new task"/);
  assert.match(component, /onClick=\{onCreate\}>＋ Create task/);
});

test('Task Manager header and scheduler are connected inside one command-center frame', () => {
  assert.ok(component.includes("tw-task-command-center"));
  const start = component.indexOf('tw-task-command-center');
  const end = component.indexOf('tw-bulk-toolbar', start);
  const frame = component.slice(start, end);
  assert.ok(frame.indexOf('tw-task-header-card') < frame.indexOf('<TaskActivityHeatmap'));
  assert.match(frame, /<TaskActivityHeatmap tasks=\{filtered\}\/>/);
});

test('PrimeTask-inspired toolbar controls remain functional inside the header card', () => {
  assert.match(component, /className="tw-task-header-toolbar"/);
  assert.match(component, /aria-expanded=\{showFilters\}/);
  assert.match(component, /value=\{`\$\{config\.sortBy\}:\$\{config\.sortDirection\}`\}/);
  assert.match(component, /value=\{config\.groupBy\}/);
  assert.match(component, /value=\{config\.quickFilter\}/);
});

test('saved views, column controls and page size are retained in the top card', () => {
  assert.match(component, /aria-label="Saved views"/);
  assert.match(component, /aria-label="Save current view"/);
  assert.match(component, /aria-label="Configure columns"/);
  assert.match(component, /aria-label="Rows per page"/);
  assert.match(component, /className="tw-task-result-count">\{filtered\.length\} tasks/);
});

test('advanced filter panel and saved view editing remain inside the card', () => {
  const cardStart = component.indexOf('<section className="tw-task-header-card"');
  const cardEnd = component.indexOf('</section>', cardStart);
  assert.ok(cardStart >= 0 && cardEnd > cardStart);
  const card = component.slice(cardStart, cardEnd);
  assert.match(card, /className="tw-task-filter-panel"/);
  assert.match(card, /className="tw-save-view-inline"/);
  assert.match(card, /className="tw-column-picker"/);
});

test('unified header uses metallic angular styling and stays responsive', () => {
  assert.match(styles, /\.tw-task-command-center\s*\{/);
  assert.match(styles, /\.tw-task-header-card\s*\{/);
  assert.match(component, /className="tw-task-header-rail"/);
  assert.match(component, /className="tw-task-header-content"/);
  assert.match(styles, /radial-gradient\(ellipse at 54% 4%/);
  assert.match(styles, /background: rgba\(13,17,28,.76\)/);
  assert.match(styles, /\.tw-task-header-toolbar\s*\{/);
  assert.match(styles, /@media \(max-width: 1180px\)/);
  assert.match(styles, /@media \(max-width: 560px\)/);
  assert.match(styles, /clip-path: polygon/);
  assert.match(styles, /repeating-linear-gradient\(135deg/);
});
