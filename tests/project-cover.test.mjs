import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeProjectCoverOpacity, normalizeProjectCoverScale, normalizeProjectCoverHeight } from "../src/domain/projects/project-cover.mjs";

test("cover opacity defaults to fully visible and clamps to 0–100", () => {
  assert.equal(normalizeProjectCoverOpacity(undefined), 100);
  assert.equal(normalizeProjectCoverOpacity(null), 100);
  assert.equal(normalizeProjectCoverOpacity(0), 0);
  assert.equal(normalizeProjectCoverOpacity(45.6), 46);
  assert.equal(normalizeProjectCoverOpacity(-15), 0);
  assert.equal(normalizeProjectCoverOpacity(150), 100);
  assert.equal(normalizeProjectCoverOpacity("invalid"), 100);
});

test("cover scale defaults to natural fit and clamps to 100–200", () => {
  assert.equal(normalizeProjectCoverScale(undefined), 100);
  assert.equal(normalizeProjectCoverScale(null), 100);
  assert.equal(normalizeProjectCoverScale(100), 100);
  assert.equal(normalizeProjectCoverScale(137.4), 137);
  assert.equal(normalizeProjectCoverScale(50), 100);
  assert.equal(normalizeProjectCoverScale(250), 200);
  assert.equal(normalizeProjectCoverScale("invalid"), 100);
});

test("project editor exposes persisted opacity and zoom controls", async () => {
  const [dashboard, service] = await Promise.all([
    readFile(new URL("../src/app/ProjectDashboard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/domain/projects/ProjectService.ts", import.meta.url), "utf8")
  ]);
  assert.match(dashboard, /name="coverOpacity" type="range" min="0" max="100"/);
  assert.match(dashboard, /name="coverScale" type="range" min="100" max="200"/);
  assert.match(dashboard, /coverOpacity: Number\(form\.get\("coverOpacity"\)/);
  assert.match(dashboard, /coverScale: Number\(form\.get\("coverScale"\)/);
  assert.match(service, /"coverOpacity" \| "coverScale"/);
  assert.match(service, /"coverOpacity", "coverScale"/);
});

test("cover opacity and zoom affect only the background image layer", async () => {
  const css = await readFile(new URL("../src/styles/project-dashboard.css", import.meta.url), "utf8");
  assert.match(css, /\.tw-project-cover::before[^{]*\{[^}]*opacity:\s*var\(--tw-project-cover-opacity/);
  assert.match(css, /transform:\s*scale\(var\(--tw-project-cover-scale/);
  assert.match(css, /\.tw-project-cover::after[^{]*\{[^}]*background:/);
});


test("cover height defaults to the existing banner height and clamps to 100–360 px", () => {
  assert.equal(normalizeProjectCoverHeight(undefined), 142);
  assert.equal(normalizeProjectCoverHeight(null), 142);
  assert.equal(normalizeProjectCoverHeight(142), 142);
  assert.equal(normalizeProjectCoverHeight(215.7), 216);
  assert.equal(normalizeProjectCoverHeight(40), 100);
  assert.equal(normalizeProjectCoverHeight(500), 360);
  assert.equal(normalizeProjectCoverHeight("invalid"), 142);
});

test("project editor exposes a persisted independent cover height control", async () => {
  const [dashboard, service, css] = await Promise.all([
    readFile(new URL("../src/app/ProjectDashboard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/domain/projects/ProjectService.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/styles/project-dashboard.css", import.meta.url), "utf8")
  ]);
  assert.match(dashboard, /name="coverHeight" type="range" min="100" max="360"/);
  assert.match(dashboard, /coverHeight: Number\(form\.get\("coverHeight"\)/);
  assert.match(dashboard, /"--tw-project-cover-height": `\$\{project\.coverHeight \?\? 142\}px`/);
  assert.match(service, /"coverImage" \| "coverOpacity" \| "coverScale" \| "coverHeight"/);
  assert.match(service, /"coverImage", "coverOpacity", "coverScale", "coverHeight"/);
  assert.match(css, /height:\s*clamp\(100px, var\(--tw-project-cover-height, 142px\), 360px\)/);
});
