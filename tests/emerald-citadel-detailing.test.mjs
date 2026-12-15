import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../src/styles/skins/emerald-citadel-detailing.css", import.meta.url), "utf8");
const build = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");
const pillar = await readFile(new URL("../assets/skins/emerald-citadel/sidebar-pilaster.svg", import.meta.url), "utf8");
const crm = await readFile(new URL("../src/app/CrmView.tsx", import.meta.url), "utf8");
const gantt = await readFile(new URL("../src/app/GanttView.tsx", import.meta.url), "utf8");
const time = await readFile(new URL("../src/app/TimeManagementView.tsx", import.meta.url), "utf8");

test("Stage 6 detailing is loaded after the full workspace module skin", () => {
  const modules = build.indexOf("src/styles/skins/emerald-citadel-modules.css");
  const detailing = build.indexOf("src/styles/skins/emerald-citadel-detailing.css");
  assert.ok(modules >= 0 && detailing > modules);
});

test("the side pilasters are wider, brighter, and preserve safe gutters for controls", () => {
  assert.match(css, /\.tw-sidebar::before,[\s\S]*?width: 27px/);
  assert.match(css, /\.tw-nav-scroll \{[\s\S]*?padding-left: 28px;[\s\S]*?padding-right: 28px/);
  assert.match(css, /\.tw-sidebar\.is-compact::before,[\s\S]*?width: 12px/);
  assert.match(pillar, /viewBox="0 0 72 1200"/);
  assert.match(pillar, /Upper capital/);
  assert.match(pillar, /Lower capital/);
  assert.match(pillar, /fill="url\(#gem\)"/);
});

test("CRM receives bespoke ledger bays, stage medallions, and deal-card crests", () => {
  for (const selector of [".tw-crm-kpi::before", ".tw-crm-stage-column::before", ".tw-crm-stage-column::after", ".tw-crm-deal-card::before", ".tw-crm-company-mark"]) {
    assert.ok(css.includes(selector), `missing ${selector}`);
  }
  for (const className of ["tw-crm-stage-column", "tw-crm-deal-card", "tw-crm-company-mark", "tw-crm-kpi"]) {
    assert.ok(crm.includes(className), `CRM view lacks ${className}`);
  }
});

test("Gantt receives a chronicle ruler, engraved today marker, and forged task bars", () => {
  for (const selector of [".tw-gantt-header-label::before", ".tw-gantt-day-row > div.is-today::after", ".tw-gantt-bar::before", ".tw-gantt-unscheduled-task"]) {
    assert.ok(css.includes(selector), `missing ${selector}`);
  }
  for (const className of ["tw-gantt-header-label", "tw-gantt-day-row", "tw-gantt-bar", "tw-gantt-unscheduled-task"]) {
    assert.ok(gantt.includes(className), `Gantt view lacks ${className}`);
  }
});

test("Time Tracking receives a chronometer face and a crafted Pomodoro forest", () => {
  for (const selector of [".tw-time-live-clock", ".tw-time-dashboard-stat::after", ".tw-pomodoro-ring::before", ".tw-pomodoro-tree-grid", ".tw-pomodoro-fullscreen-focus"]) {
    assert.ok(css.includes(selector), `missing ${selector}`);
  }
  for (const className of ["tw-time-live-clock", "tw-pomodoro-ring", "tw-pomodoro-tree-grid", "tw-pomodoro-fullscreen-focus"]) {
    assert.ok(time.includes(className), `Time Management view lacks ${className}`);
  }
});

test("all Stage 6 root selectors remain isolated to Emerald Citadel", () => {
  const selectors = css.split("\n").map((line) => line.trim()).filter((line) => line.startsWith(".tw-root"));
  assert.ok(selectors.length > 35);
  assert.ok(selectors.every((line) => line.startsWith('.tw-root[data-skin="emerald-citadel"]')));
});

test("ornamental layers remain non-interactive and respect reduced motion", () => {
  assert.match(css, /pointer-events: none/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(max-width: 760px\)/);
});
