import { spawnSync } from 'node:child_process';
import process from 'node:process';

const timezones = [
  'America/Argentina/Buenos_Aires',
  'America/New_York',
  'Europe/Berlin'
];
let failed = false;
for (const timezone of timezones) {
  console.log(`\n=== Timezone matrix: ${timezone} ===`);
  const result = spawnSync(process.execPath, ['--test', 'tests/timezone-properties.test.mjs', 'tests/time-tracking.test.mjs', 'tests/analytics.test.mjs', 'tests/time-dashboard.test.mjs', 'tests/task-view-config.test.mjs', 'tests/project-fields.test.mjs', 'tests/project-operations.test.mjs', 'tests/project-workspace-validation.test.mjs', 'tests/project-insights.test.mjs', 'tests/milestone-management.test.mjs', 'tests/aura-metrics.test.mjs', 'tests/gantt.test.mjs', 'tests/task-activity-heatmap.test.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, TZ: timezone }
  });
  if (result.status !== 0) failed = true;
}
if (failed) process.exitCode = 1;
