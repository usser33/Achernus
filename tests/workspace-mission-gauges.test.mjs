import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Mission Gauges render as two independent floating panels above every telemetry dock mode", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const css = await read("src/styles/workspace-telemetry.css");
  assert.equal((component.match(/<MissionGauge value=/g) ?? []).length, 2);
  assert.match(component, /tw-mission-gauge-panel--weekly/);
  assert.match(component, /tw-mission-gauge-panel--milestones/);
  assert.match(component, /WEEKLY DELIVERY/);
  assert.match(component, /MILESTONE PROGRESS/);
  assert.equal((component.match(/<div className="tw-telemetry-stack">\{missionGauges\}/g) ?? []).length, 3);
  assert.match(css, /\.tw-mission-gauges \{[^}]*position: absolute;[^}]*pointer-events: none/s);
  assert.match(css, /\.tw-mission-gauge-panel \{[^}]*position: absolute;[^}]*pointer-events: auto/s);
  assert.doesNotMatch(component, /tw-mission-gauges-contour|tw-mission-gauges-grid/);
  assert.doesNotMatch(component, /<TelemetryGauge/);
});

test("Mission Gauges reuse existing weekly delivery and milestone progress values without duplicate lower readouts", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  assert.match(component, /value=\{telemetry\.weeklyDelivery\}/);
  assert.match(component, /value=\{telemetry\.milestoneProgress\}/);
  assert.match(component, /weeklyDeliveryDetail/);
  assert.match(component, /telemetry\.completedScheduledTasks/);
  assert.match(component, /telemetry\.scheduledTasks/);
  assert.match(component, /milestoneProgressDetail/);
  assert.match(component, /telemetry\.completedMilestones/);
  assert.match(component, /telemetry\.totalMilestones/);
  assert.match(component, /MILESTONES THIS WEEK/);
  assert.doesNotMatch(component, /MILESTONES COMPLETE/);
});

test("Mission Gauges can be minimized independently and retain backwards-compatible persisted settings", async () => {
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  const settings = await read("src/domain/overview/workspace-telemetry-settings.mjs");
  const declaration = await read("src/domain/overview/workspace-telemetry.d.mts");
  assert.match(component, /settings\.weeklyGaugeMinimized/);
  assert.match(component, /settings\.milestoneGaugeMinimized/);
  assert.match(component, /toggleMissionGauge = \(gauge: "weekly" \| "milestones"\)/);
  assert.match(component, /weeklyGaugeMinimized, milestoneGaugeMinimized, gaugesMinimized: weeklyGaugeMinimized && milestoneGaugeMinimized/);
  assert.match(component, /aria-expanded=\{!settings\.weeklyGaugeMinimized\}/);
  assert.match(component, /aria-expanded=\{!settings\.milestoneGaugeMinimized\}/);
  assert.match(settings, /legacyMinimized/);
  assert.match(declaration, /weeklyGaugeMinimized: boolean/);
  assert.match(declaration, /milestoneGaugeMinimized: boolean/);
});

test("Mission Gauge floating panels are responsive, keyboard accessible and respect reduced motion", async () => {
  const css = await read("src/styles/workspace-telemetry.css");
  const component = await read("src/app/WorkspaceTelemetryBar.tsx");
  assert.match(css, /@container tw-telemetry \(max-width: 659px\)/);
  assert.match(css, /@container tw-telemetry \(min-width: 660px\) and \(max-width: 899px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(component, /aria-expanded=\{!settings\.weeklyGaugeMinimized\}/);
  assert.match(component, /className=\{`tw-mission-gauge/);
  assert.match(css, /\.tw-mission-gauge-panel-heading > button:hover/);
  assert.match(css, /\.tw-mission-gauge-panel > \.tw-mission-gauge:focus-visible/);
});

test("the previously agreed transparent day hit targets and readable focus strip remain included", async () => {
  const css = await read("src/styles/workspace-telemetry.css");
  assert.match(css, /background: transparent !important;/);
  assert.match(css, /height: 25px !important;/);
  assert.match(css, /min-height: 25px !important;/);
  assert.match(css, /padding: 4px 7px !important;/);
  assert.match(css, /font-size: 7px !important;/);
  assert.match(css, /font-size: 9px !important;/);
});
