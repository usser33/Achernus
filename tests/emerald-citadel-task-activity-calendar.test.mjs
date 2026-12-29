import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../src/styles/skins/emerald-citadel-modules.css', import.meta.url), 'utf8');
const component = await readFile(new URL('../src/app/TaskActivityHeatmap.tsx', import.meta.url), 'utf8');
const taskManager = await readFile(new URL('../src/app/TaskManagerView.tsx', import.meta.url), 'utf8');
const build = await readFile(new URL('../scripts/build-css.mjs', import.meta.url), 'utf8');

test('Task Manager embedded Calendar & Scheduler heatmap has a dedicated Emerald Citadel skin', () => {
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-task-activity-card\s*\{/);
  assert.match(css, /--tw-heatmap-empty:\s*#10190f/);
  assert.match(css, /--tw-heatmap-level-4:\s*#b4e47b/);
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-task-activity-period button\.is-active/);
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-task-activity-spectrum\s*\{/);
});

test('Task Manager header and embedded calendar share one ornate command-center frame', () => {
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-task-command-center\s*\{[^}]*border-image-source:\s*var\(--ec-frame-image, none\)/s);
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-task-header-card\s*\{[^}]*border-image:\s*none/s);
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-task-activity-card\s*\{[^}]*border-top:/s);
});

test('heatmap component remains data-driven and its calendar controls keep their existing contracts', () => {
  assert.match(taskManager, /<TaskActivityHeatmap tasks=\{filtered\}\/?>/);
  assert.match(component, /Last 12 Months/);
  assert.match(component, /Last 6 Months/);
  assert.match(component, /Last 3 Months/);
  assert.match(component, /Custom/);
  assert.match(component, /tw-task-activity-cell level-\$\{cell\.level\}/);
  assert.match(component, /tw-task-activity-total/);
});

test('all heatmap overrides are scoped to Emerald Citadel and responsive frame sizing is retained', () => {
  const selectorLines = css.split('\n').map((line) => line.trim()).filter((line) => line.includes('tw-task-activity') && line.startsWith('.tw-root'));
  assert.ok(selectorLines.length >= 20);
  assert.ok(selectorLines.every((line) => line.startsWith('.tw-root[data-skin="emerald-citadel"]')));
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-task-command-center \{ border-width: 8px; border-image-width: 8px; \}/);
  assert.match(build, /src\/styles\/skins\/emerald-citadel-modules\.css/);
});
