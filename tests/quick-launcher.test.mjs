import test from "node:test";
import assert from "node:assert/strict";
import { extractProjectMention, fuzzyMatchScore, parseQuickLauncherInput } from "../src/domain/launcher/quick-launcher.mjs";

test("quick launcher parses keyboard mode prefixes", () => {
  assert.deepEqual(parseQuickLauncherInput(":open tasks"), { mode: "commands", query: "open tasks", createType: null, hasPrefix: true });
  assert.deepEqual(parseQuickLauncherInput("+task Draft release notes"), { mode: "create", query: "Draft release notes", createType: "task", hasPrefix: true });
  assert.deepEqual(parseQuickLauncherInput(">persistent timer"), { mode: "content", query: "persistent timer", createType: null, hasPrefix: true });
  assert.deepEqual(parseQuickLauncherInput("^Project milestones"), { mode: "headings", query: "Project milestones", createType: null, hasPrefix: true });
  assert.deepEqual(parseQuickLauncherInput("ordinary search"), { mode: "all", query: "ordinary search", createType: null, hasPrefix: false });
});

test("quick launcher fuzzy matching rewards prefixes and contiguous matches", () => {
  assert.ok(fuzzyMatchScore("ach", "Achernus Task Manager") > fuzzyMatchScore("ach", "Workspace Archive"));
  assert.ok(fuzzyMatchScore("tmg", "Task Manager Gantt") > 0);
  assert.equal(fuzzyMatchScore("xyz", "Task Manager"), -1);
  assert.ok(fuzzyMatchScore("cafe", "Café planning") > 0);
});

test("quick launcher resolves exact or unambiguous project mentions", () => {
  const projects = [{ id: "p1", name: "Chamber of Time" }, { id: "p2", name: "Achernus" }];
  assert.deepEqual(extractProjectMention("Polish release notes @Achernus", projects), { title: "Polish release notes", projectId: "p2", projectFound: true });
  assert.deepEqual(extractProjectMention("Polish release notes", projects), { title: "Polish release notes", projectId: null, projectFound: false });
  assert.deepEqual(extractProjectMention("Polish release notes @Unknown", projects), { title: "Polish release notes @Unknown", projectId: null, projectFound: false });
});
