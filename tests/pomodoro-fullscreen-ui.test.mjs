import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const view = await readFile(new URL("../src/app/TimeManagementView.tsx", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles/time-management.css", import.meta.url), "utf8");

test("Pomodoro can be started directly into the immersive fullscreen focus display", () => {
  assert.match(view, /startPomodoro\(true\)/);
  assert.match(view, /Start in fullscreen/);
  assert.match(view, /setPomodoroFullscreen\(true\)/);
});

test("an already-running Pomodoro can open fullscreen without stopping the timer", () => {
  assert.match(view, /openActivePomodoroFullscreen/);
  assert.match(view, /Open fullscreen focus/);
  assert.match(view, /Timer continues while this view is open/);
});

test("fullscreen timer exposes all four time units and uses the persisted session end", () => {
  for (const unit of ["days", "hours", "minutes", "seconds"]) assert.ok(view.includes(`["${unit}", fullscreenTimerParts.${unit}]`), `missing ${unit} timer part`);
  assert.match(view, /splitPomodoroCountdown\(fullscreenRemainingSeconds\)/);
  assert.match(view, /fullscreenEntry\.startedAt/);
});

test("fullscreen view shows session progress, task context, daily and weekly focus, and forest metrics", () => {
  for (const label of ["SESSION PROGRESS", "FOCUS TODAY", "FOCUS THIS WEEK", "SESSIONS THIS WEEK", "FOREST SIZE"]) assert.ok(view.includes(label), `missing ${label}`);
  assert.match(view, /fullscreenTask\?\.title/);
  assert.match(view, /fullscreenProgress/);
});

test("fullscreen overlay is viewport-fixed, layered above Obsidian and responsive", () => {
  assert.match(styles, /\.tw-pomodoro-fullscreen\s*\{[^}]*position:\s*fixed/s);
  assert.match(styles, /z-index:\s*1000000/);
  assert.match(styles, /@media \(max-width: 900px\)/);
  assert.match(styles, /@media \(max-width: 600px\)/);
});


test("White AMOLED gives the fullscreen Pomodoro portal a complete light surface and legible contrast", async () => {
  const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
  const whiteSkin = await readFile(new URL("../src/styles/skins/white-amoled.css", import.meta.url), "utf8");
  assert.match(app, /<TimeManagementView[\s\S]*?workspaceSkin=\{workspaceSkin\}/);
  assert.match(view, /className="tw-pomodoro-fullscreen" data-skin=\{workspaceSkin\}/);
  assert.match(styles, /\.tw-pomodoro-fullscreen\[data-skin="white-amoled"\]\s*\{[\s\S]*?background:/);
  assert.match(styles, /\.tw-pomodoro-fullscreen\[data-skin="white-amoled"\] \.tw-pomodoro-fullscreen-time-unit/);
  assert.match(styles, /\.tw-pomodoro-fullscreen\[data-skin="white-amoled"\] \.tw-pomodoro-fullscreen-grove/);
  assert.match(whiteSkin, /\.tw-root\[data-skin="white-amoled"\] \.tw-pomodoro-panel/);
});
