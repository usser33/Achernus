import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewQueue, formatReviewInterval, scheduleReviewCard } from "../src/domain/review/spaced-repetition.mjs";
import { ReviewService } from "../src/domain/review/ReviewService.ts";

const DAY = 86_400_000;
const base = {
  id: "card-1", title: "Test", prompt: "Question", answer: "Answer",
  sourcePath: null, projectId: null, tags: [], state: "new", dueAt: 1_700_000_000_000,
  intervalDays: 0, easeFactor: 2.5, repetitions: 0, lapses: 0,
  lastReviewedAt: null, createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000
};

test("Again returns a card to learning after a short step", () => {
  const now = 1_700_000_000_000;
  const next = scheduleReviewCard(base, "again", now);
  assert.equal(next.state, "learning");
  assert.equal(next.dueAt, now + 10 * 60_000);
  assert.equal(next.repetitions, 0);
  assert.equal(next.lapses, 1);
});

test("Good graduates a new card to a one-day interval", () => {
  const now = 1_700_000_000_000;
  const next = scheduleReviewCard(base, "good", now);
  assert.equal(next.state, "review");
  assert.equal(next.intervalDays, 1);
  assert.equal(next.dueAt, now + DAY);
  assert.equal(next.repetitions, 1);
});

test("Easy starts with a longer interval and increases ease", () => {
  const next = scheduleReviewCard(base, "easy", 1_700_000_000_000);
  assert.equal(next.intervalDays, 4);
  assert.ok(next.easeFactor > base.easeFactor);
});

test("Hard lowers ease and uses a modest first interval", () => {
  const next = scheduleReviewCard(base, "hard", 1_700_000_000_000);
  assert.equal(next.intervalDays, 1);
  assert.ok(next.easeFactor < base.easeFactor);
});

test("Review queue orders learning, due cards, then limited new cards", () => {
  const now = 1_700_000_000_000;
  const cards = [
    { ...base, id: "new-a", createdAt: 1 },
    { ...base, id: "new-b", createdAt: 2 },
    { ...base, id: "due", state: "review", dueAt: now - 100, createdAt: 3 },
    { ...base, id: "learning", state: "learning", dueAt: now - 200, createdAt: 4 },
    { ...base, id: "future", state: "review", dueAt: now + DAY, createdAt: 5 },
    { ...base, id: "suspended", state: "suspended", dueAt: now - DAY, createdAt: 6 }
  ];
  assert.deepEqual(buildReviewQueue(cards, now, 1).map((card) => card.id), ["learning", "due", "new-a"]);
});

test("formatReviewInterval gives concise time labels", () => {
  assert.equal(formatReviewInterval(0, "learning"), "10 min");
  assert.equal(formatReviewInterval(1, "review"), "1 d");
  assert.equal(formatReviewInterval(60, "review"), "2.0 mo");
});

test("ReviewService creates cards, records grading, and rejects early review", async () => {
  const cards = new Map();
  const logs = [];
  const persistence = {
    listReviewCards: async () => [...cards.values()],
    getReviewCard: async (id) => cards.get(id),
    saveReviewCard: async (card) => { cards.set(card.id, card); },
    recordReview: async (card, log) => { cards.set(card.id, card); logs.push(log); },
    deleteReviewCard: async (id) => { cards.delete(id); },
    listReviewLogs: async () => [...logs],
    getProject: async () => undefined
  };
  const events = { emit() {}, subscribe() { return () => {}; } };
  const service = new ReviewService(persistence, events);
  const card = await service.createCard({ title: "Cell", prompt: "What is a cell?", answer: "The basic unit of life." });
  assert.equal(card.state, "new");
  const graded = await service.gradeCard(card.id, "good", card.createdAt + 1000);
  assert.equal(graded.intervalDays, 1);
  assert.equal(logs.length, 1);
  await assert.rejects(() => service.gradeCard(card.id, "good", card.createdAt + 2000), /not due yet/i);
});

test("ReviewService validates linked projects", async () => {
  const persistence = {
    listReviewCards: async () => [], getReviewCard: async () => undefined, saveReviewCard: async () => {},
    recordReview: async () => {}, deleteReviewCard: async () => {}, listReviewLogs: async () => [],
    getProject: async () => undefined
  };
  const service = new ReviewService(persistence, { emit() {}, subscribe() { return () => {}; } });
  await assert.rejects(() => service.createCard({ prompt: "Q", answer: "A", projectId: "missing" }), /project no longer exists/i);
});
