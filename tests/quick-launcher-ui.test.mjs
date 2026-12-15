import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Quick Launcher is exposed as a user-configurable command and More-menu action", async () => {
  const main = await read("../src/main.ts");
  const app = await read("../src/app/TaskWorkspaceApp.tsx");
  assert.match(main, /id:\s*"open-quick-launcher"/);
  assert.match(main, /name:\s*"Open Quick Launcher"/);
  assert.doesNotMatch(main, /hotkeys:\s*\[/);
  assert.match(app, /achernus:open-quick-launcher/);
  assert.match(app, /Quick Launcher/);
});

test("launcher offers keyboard-first create, search and navigation modes", async () => {
  const launcher = await read("../src/app/QuickLauncher.tsx");
  assert.match(launcher, /Create task/);
  assert.match(launcher, /Create project/);
  assert.match(launcher, /Quick capture/);
  assert.match(launcher, /mode === "content"/);
  assert.match(launcher, /mode === "headings"/);
  assert.match(launcher, /mode === "tags"/);
  assert.match(launcher, /mode === "folders"/);
  assert.match(launcher, /mode === "editors"/);
  assert.match(launcher, /ArrowDown/);
  assert.match(launcher, /event.key === "Tab"/);
  assert.match(launcher, /event.key === "Escape"/);
});

test("launcher searches local Achernus entities and Markdown files without duplicating Achernus note files", async () => {
  const launcher = await read("../src/app/QuickLauncher.tsx");
  assert.match(launcher, /tasks\.filter/);
  assert.match(launcher, /activeProjects\.map/);
  assert.match(launcher, /notes\.map/);
  assert.match(launcher, /app\.vault\.getMarkdownFiles\(\)/);
  assert.match(launcher, /Achernus\/Notes\//);
  assert.match(launcher, /commandApi\?\.commands/);
  assert.match(launcher, /executeCommandById/);
});
