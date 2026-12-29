import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/app/ProjectDashboard.tsx", import.meta.url), "utf8");
const model = await readFile(new URL("../src/core/models/entities.ts", import.meta.url), "utf8");
const css = await readFile(new URL("../src/styles/project-dashboard.css", import.meta.url), "utf8");

test("milestone model supports lifecycle, priority, schedule and progress source", () => {
  assert.match(model, /ProjectMilestoneStatus = "pending" \| "in-progress" \| "completed" \| "cancelled"/);
  assert.match(model, /startAt\?: number \| null/);
  assert.match(model, /priority\?: ProjectPriority/);
  assert.match(model, /progressMode\?: ProjectMilestoneProgressMode/);
});

test("milestone tab exposes search, status and priority filters", () => {
  assert.match(app, /Search milestones/);
  assert.match(app, /Filter milestones by status/);
  assert.match(app, /Filter milestones by priority/);
  assert.match(app, /value="blocked">Blocked/);
});

test("milestone timeline renders schedule bars and date scale", () => {
  assert.match(app, /tw-milestone-timeline-scale/);
  assert.match(app, /getMilestoneTimelineSegment/);
  assert.match(app, /tw-milestone-timeline-track/);
});

test("milestone card exposes quick lifecycle changes and progress display", () => {
  assert.match(app, /tw-milestone-status-select/);
  assert.match(app, /Linked task completion/);
  assert.match(app, /Manual progress/);
  assert.match(app, /tw-milestone-progress-track/);
});

test("milestone forms expose schedule, priority, progress mode and task/dependency links", () => {
  assert.match(app, /name="startAt" type="date"/);
  assert.match(app, /name="priority"/);
  assert.match(app, /name="progressMode"/);
  assert.match(app, /ProjectTaskLinkPicker tasks=\{projectTasks\} name="linkedTaskIds"/);
  assert.match(app, /ProjectMilestoneDependencyPicker milestones=\{data\.milestones\}/);
});

test("milestone visual styles include responsive summary, priority and health states", () => {
  assert.match(css, /\.tw-milestone-summary-grid/);
  assert.match(css, /\.tw-milestone-priority-dot\.is-critical/);
  assert.match(css, /\.tw-milestone-health\.is-overdue/);
  assert.match(css, /@media \(max-width: 620px\)/);
});
