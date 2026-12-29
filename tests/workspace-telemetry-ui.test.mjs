import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFile(path.join(root, file), "utf8");

test("Workspace Telemetry is mounted once beneath all module content in the root layout", async () => {
  const app = await read("src/app/TaskWorkspaceApp.tsx");
  assert.match(app, /<WorkspaceTelemetryBar[\s\S]*activeModule=\{activeModule\}/);
  assert.match(app, /<\/div>\s*<WorkspaceTelemetryBar[\s\S]*<\/main>/);
  assert.match(app, /workspaceName=\{app\.vault\.getName\(\)\}/);
  assert.doesNotMatch(app, /activeModule === "overview" && <WorkspaceTelemetryBar/);
});

test("telemetry receives real task, project, milestone, goal, activity and time records", async () => {
  const app = await read("src/app/TaskWorkspaceApp.tsx");
  assert.match(app, /milestones=\{milestones\}/);
  assert.match(app, /globalGoals=\{globalGoals\}/);
  assert.match(app, /activityRecords=\{activityRecords\}/);
  assert.match(app, /timeEntries=\{timeEntries\}/);
  assert.match(app, /projectWorkspaceService\.listAllMilestones\(\)/);
  assert.match(app, /activityHistoryService\.listTaskStatusChanges\(5000\)/);
  const history = await read("src/domain/activity/ActivityHistoryService.ts");
  const adapter = await read("src/core/storage/DexiePersistenceAdapter.ts");
  assert.match(history, /listTaskStatusChanges/);
  assert.match(adapter, /where\("action"\)\.equals\("task\.status-changed"\)/);
  assert.match(adapter, /rows\.sort\(\(a, b\) => b\.timestamp - a\.timestamp\)/);
});

test("telemetry supports expanded, compact and minimized modes with persistent preferences", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const main = await read("src/main.ts");
  assert.match(component, /settings\.mode === "auto"/);
  assert.match(component, /is-expanded/);
  assert.match(component, /is-compact/);
  assert.match(component, /is-minimized/);
  assert.match(main, /workspaceTelemetrySettings/);
  assert.match(main, /saveWorkspaceTelemetrySettings/);
});

test("expanded telemetry exposes task and project navigation plus milestone deep links", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  assert.match(component, /onNavigate\("tasks"\)/);
  assert.match(component, /onNavigate\("projects"\)/);
  assert.match(component, /onNavigate\("goals"\)/);
  assert.match(component, /onNavigate\("time"\)/);
  assert.match(component, /onSelectProject\(first\.projectId\)/);
});

test("telemetry dock reserves layout space and adapts responsively instead of covering content", async () => {
  const css = await read("src/styles/workspace-telemetry.css");
  const layout = await read("src/styles/layout.css");
  const build = await read("scripts/build-css.mjs");
  assert.match(css, /flex:\s*0 0 auto/);
  assert.match(css, /\.tw-telemetry-dock\.is-expanded/);
  assert.match(css, /\.tw-telemetry-dock\.is-compact/);
  assert.match(css, /\.tw-telemetry-dock\.is-minimized/);
  assert.match(css, /@container tw-telemetry \(max-width: 820px\)/);
  assert.match(layout, /\.tw-content\s*\{[^}]*flex:\s*1/);
  assert.match(build, /src\/styles\/workspace-telemetry\.css/);
});


test("milestone pins align to local weekday indices rather than proportional week-end offsets", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  assert.match(component, /getLocalDateOrdinal\(marker\.date\)\s*-\s*getLocalDateOrdinal\(telemetry\.weekStart\)/);
});

test("task delivery gauge uses the aerospace semicircle treatment and the dock does not clip overlays", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const css = await read("src/styles/workspace-telemetry.css");
  assert.match(component, /M24 80 A64 64 0 0 1 152 80/);
  assert.match(component, /pathLength=\{100\}/);
  assert.match(component, /tw-mission-gauge-needle/);
  assert.match(component, /<MissionGauge value=\{telemetry\.weeklyDelivery\}/);
  assert.match(css, /\.tw-main\s*\{\s*min-height:\s*0;\s*\}/);
  assert.doesNotMatch(css, /\.tw-main\s*\{[^}]*overflow:\s*hidden/);
});


test("the one-second clock tick updates lightweight live fields instead of rebuilding workspace aggregates", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  assert.match(component, /aggregateSnapshotAt = useMemo\(\(\) => Date\.now\(\)/);
  assert.match(component, /runningPomodoroEntries = useMemo\(\(\) => timeEntries\.filter/);
  assert.match(component, /updateWorkspaceTelemetryClock\(telemetrySnapshot, runningPomodoroEntries, now\)/);
  assert.doesNotMatch(component, /buildWorkspaceTelemetry\([\s\S]*?\[tasks,[\s\S]*?now, weekOffset\]/);
});


test("future-week task averages show no value until a day has elapsed", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  assert.match(component, /telemetry\.elapsedDays \? formatAverage\(telemetry\.averageTasksPerDay\) : "—"/);
});

test("the weekly trajectory exposes day inspection and opens selected due tasks", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const app = await read("src/app/TaskWorkspaceApp.tsx");
  assert.match(component, /tw-telemetry-day-hit/);
  assert.match(component, /setSelectedDayDate\(/);
  assert.match(component, /selectedDayTasks\.slice\(0, 4\)/);
  assert.match(component, /onSelectTask\(task\.id\)/);
  assert.match(app, /onSelectTask=\{selectTask\}/);
});

test("historical telemetry can return to the current week and never advances into future weeks", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  assert.match(component, /setWeekOffset\(\(value\) => value - 1\)/);
  assert.match(component, /Math\.min\(0, value \+ 1\)/);
  assert.match(component, /setWeekOffset\(0\)/);
  assert.match(component, /Return to current week/);
  assert.match(component, /HISTORICAL REVIEW/);
});

test("telemetry responds to live Pomodoro, milestone urgency and completed targets", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const css = await read("src/styles/workspace-telemetry.css");
  assert.match(component, /has-running-pomodoro/);
  assert.match(component, /FOCUS LIVE/);
  assert.match(component, /is-week-target-complete/);
  assert.match(component, /is-goal-target-complete/);
  assert.match(component, /is-imminent/);
  assert.match(css, /tw-telemetry-milestone-alert/);
});

test("telemetry adds restrained motion and respects reduced-motion settings without changing marker geometry", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const css = await read("src/styles/workspace-telemetry.css");
  assert.match(component, /tw-telemetry-trajectory-sweep/);
  assert.match(component, /tw-telemetry-milestone-marker/);
  assert.match(css, /tw-telemetry-live-pulse/);
  assert.match(css, /tw-telemetry-trajectory-sweep/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /animation:\s*none\s*!important/);
});

test("telemetry responds to the stable Obsidian pane container without observing its own responsive dock", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const css = await read("src/styles/workspace-telemetry.css");
  assert.match(component, /className="tw-telemetry-stack"/);
  assert.doesNotMatch(component, /ResizeObserver|dockRef|dockWidth|widthClass/);
  assert.match(css, /\.tw-telemetry-stack\s*\{[^}]*container-name:\s*tw-telemetry;[^}]*container-type:\s*inline-size/s);
  assert.match(css, /@container tw-telemetry \(max-width: 1120px\)/);
  assert.match(css, /@container tw-telemetry \(max-width: 820px\)/);
  assert.match(css, /@container tw-telemetry \(max-width: 560px\)/);
  assert.match(css, /@container tw-telemetry \(min-width: 900px\) and \(max-width: 1119px\)/);
  assert.match(css, /@container tw-telemetry \(min-width: 660px\) and \(max-width: 899px\)/);
  assert.match(css, /@container tw-telemetry \(max-width: 659px\)/);
  assert.doesNotMatch(css, /\.tw-telemetry-(?:dock|gauges)\.is-width-(?:small|narrow|medium)/);
});


test("the build-fix type import remains sourced from the telemetry domain contract", async () => {
  const main = await read("src/main.ts");
  assert.match(main, /import \{ normalizeWorkspaceTelemetrySettings \} from "\.\/domain\/overview\/workspace-telemetry-settings\.mjs"/);
  assert.match(main, /import type \{ WorkspaceTelemetrySettings \} from "\.\/domain\/overview\/workspace-telemetry\.mjs"/);
  assert.doesNotMatch(main, /normalizeWorkspaceTelemetrySettings, type WorkspaceTelemetrySettings/);
});


test("mission gauges float as two independent rounded squares with a click-through transparent center", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const css = await read("src/styles/workspace-telemetry.css");
  assert.match(component, /tw-mission-gauge-panel--weekly/);
  assert.match(component, /tw-mission-gauge-panel--milestones/);
  assert.doesNotMatch(component, /tw-mission-gauges-contour|tw-mission-gauges-grid|viewBox="0 0 1000 174"/);
  assert.match(css, /\.tw-mission-gauges \{[^}]*position: absolute;[^}]*bottom: calc\(100% \+ 8px\);[^}]*pointer-events: none/s);
  assert.match(css, /\.tw-mission-gauge-panel \{[^}]*position: absolute;[^}]*border-radius: 20px;[^}]*pointer-events: auto/s);
  assert.match(css, /\.tw-mission-gauge-panel--weekly \{ left: 12px; \}/);
  assert.match(css, /\.tw-mission-gauge-panel--milestones \{ right: 12px; \}/);
  assert.match(css, /background: linear-gradient\(155deg, rgba\(25, 33, 46, \.91\)/);
  assert.match(css, /backdrop-filter: blur\(7px\)/);
  assert.match(css, /width: clamp\(164px, 15\.5vw, 184px\);/);
  assert.match(css, /height: 142px;/);
  assert.match(css, /\.tw-mission-gauge-panel\.is-minimized \{[^}]*height: 38px;/s);
});

test("mission gauge update preserves transparent day hit targets and readable focus strip sizing", async () => {
  const css = await read("src/styles/workspace-telemetry.css");
  assert.match(css, /button\.tw-telemetry-day-hit \{[^}]*background: transparent !important/s);
  assert.match(css, /\.tw-telemetry-dock \.tw-telemetry-focus-strip \{[^}]*height: 25px !important;[^}]*padding: 4px 7px !important/s);
  assert.match(css, /\.tw-telemetry-dock \.tw-telemetry-focus-strip > strong \{ font-size: 9px !important/s);
});
