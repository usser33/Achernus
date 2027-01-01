import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('project workspace header uses a selector distinct from the Overview project hero', async () => {
  const [dashboard, overview, dashboardCss, overviewCss] = await Promise.all([
    read('../src/app/ProjectDashboard.tsx'),
    read('../src/app/OverviewView.tsx'),
    read('../src/styles/project-dashboard.css'),
    read('../src/styles/overview-tasks.css')
  ]);

  assert.match(dashboard, /className="tw-project-dashboard-hero"/);
  assert.doesNotMatch(dashboard, /className="tw-project-hero"/);
  assert.match(overview, /className=\{`tw-project-hero/);
  assert.match(dashboardCss, /\.tw-project-dashboard-hero\s*\{/);
  assert.doesNotMatch(dashboardCss, /\.tw-project-hero\s*\{/);
  assert.match(overviewCss, /\.tw-project-hero\s*\{/);
});

test('project dashboard hero uses an auto-sized bordered box that respects its side margins', async () => {
  const css = await read('../src/styles/project-dashboard.css');
  const rule = css.match(/\.tw-project-dashboard-hero\s*\{([^}]*)\}/)?.[1] ?? '';

  assert.match(rule, /box-sizing:\s*border-box/);
  assert.match(rule, /width:\s*auto/);
  assert.match(rule, /margin:\s*0\s+18px/);
  assert.match(rule, /border-radius:\s*0\s+0\s+16px\s+16px/);
  assert.match(css, /@media \(max-width: 840px\)/);
  assert.equal((css.match(/\.tw-project-dashboard-hero/g) ?? []).length, 2, 'The dashboard hero selector must also be updated in the responsive rule');
});

test('project list cards explicitly override Obsidian host button sizing and appearance', async () => {
  const css = await read('../src/styles/components.css');
  const rule = css.match(/\.tw-root\s+\.tw-project-grid\s*>\s*button\.tw-project-card\s*\{([^}]*)\}/)?.[1] ?? '';

  assert.ok(rule, 'A high-specificity project card button rule must exist');
  assert.match(rule, /appearance:\s*none/);
  assert.match(rule, /box-sizing:\s*border-box/);
  assert.match(rule, /width:\s*100%/);
  assert.match(rule, /display:\s*flex/);
  assert.match(rule, /flex-direction:\s*column/);
  assert.match(rule, /height:\s*auto/);
  assert.match(rule, /border-radius:\s*11px/);
  assert.match(css, /\.tw-root\s+\.tw-project-grid\s*>\s*button\.tw-project-card:hover/);
});


test('project goal cards render a prominent accessible semicircular progress arc', async () => {
  const [dashboard, css] = await Promise.all([
    read('../src/app/ProjectDashboard.tsx'),
    read('../src/styles/project-dashboard.css')
  ]);

  assert.match(dashboard, /tw-project-record-grid tw-project-goal-grid/);
  assert.match(dashboard, /className="tw-goal-progress-visual" role="progressbar"/);
  assert.match(dashboard, /aria-valuenow=\{progress\}/);
  assert.match(dashboard, /aria-valuetext=\{progress \+ "% — " \+ progressLabel\}/);
  assert.match(dashboard, /d="M 14 78 A 66 66 0 0 1 146 78" pathLength=\{100\}/);
  assert.match(dashboard, /strokeDasharray: progress \+ " 100"/);
  assert.match(dashboard, /className="tw-goal-progress-value"[^>]*>\{progress\}%/);
  assert.doesNotMatch(dashboard, /className="tw-goal-progress-line"/);
  assert.match(css, /\.tw-project-goal-grid \{[^}]*minmax\(280px,1fr\)/);
  assert.match(css, /\.tw-goal-progress-visual \{/);
  assert.match(css, /\.tw-goal-progress-fill \{/);
  assert.match(css, /\.tw-goal-progress-value \{/);
});

test('project Fields, Metrics and Team tabs provide actionable operational dashboards', async () => {
  const [dashboard, css] = await Promise.all([
    read('../src/app/ProjectDashboard.tsx'),
    read('../src/styles/project-dashboard.css')
  ]);

  assert.ok(dashboard.includes('const [fieldSearch, setFieldSearch]'));
  assert.ok(dashboard.includes('const [fieldTypeFilter, setFieldTypeFilter]'));
  assert.ok(dashboard.includes('REQUIRED COVERAGE'));
  assert.ok(dashboard.includes('Search project properties'));
  assert.ok(dashboard.includes('Value saved'));
  assert.ok(dashboard.includes('Create property'));
  assert.ok(dashboard.includes('updateProjectField(field, nextValue)'));

  assert.ok(dashboard.includes('AVERAGE TARGET PROGRESS'));
  assert.ok(dashboard.includes('RECORDED VALUES'));
  assert.ok(dashboard.includes('Search project metrics'));
  assert.ok(dashboard.includes('Target attainment'));
  assert.ok(dashboard.includes('setLoggingMetric(metric)'));
  assert.ok(dashboard.includes('saveMetricHistory'));

  assert.ok(dashboard.includes('ACTIVE ASSIGNMENTS'));
  assert.ok(dashboard.includes('WEEKLY CAPACITY'));
  assert.ok(dashboard.includes('Unassigned work'));
  assert.ok(dashboard.includes('Search team members'));
  assert.ok(dashboard.includes('onSelectTask(task.id)'));
  assert.ok(dashboard.includes('removeTeamMember(member)'));

  for (const selector of ['.tw-project-insight-grid', '.tw-project-field-row', '.tw-project-metric-card', '.tw-team-card-detailed', '.tw-project-unassigned-panel']) {
    assert.ok(css.includes(selector), 'Missing premium project module style: ' + selector);
  }
});


test('project Overview renders the command center with live execution, risk, roadmap and ownership signals', async () => {
  const [dashboard, css] = await Promise.all([
    read('../src/app/ProjectDashboard.tsx'),
    read('../src/styles/project-dashboard.css')
  ]);
  const start = dashboard.indexOf('function ProjectOverviewTab(');
  const end = dashboard.indexOf('\nfunction ', start + 20);
  const overview = dashboard.slice(start, end);

  assert.ok(overview.includes('tw-pd-command-overview'));
  assert.ok(overview.includes('PROJECT INTELLIGENCE'));
  assert.ok(overview.includes('Overall project progress'));
  assert.ok(overview.includes('Delivery pulse'));
  assert.ok(overview.includes('Delivery intelligence'));
  assert.ok(overview.includes('Roadmap & checkpoints'));
  assert.ok(overview.includes('Latest work'));
  assert.ok(overview.includes('Goals & outcomes'));
  assert.ok(overview.includes('Team pulse'));
  assert.ok(overview.includes('CRM follow-ups'));
  assert.ok(overview.includes('Recent notes'));
  assert.ok(overview.includes('onSelectTask(task.id)'));
  assert.ok(overview.includes('onSelectTab(signalDestination(signal.id))'));
  assert.ok(css.includes('.tw-pd-command-hero {'));
  assert.ok(css.includes('.tw-pd-command-grid {'));
  assert.ok(css.includes('.tw-pd-command-ring-fill {'));
  assert.ok(css.includes('@media (max-width:600px)'));
});
