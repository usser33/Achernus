import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
const view = await readFile(new URL("../src/platform/obsidian/TaskWorkspaceView.tsx", import.meta.url), "utf8");

test("Achernus uses the castle icon in the ribbon and workspace view", () => {
  assert.match(main, /addRibbonIcon\("castle",\s*"Open Achernus"/);
  assert.match(view, /getIcon\(\): string\s*\{\s*return "castle";/);
  assert.doesNotMatch(main, /addRibbonIcon\("check-square"/);
  assert.doesNotMatch(view, /return "check-square"/);
});
