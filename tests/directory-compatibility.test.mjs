import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
const timeManagement = readFileSync(new URL("../src/app/TimeManagementView.tsx", import.meta.url), "utf8");
const timeManagementCss = readFileSync(new URL("../src/styles/time-management.css", import.meta.url), "utf8");

test("manifest declares the minimum Obsidian version required by Workspace.revealLeaf", () => {
  const [major, minor, patch] = manifest.minAppVersion.split(".").map(Number);
  assert.ok(major > 1 || (major === 1 && (minor > 7 || (minor === 7 && patch >= 2))));
});

test("Pomodoro fullscreen scroll lock uses a CSS class rather than direct style assignment", () => {
  assert.match(timeManagement, /document\.body\.classList\.add\("tw-pomodoro-fullscreen-active"\)/);
  assert.match(timeManagement, /document\.body\.classList\.remove\("tw-pomodoro-fullscreen-active"\)/);
  assert.match(timeManagementCss, /body\.tw-pomodoro-fullscreen-active\s*\{[^}]*overflow:\s*hidden/s);
  assert.doesNotMatch(timeManagement, /document\.body\.style\./);
});
