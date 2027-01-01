import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewMemoryMap, findReviewLeeches } from "../src/domain/review/review-mastery-insights.mjs";
import { createFsrsState, scheduleReview } from "../src/domain/review/spaced-repetition.mjs";

const DAY = 86_400_000;
const now = Date.UTC(2027, 0, 1, 12);
let id = 0;

function card(sourcePath, lapses = 0) {
  const createdAt = now - 30 * DAY;
  return {
    id: "card-" + (++id), title: "Card", prompt: "Question", answer: "Answer",
    sourcePath, projectId: null, skillArea: "Systems", tags: [],
    fsrs: createFsrsState(createdAt), state: "new", dueAt: createdAt,
    intervalDays: 0, easeFactor: 2.5, repetitions: 0, lapses,
    lastReviewedAt: null, createdAt, updatedAt: createdAt
  };
}

function addReview(current, rating, reviewedAt) {
  const result = scheduleReview(current, rating, reviewedAt);
  return {
    card: result.card,
    log: {
      id: "log-" + current.id + "-" + reviewedAt, cardId: current.id, rating, reviewedAt,
      previousState: current.state, nextState: result.card.state, previousDueAt: current.dueAt,
      nextDueAt: result.card.dueAt, intervalDays: result.card.intervalDays, fsrs: result.fsrsLog
    }
  };
}

test("memory map groups cards by source note and counts unreviewed cards as zero", () => {
  let first = card("Biology/Cell.md");
  const reviewed = addReview(first, "good", now - DAY);
  first = reviewed.card;
  const second = card("Biology/Cell.md");
  const third = card(null);
  const map = buildReviewMemoryMap([first, second, third], [reviewed.log], now);
  assert.equal(map.notes.length, 1);
  assert.equal(map.notes[0].path, "Biology/Cell.md");
  assert.equal(map.notes[0].totalCards, 2);
  assert.equal(map.notes[0].reviewedCards, 1);
  assert.equal(map.unlinkedCards, 1);
  assert.ok(map.notes[0].score > 0);
});

test("memory map prioritizes notes with due cards, then weaker memory", () => {
  let due = card("Due.md");
  const failed = addReview(due, "again", now - 2 * DAY);
  due = { ...failed.card, state: "review", dueAt: now - DAY };
  let strong = card("Strong.md");
  const easy = addReview(strong, "easy", now - DAY);
  strong = easy.card;
  const map = buildReviewMemoryMap([strong, due], [failed.log, easy.log], now);
  assert.equal(map.notes[0].path, "Due.md");
  assert.equal(map.notes[0].dueCards, 1);
});

test("leech clinic flags repeated lapses until two consecutive non-Again ratings", () => {
  let difficult = card("Systems/Memory.md", 4);
  const miss = addReview(difficult, "again", now - 4 * DAY);
  difficult = miss.card;
  const leeches = findReviewLeeches([{ ...difficult, lapses: 4 }], [miss.log]);
  assert.equal(leeches.length, 1);
  const success1 = addReview(difficult, "good", now - 2 * DAY);
  const success2 = addReview(success1.card, "easy", now - DAY);
  assert.equal(findReviewLeeches([{ ...success2.card, lapses: 4 }], [miss.log, success1.log, success2.log]).length, 0);
});

test("cards below the lapse threshold are not leeches", () => {
  const ordinary = card("Systems/Cache.md", 3);
  assert.equal(findReviewLeeches([ordinary], [], 4).length, 0);
});
