import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewStatistics } from "../src/domain/review/review-statistics.mjs";
import { createFsrsState } from "../src/domain/review/spaced-repetition.mjs";

const DAY = 86_400_000;
const now = new Date(2027, 0, 1, 12).getTime();
let id = 0;

function card(state = "review", opts = {}) {
  const createdAt = now - 40 * DAY;
  return {
    id: "card-" + (++id), title: "Card " + id, prompt: "Question", answer: "Answer",
    sourcePath: opts.sourcePath ?? null, projectId: opts.projectId ?? null, sourceDeckId: opts.deckId ?? null,
    skillArea: opts.skillArea ?? "Systems", tags: [], fsrs: { ...createFsrsState(createdAt), scheduledDays: opts.intervalDays ?? 2, stability: opts.stability ?? 3 },
    state, dueAt: now, intervalDays: opts.intervalDays ?? 2, easeFactor: 2.5, repetitions: 3, lapses: opts.lapses ?? 0,
    lastReviewedAt: now - DAY, createdAt, updatedAt: now
  };
}

function log(cardRecord, timestamp, rating = "good", phase = "review", extra = {}) {
  return {
    id: "log-" + cardRecord.id + "-" + timestamp, cardId: cardRecord.id, rating,
    selectedRating: extra.selectedRating ?? rating, confidence: extra.confidence ?? "sure",
    reviewedAt: timestamp, previousState: phase, nextState: "review", previousDueAt: timestamp,
    nextDueAt: timestamp + DAY, intervalDays: 1, timeSpentMs: extra.timeSpentMs
  };
}

test("statistics builds local-day series, stacked phases, and tracked study time", () => {
  const one = card("review");
  const two = card("learning");
  const logs = [
    log(one, now - DAY, "again", "review", { timeSpentMs: 12_000 }),
    log(two, now - DAY, "good", "learning", { timeSpentMs: 8_000 }),
    log(one, now, "easy", "review", { timeSpentMs: 20_000 })
  ];
  const stats = buildReviewStatistics([one, two], logs, now, 7);
  assert.equal(stats.totals.reviews, 3);
  assert.equal(stats.totals.review, 2);
  assert.equal(stats.totals.learning, 1);
  assert.equal(stats.trackedTimeMs, 40_000);
  assert.equal(stats.trackedTimeCount, 3);
  assert.equal(stats.series.length, 7);
  assert.equal(stats.series.at(-1).total, 1);
});

test("retention excludes new and learning cards; answer buttons use the user's selected grade", () => {
  const c = card();
  const logs = [
    log(c, now, "again", "review", { selectedRating: "easy", confidence: "guess" }),
    log(c, now - DAY, "again", "learning", { selectedRating: "good", confidence: "unsure" })
  ];
  const stats = buildReviewStatistics([c], logs, now, 30);
  assert.equal(stats.retentionPercent, 0);
  assert.equal(stats.learningSuccessPercent, 0);
  assert.equal(stats.ratingDistribution.review.easy, 1);
  assert.equal(stats.ratingDistribution.learning.good, 1);
  assert.equal(stats.confidenceDistribution.guess, 1);
  assert.equal(stats.confidenceDistribution.unsure, 1);
});

test("streak counts consecutive local calendar days and remembers the best run", () => {
  const c = card();
  const logs = [
    log(c, now - 3 * DAY),
    log(c, now - 2 * DAY),
    log(c, now - DAY),
    log(c, now)
  ];
  const stats = buildReviewStatistics([c], logs, now, 7);
  assert.equal(stats.streak.current, 4);
  assert.equal(stats.streak.best, 4);
});

test("maturity uses FSRS scheduled interval and keeps suspended cards distinct", () => {
  const cards = [
    card("new"), card("learning"), card("review", { intervalDays: 7 }),
    card("review", { intervalDays: 30 }), card("suspended")
  ];
  cards[4].state = "suspended";
  const stats = buildReviewStatistics(cards, [], now, 30);
  assert.deepEqual(stats.maturity, { new: 1, learning: 1, young: 1, mature: 1, suspended: 1 });
});

test("hardest cards rank by lapse count and provide source-note context", () => {
  const cards = [
    card("review", { lapses: 2, sourcePath: "Math/Algebra.md" }),
    card("review", { lapses: 5, sourcePath: "Math/Geometry.md" }),
    card("review", { lapses: 1 })
  ];
  const stats = buildReviewStatistics(cards, [], now, 30);
  assert.equal(stats.hardestCards[0].lapses, 5);
  assert.equal(stats.hardestCards[0].sourcePath, "Math/Geometry.md");
});

test("scopes filter cards and history by project or Anki deck", () => {
  const a = card("review", { projectId: "project-a" });
  const b = card("review", { deckId: "deck-b" });
  const c = card("review");
  const logs = [log(a, now), log(b, now), log(c, now)];
  assert.equal(buildReviewStatistics([a, b, c], logs, now, 7, "project:project-a").totals.reviews, 1);
  assert.equal(buildReviewStatistics([a, b, c], logs, now, 7, "deck:deck-b").totals.reviews, 1);
  assert.equal(buildReviewStatistics([a, b, c], logs, now, 7, "all").totals.reviews, 3);
});

test("weekly aggregation is used for yearly view and forecast counts due cards", () => {
  const c = card("review");
  const future = { ...card("learning"), dueAt: now + 3 * DAY };
  const stats = buildReviewStatistics([c, future], [log(c, now)], now, 365);
  assert.ok(stats.series.length <= 53);
  assert.equal(stats.forecast.reduce((sum, day) => sum + day.total, 0), 2);
});

test("missing duration history is not fabricated", () => {
  const c = card();
  const stats = buildReviewStatistics([c], [log(c, now)], now, 7);
  assert.equal(stats.trackedTimeMs, 0);
  assert.equal(stats.averageTimeMs, null);
  assert.equal(stats.trackedHistoryAvailable, false);
});
