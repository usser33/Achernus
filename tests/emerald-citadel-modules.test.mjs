import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../src/styles/skins/emerald-citadel-modules.css", import.meta.url), "utf8");
const build = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");
const components = Object.fromEntries(await Promise.all([
  "TaskManagerView", "GanttView", "CrmView", "CalendarView", "GeneralNotesView", "NotesDashboardView", "AnalyticsView", "TimeManagementView", "ProjectDashboard"
].map(async (name) => [name, await readFile(new URL(`../src/app/${name}.tsx`, import.meta.url), "utf8")])));

test("Stage 5 module skin is loaded after the Dashboard and architecture layers", () => {
  const dashboard = build.indexOf("src/styles/skins/emerald-citadel-dashboard.css");
  const architecture = build.indexOf("src/styles/skins/emerald-citadel-architecture.css");
  const modules = build.indexOf("src/styles/skins/emerald-citadel-modules.css");
  assert.ok(dashboard >= 0 && architecture > dashboard && modules > architecture);
});

test("Stage 5 stylesheet scopes module-specific selectors to Emerald Citadel", () => {
  const selectorLines = css.split("\n").map((line) => line.trim()).filter((line) => line.startsWith(".tw-root"));
  assert.ok(selectorLines.length > 100);
  assert.ok(selectorLines.every((line) => line.startsWith('.tw-root[data-skin="emerald-citadel"]')));
});

test("Emerald Citadel includes the full set of workspace module surfaces", () => {
  const expected = [
    ".tw-task-manager-page", ".tw-task-data-table", ".tw-gantt-page", ".tw-gantt-canvas", ".tw-crm-page", ".tw-crm-stage-column",
    ".tw-calendar-page", ".tw-calendar-month", ".tw-general-notes-page", ".tw-general-note-card", ".tw-notes-dashboard-page",
    ".tw-notes-dashboard-hero", ".tw-analytics-page", ".tw-analytics-stat", ".tw-time-dashboard", ".tw-pomodoro-console", ".tw-project-space", ".tw-project-tabs"
  ];
  for (const selector of expected) assert.ok(css.includes(selector), `missing ${selector}`);
});

test("module styling hooks refer to real class contracts in the React views", () => {
  const checks = [
    ["TaskManagerView", "tw-task-manager-page"], ["TaskManagerView", "tw-task-data-table"],
    ["GanttView", "tw-gantt-page"], ["GanttView", "tw-gantt-canvas"],
    ["CrmView", "tw-crm-page"], ["CrmView", "tw-crm-stage-column"],
    ["CalendarView", "tw-calendar-page"], ["CalendarView", "tw-calendar-month"],
    ["GeneralNotesView", "tw-general-notes-page"], ["GeneralNotesView", "tw-general-note-card"],
    ["NotesDashboardView", "tw-notes-dashboard-page"], ["NotesDashboardView", "tw-notes-dashboard-hero"],
    ["AnalyticsView", "tw-analytics-page"], ["AnalyticsView", "tw-analytics-stat"],
    ["TimeManagementView", "tw-time-dashboard"], ["TimeManagementView", "tw-pomodoro-console"],
    ["ProjectDashboard", "tw-project-space"], ["ProjectDashboard", "tw-project-tabs"]
  ];
  for (const [component, className] of checks) assert.ok(components[component].includes(className), `${component} lacks ${className}`);
});

test("module layer preserves reduced-motion support, responsive frame scaling and semantic danger cues", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(css, /\.tw-danger-button/);
  assert.match(css, /\.tw-time-stop/);
});
