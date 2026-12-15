import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Workspace Lock wraps Achernus in a lock boundary and exposes a security settings view", async () => {
  const [view, app] = await Promise.all([
    read("../src/platform/obsidian/TaskWorkspaceView.tsx"),
    read("../src/app/TaskWorkspaceApp.tsx")
  ]);
  assert.match(view, /WorkspaceLockBoundary/);
  assert.match(app, /Security & Access/);
  assert.match(app, /WorkspaceSecurityView/);
  assert.match(app, /Lock Achernus/);
});

test("Workspace Lock clearly explains it is an access barrier, not encryption", async () => {
  const component = await read("../src/app/WorkspaceLock.tsx");
  assert.match(component, /does not encrypt your vault files or local database/i);
  assert.match(component, /Lock on startup/i);
  assert.match(component, /Auto-lock after inactivity/i);
});

test("Locked workspace blocks backup and quick launcher commands while Obsidian remains open", async () => {
  const main = await read("../src/main.ts");
  assert.match(main, /Unlock Achernus before exporting a workspace backup/);
  assert.match(main, /Unlock Achernus before restoring a workspace backup/);
  assert.match(main, /Unlock Achernus before opening Quick Launcher/);
  assert.match(main, /lock-achernus-workspace/);
});

test("Background Pomodoro completion continues when Workspace Lock unmounts the interface", async () => {
  const main = await read("../src/main.ts");
  assert.match(main, /workspaceLockService\.isLocked\(\)/);
  assert.match(main, /completePomodoroTimer\(entry\.id\)/);
});
