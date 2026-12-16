import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
const packageJson = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const readme = await readFile(resolve(root, "README.md"), "utf8");

test("public manifest identifies Achernus and its author", () => {
  assert.equal(manifest.name, "Achernus");
  assert.equal(manifest.author, "usser33");
  assert.equal(manifest.id, "task-workspace");
  assert.equal(manifest.version, "1.8.3");
});

test("public manifest contains all required Obsidian plugin fields", () => {
  for (const key of ["id", "name", "version", "minAppVersion", "description", "author", "isDesktopOnly"]) {
    assert.ok(Object.hasOwn(manifest, key), `missing manifest field: ${key}`);
  }
  assert.equal(typeof manifest.isDesktopOnly, "boolean");
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.match(manifest.id, /^[a-z]+(?:-[a-z]+)*$/);
  assert.ok(manifest.description.length <= 250);
  assert.ok(manifest.description.endsWith("."));
  assert.doesNotMatch(manifest.description, /\bobsidian\b/i);
});

test("package metadata matches the Obsidian manifest", () => {
  assert.equal(packageJson.name, manifest.id);
  assert.equal(packageJson.version, manifest.version);
  assert.equal(packageJson.description, manifest.description);
  assert.equal(packageJson.author, manifest.author);
});

test("public README documents the Workspace Lock security boundary", () => {
  assert.match(readme, /Workspace Lock is an interface access gate, not encryption\./);
});

test("public README opens with the Achernus identity and documents the workspace modules", () => {
  // Validate the README elements independently instead of requiring one exact
  // whitespace/line-break layout. This avoids false failures across CRLF/LF,
  // blank-line, and Markdown formatting changes while preserving the content checks.
  const normalizedReadme = readme.replace(/^\uFEFF/, "").trimStart();
  const introduction = normalizedReadme.split(/^##\s+/m, 1)[0];
  assert.match(normalizedReadme, /^# Achernus(?:\r?\n|$)/);

  const coverMatch = introduction.match(/!\[[^\]]*Achernus[^\]]*\]\(docs\/achernus-cover\.jpg\)/);
  const taglineMatch = introduction.match(/\*\*Next-generation\*\*/);
  assert.ok(coverMatch, "README introduction must include docs/achernus-cover.jpg with Achernus alt text");
  assert.ok(taglineMatch, "README introduction must include the **Next-generation** tagline");
  assert.ok(coverMatch.index < taglineMatch.index, "README cover should appear before the tagline");

  for (const feature of [
    "Inbox", "Task Manager", "Projects", "Boards", "Calendar & Scheduler", "Gantt",
    "Global Goals", "CRM", "General Notes", "Notes Dashboard", "Time Tracking",
    "Pomodoro", "Analytics", "Workspace Studio", "Workspace Telemetry", "Mission Gauges",
    "Sanctuary", "Writing Rhythm", "Astronomy Clock", "Entropy Garden", "Emerald Citadel",
    "Activity History", "Data Health", "Workspace Lock", "Quick Launcher"
  ]) {
    assert.ok(readme.includes(feature), `README does not document ${feature}`);
  }
});

test("manifest description begins with the requested tagline", () => {
  assert.match(manifest.description, /^Next-generation:/);
});
