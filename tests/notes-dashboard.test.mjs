import test from "node:test";
import assert from "node:assert/strict";
import {
  buildActivityDays,
  buildGrowthMonths,
  buildProjectNotesDashboard,
  formatNotesBytes,
  layoutNotesTreemap,
  selectProjectNotes
} from "../src/domain/notes/notes-dashboard.mjs";

const now = new Date(2026, 11, 11, 12).getTime();
const projects = [
  { id: "p1", name: "Website", color: "#827aff", archivedAt: null },
  { id: "p2", name: "Mobile", color: "#55b99a", archivedAt: null },
  { id: "p3", name: "Archived", color: "#d49b55", archivedAt: now - 5000 }
];
const notes = [
  { id: "n1", projectId: "p1", title: "Research", category: "Research", pinned: true, sizeBytes: 4096, createdAt: new Date(2026, 10, 1, 12).getTime(), updatedAt: new Date(2026, 11, 10, 12).getTime() },
  { id: "n2", projectId: "p1", title: "Plan", category: "Planning", pinned: false, sizeBytes: 2048, createdAt: new Date(2026, 11, 1, 12).getTime(), updatedAt: new Date(2026, 11, 11, 10).getTime() },
  { id: "n3", projectId: "p2", title: "Meeting", category: "Meeting", pinned: true, sizeBytes: 1024, createdAt: new Date(2026, 10, 15, 12).getTime(), updatedAt: new Date(2026, 11, 2, 12).getTime() },
  { id: "n4", projectId: "p-gone", title: "Old project doc", category: "Reference", pinned: false, sizeBytes: 512, createdAt: now - 40 * 86400000, updatedAt: now - 3 * 86400000 },
  { id: "n-general", projectId: null, title: "Personal", category: "General", pinned: true, sizeBytes: 9000, createdAt: now, updatedAt: now }
];

test("Notes Dashboard includes only files linked to an Achernus project ID", () => {
  assert.deepEqual(selectProjectNotes(notes).map((note) => note.id), ["n1", "n2", "n3", "n4"]);
});

test("storage totals include project-linked Markdown files but exclude general notes", () => {
  const result = buildProjectNotesDashboard(notes, projects, now);
  assert.equal(result.stats.totalNotes, 4);
  assert.equal(result.stats.totalSizeBytes, 7680);
  assert.equal(result.stats.favorites, 2);
  assert.equal(result.stats.projectCount, 2);
  assert.equal(result.stats.representedProjectCount, 3);
});

test("project and category breakdowns aggregate note counts and actual file bytes", () => {
  const result = buildProjectNotesDashboard(notes, projects, now);
  assert.deepEqual(result.projectBreakdown.map((group) => [group.id, group.noteCount, group.sizeBytes]), [
    ["p1", 2, 6144], ["p2", 1, 1024], ["p-gone", 1, 512]
  ]);
  assert.equal(result.categoryBreakdown.find((item) => item.name === "Research").sizeBytes, 4096);
});

test("notes linked to unavailable projects remain in totals and are reported", () => {
  const result = buildProjectNotesDashboard(notes, projects, now);
  assert.equal(result.stats.unresolvedProjectNotes, 1);
  assert.equal(result.projectBreakdown.find((item) => item.id === "p-gone").unresolved, true);
});

test("duplicate stable note IDs are detected without discarding either file", () => {
  const duplicate = [...notes, { ...notes[0], filePath: "elsewhere/duplicate.md" }];
  const result = buildProjectNotesDashboard(duplicate, projects, now);
  assert.equal(result.stats.duplicateNoteIds, 1);
  assert.equal(result.stats.totalNotes, 5);
});

test("activity heatmap has complete seven-day columns and counts last-modified files", () => {
  const days = buildActivityDays(notes, now, 91);
  assert.equal(days.length % 7, 0);
  assert.ok(days.length >= 91);
  const recentKeys = new Set(days.filter((day) => day.count > 0).map((day) => day.date));
  assert.ok(recentKeys.has(new Date(notes[0].updatedAt).getFullYear() + "-" + String(new Date(notes[0].updatedAt).getMonth() + 1).padStart(2, "0") + "-" + String(new Date(notes[0].updatedAt).getDate()).padStart(2, "0")));
  assert.equal(days.reduce((sum, day) => sum + day.count, 0), 4);
});

test("growth trend returns twelve months and labels current surviving file sizes by creation month", () => {
  const months = buildGrowthMonths(notes, now, 12);
  assert.equal(months.length, 12);
  assert.equal(months[months.length - 1].cumulativeBytes, 7680);
  assert.equal(months[months.length - 1].cumulativeNotes, 4);
  assert.ok(months.every((month, index) => index === 0 || month.cumulativeBytes >= months[index - 1].cumulativeBytes));
});

test("treemap preserves proportional total area and gives every document a tile", () => {
  const tiles = layoutNotesTreemap([
    { id: "large", sizeBytes: 700 },
    { id: "medium", sizeBytes: 200 },
    { id: "small", sizeBytes: 100 }
  ], 100, 100);
  assert.equal(tiles.length, 3);
  const area = tiles.reduce((sum, tile) => sum + tile.width * tile.height, 0);
  assert.ok(Math.abs(area - 10000) < 0.01);
  assert.equal(tiles[0].id, "large");
});

test("zero-byte documents still receive visible, non-zero treemap areas", () => {
  const tiles = layoutNotesTreemap([{ id: "a", sizeBytes: 0 }, { id: "b", sizeBytes: 0 }]);
  assert.equal(tiles.length, 2);
  assert.ok(tiles.every((tile) => tile.width > 0 && tile.height > 0));
});

test("byte formatter uses stable human-readable units", () => {
  assert.equal(formatNotesBytes(0), "0 B");
  assert.equal(formatNotesBytes(1024), "1.0 KB");
  assert.equal(formatNotesBytes(1048576), "1.0 MB");
});
