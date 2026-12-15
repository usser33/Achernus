import test from "node:test";
import assert from "node:assert/strict";
import { filterGeneralNotes, getGeneralNotesStats } from "../src/domain/notes/general-notes.mjs";

const notes = [
  { id: "1", projectId: "p1", projectName: "Website", title: "Research plan", content: "SEO and launch", category: "Research", pinned: true, tags: ["launch"], createdAt: 100, updatedAt: 500 },
  { id: "2", projectId: "p2", projectName: "Mobile", title: "Meeting", content: "Discuss onboarding", category: "Meeting", pinned: false, tags: ["team"], createdAt: 200, updatedAt: 300 },
  { id: "3", projectId: null, projectName: "General", title: "Personal ideas", content: "A note about research", category: "General", pinned: true, tags: ["ideas"], createdAt: 300, updatedAt: 400 }
];

test("General Notes searches title, body, tags, category and project name", () => {
  assert.deepEqual(filterGeneralNotes(notes, { query: "seo" }).map((note) => note.id), ["1"]);
  assert.deepEqual(filterGeneralNotes(notes, { query: "mobile" }).map((note) => note.id), ["2"]);
  assert.deepEqual(filterGeneralNotes(notes, { query: "ideas" }).map((note) => note.id), ["3"]);
});

test("General Notes filters favorites, project and unassigned notes", () => {
  assert.deepEqual(filterGeneralNotes(notes, { scope: "favorites" }).map((note) => note.id), ["1", "3"]);
  assert.deepEqual(filterGeneralNotes(notes, { projectFilter: "p2" }).map((note) => note.id), ["2"]);
  assert.deepEqual(filterGeneralNotes(notes, { projectFilter: "unassigned" }).map((note) => note.id), ["3"]);
  assert.deepEqual(filterGeneralNotes(notes, { categoryFilter: "Meeting" }).map((note) => note.id), ["2"]);
});

test("General Notes sorting is stable by selected field and does not mutate input", () => {
  const original = notes.map((note) => note.id);
  assert.deepEqual(filterGeneralNotes(notes, { sort: "title-asc" }).map((note) => note.title), ["Meeting", "Personal ideas", "Research plan"]);
  assert.deepEqual(filterGeneralNotes(notes, { sort: "updated-asc" }).map((note) => note.id), ["2", "3", "1"]);
  assert.deepEqual(notes.map((note) => note.id), original);
});

test("General Notes metrics count all records, favorites, projects and recent updates", () => {
  assert.deepEqual(getGeneralNotesStats(notes, 600), { total: 3, favorites: 2, projects: 2, recentlyUpdated: 3 });
});
