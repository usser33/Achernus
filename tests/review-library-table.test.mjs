import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewLibraryDeckOptions, projectReviewLibrary } from "../src/domain/review/review-library-table.mjs";

const decks = [
  {
    id: "anki-science",
    name: "Science",
    deckNames: ["Science", "Science::Biology", "Science::Chemistry"],
    noteTypes: [
      { id: "basic", name: "Basic", fields: ["Front", "Back"] },
      { id: "cloze", name: "Cloze", fields: ["Text", "Extra"] }
    ]
  },
  {
    id: "anki-history",
    name: "History",
    deckNames: ["History"],
    noteTypes: [{ id: "basic-history", name: "Basic", fields: ["Question", "Answer", "Source"] }]
  }
];

const cards = [
  {
    id: "card-1", title: "Basic · Forward", sourceDeckId: "anki-science",
    anki: { deckId: "anki-science", sourceDeckName: "Science::Biology", noteTypeId: "basic", fields: { Front: "Cell", Back: "Basic unit" } }
  },
  {
    id: "card-2", title: "Cloze · Cloze", sourceDeckId: "anki-science",
    anki: { deckId: "anki-science", sourceDeckName: "Science::Chemistry", noteTypeId: "cloze", fields: { Text: "Water {{c1::H2O}}", Extra: "Formula" } }
  },
  {
    id: "card-3", title: "History · Forward", sourceDeckId: "anki-history",
    anki: { deckId: "anki-history", sourceDeckName: "History", noteTypeId: "basic-history", fields: { Question: "When?", Answer: "1492", Source: "Archive" } }
  },
  {
    id: "native-1", title: "Native card", prompt: "What is a project?", answer: "A coordinated effort", tags: []
  }
];

test("builds one selectable option per imported Anki deck, including subdecks", () => {
  const options = buildReviewLibraryDeckOptions(decks);
  assert.deepEqual(options.map((option) => option.value), [
    "anki-science::Science",
    "anki-science::Science::Biology",
    "anki-science::Science::Chemistry",
    "anki-history::History"
  ]);
  assert.equal(options[1].label, "Science / Biology");
});

test("shows all cards and derives a union of fields for All decks", () => {
  const result = projectReviewLibrary(cards, decks, "all");
  assert.equal(result.cards.length, 4);
  assert.deepEqual(result.fieldNames, ["Front", "Back", "Text", "Extra", "Question", "Answer", "Source"]);
  assert.equal(result.hasNativeCards, true);
});

test("filters to one subdeck and only exposes its note fields", () => {
  const result = projectReviewLibrary(cards, decks, "anki-science::Science::Biology");
  assert.deepEqual(result.cards.map((card) => card.id), ["card-1"]);
  assert.deepEqual(result.fieldNames, ["Front", "Back"]);
  assert.equal(result.hasNativeCards, false);
  assert.equal(result.selectedDeckName, "Science::Biology");
});

test("supports a native Achernus-only library view", () => {
  const result = projectReviewLibrary(cards, decks, "native");
  assert.deepEqual(result.cards.map((card) => card.id), ["native-1"]);
  assert.deepEqual(result.fieldNames, []);
  assert.equal(result.hasNativeCards, true);
});


const searchCards = [
  { id: "a", title: "Cell membrane", prompt: "What surrounds a cell?", answer: "A membrane", state: "new", dueAt: 1000, createdAt: 100, lastReviewedAt: null, repetitions: 0, lapses: 0, intervalDays: 0, easeFactor: 2.5, tags: ["biology", "cells"], anki: { sourceDeckName: "Science::Biology", fields: { Front: "Cell membrane", Back: "Controls transport" } } },
  { id: "b", title: "Water", prompt: "Chemical formula?", answer: "H2O", state: "review", dueAt: 500, createdAt: -259199000, lastReviewedAt: 800, repetitions: 12, lapses: 2, intervalDays: 30, easeFactor: 2.6, tags: ["chemistry"], anki: { sourceDeckName: "Science::Chemistry", fields: { Front: "Water", Back: "H2O" } } },
  { id: "c", title: "Native note", prompt: "What is a task?", answer: "An action", state: "suspended", dueAt: 900, createdAt: 200, lastReviewedAt: 700, repetitions: 3, lapses: 1, intervalDays: 7, easeFactor: 2.3, tags: ["workspace"] }
];

test("supports True Recall-style state, tag, deck and field search operators", async () => {
  const { filterReviewLibraryCards } = await import("../src/domain/review/review-library-table.mjs");
  assert.deepEqual(filterReviewLibraryCards(searchCards, "is:new tag:biology", 1000).map((card) => card.id), ["a"]);
  assert.deepEqual(filterReviewLibraryCards(searchCards, "deck:chemistry", 1000).map((card) => card.id), ["b"]);
  assert.deepEqual(filterReviewLibraryCards(searchCards, "field:Back=transport", 1000).map((card) => card.id), ["a"]);
  assert.deepEqual(filterReviewLibraryCards(searchCards, "-tag:biology", 1000).map((card) => card.id), ["b", "c"]);
});

test("supports due, age, review history and numeric property filters", async () => {
  const { filterReviewLibraryCards } = await import("../src/domain/review/review-library-table.mjs");
  assert.deepEqual(filterReviewLibraryCards(searchCards, "is:due", 1000).map((card) => card.id), ["b"]);
  assert.deepEqual(filterReviewLibraryCards(searchCards, "added:1d", 1000).map((card) => card.id), ["a", "c"]);
  assert.deepEqual(filterReviewLibraryCards(searchCards, "reviewed:1d prop:reps>10", 1000).map((card) => card.id), ["b"]);
});

test("sorts library cards without mutating the original array", async () => {
  const { sortReviewLibraryCards } = await import("../src/domain/review/review-library-table.mjs");
  const original = [...searchCards];
  const sorted = sortReviewLibraryCards(searchCards, "reps", "desc");
  assert.deepEqual(sorted.map((card) => card.id), ["b", "c", "a"]);
  assert.deepEqual(searchCards, original);
});
