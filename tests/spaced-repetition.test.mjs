import test from "node:test";
import assert from "node:assert/strict";
import {
  buildReviewQueue,
  createFsrsState,
  getMemoryStats,
  getSchedulingPreview,
  migrateLegacyReviewCard,
  resolveConfidenceRating,
  scheduleReview,
  scheduleReviewCard
} from "../src/domain/review/spaced-repetition.mjs";

const DAY = 86_400_000;
const NOW = 1_700_000_000_000;
const base = {
  id: "card-1", title: "Test", prompt: "Question", answer: "Answer",
  sourcePath: null, projectId: null, tags: [], state: "new", dueAt: NOW,
  intervalDays: 0, easeFactor: 2.5, repetitions: 0, lapses: 0,
  lastReviewedAt: null, createdAt: NOW, updatedAt: NOW
};

test("new cards begin with a persisted FSRS-6 memory state", () => {
  const state = createFsrsState(NOW);
  assert.equal(state.model, "FSRS-6");
  assert.equal(state.state, 0);
  assert.equal(state.stability, 0);
  assert.equal(state.lastReviewedAt, null);
});

test("FSRS schedules all four grades and persists DSR memory state", () => {
  const card = { ...base, fsrs: createFsrsState(NOW) };
  const results = ["again", "hard", "good", "easy"].map((rating) => scheduleReview(card, rating, NOW));
  for (const result of results) {
    assert.ok(result.card.fsrs.stability >= 0);
    assert.ok(result.card.fsrs.difficulty >= 0);
    assert.equal(result.card.fsrs.model, "FSRS-6");
    assert.equal(result.card.lastReviewedAt, NOW);
    assert.equal(result.fsrsLog.model, "FSRS-6");
    assert.ok(result.card.dueAt > NOW);
  }
  assert.equal(results[0].card.state, "learning");
  assert.equal(results[1].card.state, "learning");
  assert.equal(results[2].card.state, "learning");
  assert.equal(results[3].card.state, "review");
});

test("memory stability and difficulty evolve after repeated FSRS reviews", () => {
  let card = { ...base, fsrs: createFsrsState(NOW) };
  ["good", "good", "easy"].forEach((rating, index) => {
    card = scheduleReviewCard(card, rating, NOW + index * DAY);
  });
  assert.ok(card.fsrs.stability > 0);
  assert.ok(card.fsrs.difficulty > 0);
  assert.equal(card.repetitions, 3);
  assert.equal(card.state, "review");
});

test("migration replays real rating history while preserving the previous due date", () => {
  const dueAt = NOW + 5 * DAY;
  const legacy = { ...base, state: "review", dueAt, intervalDays: 5, repetitions: 2, lastReviewedAt: NOW };
  const logs = [
    { id: "l2", cardId: legacy.id, rating: "good", reviewedAt: NOW },
    { id: "l1", cardId: legacy.id, rating: "again", reviewedAt: NOW - DAY }
  ];
  const migrated = migrateLegacyReviewCard(legacy, logs);
  assert.equal(migrated.card.fsrs.migration, "replayed");
  assert.equal(migrated.card.dueAt, dueAt);
  assert.equal(migrated.card.state, "review");
  assert.equal(migrated.card.lastReviewedAt, NOW);
  assert.ok(migrated.card.fsrs.stability > 0);
  assert.equal(migrated.card.fsrs.model, "FSRS-6");
});

test("migration estimates DSR for legacy cards whose review logs are unavailable", () => {
  const dueAt = NOW + 12 * DAY;
  const legacy = {
    ...base, state: "review", dueAt, intervalDays: 12,
    easeFactor: 2.8, repetitions: 4, lapses: 1, lastReviewedAt: NOW - 2 * DAY
  };
  const migrated = migrateLegacyReviewCard(legacy, []);
  assert.equal(migrated.card.fsrs.migration, "estimated");
  assert.equal(migrated.card.dueAt, dueAt);
  assert.equal(migrated.card.fsrs.scheduledDays, 12);
  assert.ok(migrated.card.fsrs.stability > 0);
  assert.ok(migrated.card.fsrs.difficulty >= 1 && migrated.card.fsrs.difficulty <= 10);
});

test("scheduling previews are calculated by FSRS and expose four grades", () => {
  const card = { ...base, fsrs: createFsrsState(NOW) };
  const preview = getSchedulingPreview(card, NOW);
  assert.deepEqual(Object.keys(preview), ["again", "hard", "good", "easy"]);
  for (const key of ["again", "hard", "good", "easy"]) assert.ok(preview[key].length > 0);
});

test("retrievability comes from FSRS and remains within probability bounds", () => {
  const card = scheduleReviewCard({ ...base, fsrs: createFsrsState(NOW) }, "good", NOW);
  const stats = getMemoryStats(card, NOW + DAY);
  assert.equal(stats.model, "FSRS-6");
  assert.ok(stats.retrievability >= 0 && stats.retrievability <= 1);
  assert.ok(stats.stability > 0);
});

test("review queue orders due learning, due review, then limited new cards", () => {
  const fresh = { ...base, id: "fresh", createdAt: NOW + 1, fsrs: createFsrsState(NOW) };
  const oldFresh = { ...base, id: "oldFresh", createdAt: NOW, fsrs: createFsrsState(NOW) };
  const learning = scheduleReviewCard({ ...base, fsrs: createFsrsState(NOW) }, "again", NOW);
  const due = { ...scheduleReviewCard({ ...base, fsrs: createFsrsState(NOW) }, "good", NOW), dueAt: NOW - 1 };
  const queue = buildReviewQueue([
    fresh, oldFresh,
    { ...learning, id: "learning", dueAt: NOW - 1 },
    { ...due, id: "due", state: "review" },
    { ...due, id: "future", dueAt: NOW + DAY },
    { ...due, id: "suspended", dueAt: NOW - DAY, state: "suspended" }
  ], NOW, 1);
  assert.deepEqual(queue.map((card) => card.id), ["learning", "due", "oldFresh"]);
});

test("confidence-aware recall maps guesses to Again for every selected grade", () => {
  for (const rating of ["again", "hard", "good", "easy"]) {
    assert.equal(resolveConfidenceRating(rating, "guess"), "again");
  }
});

test("uncertain recall caps Easy at Good but preserves Again, Hard and Good", () => {
  assert.equal(resolveConfidenceRating("easy", "unsure"), "good");
  assert.equal(resolveConfidenceRating("again", "unsure"), "again");
  assert.equal(resolveConfidenceRating("hard", "unsure"), "hard");
  assert.equal(resolveConfidenceRating("good", "unsure"), "good");
});

test("sure recall preserves the selected FSRS grade", () => {
  for (const rating of ["again", "hard", "good", "easy"]) {
    assert.equal(resolveConfidenceRating(rating, "sure"), rating);
  }
});

test("confidence mapping rejects unsupported grades or confidence levels", () => {
  assert.throws(() => resolveConfidenceRating("perfect", "sure"), /Unsupported review rating/);
  assert.throws(() => resolveConfidenceRating("good", "maybe"), /Unsupported review confidence/);
});
