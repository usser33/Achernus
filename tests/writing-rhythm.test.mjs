import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildWritingHeatmap,
  calculateCurrentStreak,
  countMarkdownCharacters,
  countMarkdownWords,
  getDailyWritingTotals,
  getWritingRhythmSummary,
  localDateKey,
  normalizeWritingRhythmData,
  recordWritingDelta,
  renameWritingFile
} from "../src/domain/writing-rhythm/writing-rhythm.mjs";

const day = (date, files) => ({ date, files });
const entry = (path, words, characters = words * 5, lastEditedAt = 1) => ({ path, name: path.split("/").at(-1), words, characters, edits: 1, lastEditedAt });

function makeData(days = [], settings = {}) {
  return normalizeWritingRhythmData({ settings: { dailyGoal: 100, unit: "words", ...settings }, days });
}

test("normalizes writing settings and keeps only valid daily file records", () => {
  const value = normalizeWritingRhythmData({ settings: { dailyGoal: -4, unit: "unknown" }, days: [null, { date: "bad", files: [] }, day("2026-12-12", [entry("Notes/a.md", 5)])] });
  assert.deepEqual(value.settings, { dailyGoal: 1, unit: "words" });
  assert.equal(value.days.length, 1);
  assert.equal(value.days[0].files[0].words, 5);
});

test("counts Unicode words and excludes YAML frontmatter", () => {
  const markdown = "---\ntitle: Hidden metadata\ntags: [one, two]\n---\nHola mundo, café! こんにちは 世界.\nSecond-line's words.";
  assert.equal(countMarkdownWords(markdown), 8);
});

test("character count includes visible Markdown body characters but excludes frontmatter", () => {
  assert.equal(countMarkdownCharacters("---\ntitle: hidden\n---\nHi!\n"), 4);
});

test("local date keys use the local calendar date, not UTC slicing", () => {
  const date = new Date(2026, 11, 12, 23, 59, 0);
  assert.equal(localDateKey(date), "2026-12-12");
});

test("records net writing deltas for a file and aggregates per day", () => {
  let data = makeData();
  data = recordWritingDelta(data, { date: "2026-12-12", timestamp: 100, path: "Notes/a.md", name: "a.md", deltaWords: 12, deltaCharacters: 74 });
  data = recordWritingDelta(data, { date: "2026-12-12", timestamp: 200, path: "Notes/b.md", name: "b.md", deltaWords: 8, deltaCharacters: 51 });
  assert.deepEqual(getDailyWritingTotals(data.days[0]), { words: 20, characters: 125, edits: 2, files: 2 });
});

test("negative deltas reduce only that file's same-day net contribution and never go below zero", () => {
  let data = makeData();
  data = recordWritingDelta(data, { date: "2026-12-12", path: "Notes/a.md", deltaWords: 10, deltaCharacters: 50 });
  data = recordWritingDelta(data, { date: "2026-12-12", path: "Notes/b.md", deltaWords: 7, deltaCharacters: 30 });
  data = recordWritingDelta(data, { date: "2026-12-12", path: "Notes/a.md", deltaWords: -15, deltaCharacters: -60 });
  assert.deepEqual(getDailyWritingTotals(data.days[0]), { words: 7, characters: 30, edits: 3, files: 2 });
});

test("retains at most 400 local days of writing history", () => {
  let data = makeData();
  const start = new Date(2025, 0, 1);
  for (let i = 0; i < 410; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    data = recordWritingDelta(data, { date: localDateKey(date), path: "Notes/a.md", deltaWords: 1, deltaCharacters: 1, timestamp: date.getTime() });
  }
  assert.equal(data.days.length, 400);
});

test("renaming a Markdown file preserves its historical writing entries", () => {
  const data = recordWritingDelta(makeData(), { date: "2026-12-12", path: "Old/a.md", name: "a.md", deltaWords: 15, deltaCharacters: 90 });
  const renamed = renameWritingFile(data, "Old/a.md", "New/renamed.md", "renamed.md");
  assert.equal(renamed.days[0].files[0].path, "New/renamed.md");
  assert.equal(renamed.days[0].files[0].name, "renamed.md");
  assert.equal(getDailyWritingTotals(renamed.days[0]).words, 15);
});

test("daily summary calculates goal progress, week words, and files edited", () => {
  const data = makeData([
    day("2026-12-11", [entry("Notes/yesterday.md", 50, 200)]),
    day("2026-12-12", [entry("Notes/today.md", 75, 300), { ...entry("Notes/second.md", 25, 100, 2), edits: 2 }])
  ]);
  const summary = getWritingRhythmSummary(data, new Date(2026, 11, 12, 12));
  assert.equal(summary.todayWords, 100);
  assert.equal(summary.todayValue, 100);
  assert.equal(summary.percent, 100);
  assert.equal(summary.todayFiles.length, 2);
  assert.equal(summary.weekWords, 150);
});

test("current streak remains alive during today until the daily goal is reached or the day ends", () => {
  const days = [
    day("2026-12-09", [entry("a.md", 110)]),
    day("2026-12-10", [entry("a.md", 120)]),
    day("2026-12-11", [entry("a.md", 105)])
  ];
  assert.equal(calculateCurrentStreak(days, 100, "words", new Date(2026, 11, 12, 11)), 3);
  const completedToday = [...days, day("2026-12-12", [entry("a.md", 100)])];
  assert.equal(calculateCurrentStreak(completedToday, 100, "words", new Date(2026, 11, 12, 11)), 4);
});

test("heatmap returns a Monday-aligned 12-week grid with empty days uncolored", () => {
  const data = makeData([day("2026-12-12", [entry("a.md", 100)])]);
  const heatmap = buildWritingHeatmap(data, new Date(2026, 11, 12), 12);
  assert.equal(heatmap.cells.length, 84);
  assert.equal(heatmap.cells[0].weekday, 0);
  assert.equal(heatmap.cells.at(-1).weekday, 6);
  const today = heatmap.cells.find((cell) => cell.date === "2026-12-12");
  assert.equal(today.level, 4);
  assert.equal(heatmap.cells.filter((cell) => cell.value === 0).every((cell) => cell.level === 0), true);
  assert.ok(heatmap.monthLabels.length <= 12);
  assert.ok(heatmap.monthLabels.length >= 2);
  assert.equal(new Set(heatmap.monthLabels.map((item) => item.week)).size, heatmap.monthLabels.length);
});

test("heatmap uses the selected character unit when configured", () => {
  const data = makeData([day("2026-12-12", [entry("a.md", 1, 120)])], { dailyGoal: 100, unit: "characters" });
  const cell = buildWritingHeatmap(data, new Date(2026, 11, 12), 4).cells.find((item) => item.date === "2026-12-12");
  assert.equal(cell.value, 120);
  assert.equal(cell.level, 4);
});

test("overview Today Tasks widget appears before Writing Rhythm and opens real note files", async () => {
  const overview = await readFile(new URL("../src/app/OverviewView.tsx", import.meta.url), "utf8");
  assert.match(overview, /<WritingRhythmWidget/);
  assert.ok(overview.indexOf("<section className=\"tw-aura-today-tasks\"") < overview.indexOf("<WritingRhythmWidget"));
  assert.match(overview, /TODAY TASKS/);
  assert.match(overview, /completed \? "▰" : "▱"/);
  assert.match(overview, /onSelectTask\(task\.id\)/);
  assert.doesNotMatch(overview, /metrics\.overdueCount|visibleOverdueTasks/);
  const widget = await readFile(new URL("../src/app/WritingRhythmWidget.tsx", import.meta.url), "utf8");
  assert.match(widget, /buildWritingHeatmap/);
  assert.match(widget, /onOpenFile\(file\.path\)/);
});

test("tracker listens to editor changes, baselines existing content, and persists local data", async () => {
  const service = await readFile(new URL("../src/domain/writing-rhythm/WritingRhythmService.ts", import.meta.url), "utf8");
  assert.match(service, /editor-change/);
  assert.match(service, /First observation is the baseline/);
  assert.match(service, /cachedRead/);
  assert.match(service, /getLeavesOfType\("markdown"\)/);
  const main = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.match(main, /writingRhythm/);
  assert.match(main, /savePluginDataPatch\(\{ writingRhythm \}\)/);
  assert.match(main, /pluginDataSaveQueue/);
  assert.match(main, /\.\.\.\(latest \?\? \{\}\), databaseNamespaceId: mobileNamespace, \.\.\.patch/);
});
