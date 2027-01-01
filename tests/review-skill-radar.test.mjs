import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewSkillRadar } from "../src/domain/review/review-skill-radar.mjs";
import { createFsrsState, scheduleReview } from "../src/domain/review/spaced-repetition.mjs";

const DAY = 86_400_000;
const now = Date.UTC(2027, 0, 1, 12);
let id = 0;

function card(skillArea, createdAt = now - 30 * DAY, projectId = null, sourceDeckId = null) {
  return {
    id: "card-" + (++id),
    title: "Card " + id,
    prompt: "Question",
    answer: "Answer",
    sourcePath: null,
    projectId,
    skillArea,
    tags: [],
    fsrs: createFsrsState(createdAt),
    state: "new",
    dueAt: createdAt,
    intervalDays: 0,
    easeFactor: 2.5,
    repetitions: 0,
    lapses: 0,
    lastReviewedAt: null,
    createdAt,
    updatedAt: createdAt,
    sourceDeckId
  };
}

function reviewed(cardRecord, rating, reviewedAt) {
  const previous = { ...cardRecord };
  const result = scheduleReview(cardRecord, rating, reviewedAt);
  const log = {
    id: "log-" + cardRecord.id + "-" + reviewedAt,
    cardId: cardRecord.id,
    rating,
    reviewedAt,
    previousState: previous.state,
    nextState: result.card.state,
    previousDueAt: previous.dueAt,
    nextDueAt: result.card.dueAt,
    intervalDays: result.card.intervalDays,
    fsrs: result.fsrsLog
  };
  return { card: result.card, log };
}

test("unreviewed cards count as zero and unassigned cards are reported separately", () => {
  const cards = [card("Algebra"), card("Algebra"), card(null)];
  const result = buildReviewSkillRadar(cards, [], now);
  assert.equal(result.areas.length, 1);
  assert.equal(result.areas[0].score, 0);
  assert.equal(result.areas[0].testedCards, 0);
  assert.equal(result.unassignedCards, 1);
  assert.equal(result.untestedAreas.length, 1);
});

test("axis score aggregates recent grade quality and FSRS retrievability", () => {
  let record = card("Biology");
  const logs = [];
  for (const [rating, timestamp] of [
    ["good", now - 12 * DAY],
    ["easy", now - 7 * DAY],
    ["good", now - 2 * DAY]
  ]) {
    const step = reviewed(record, rating, timestamp);
    record = step.card;
    logs.push(step.log);
  }
  const result = buildReviewSkillRadar([record], logs, now);
  assert.equal(result.areas[0].testedCards, 1);
  assert.equal(result.areas[0].reviewCount, 3);
  assert.ok(result.areas[0].score > 0);
  assert.ok(result.areas[0].score <= 100);
  assert.equal(result.areas[0].before !== null, true);
});

test("weakest tested axis excludes areas with no review history", () => {
  let weak = card("Weak area");
  let strong = card("Strong area");
  const first = reviewed(weak, "again", now - DAY);
  weak = first.card;
  const second = reviewed(strong, "easy", now - DAY);
  strong = second.card;
  const result = buildReviewSkillRadar([weak, strong, card("Untested")], [first.log, second.log], now);
  assert.equal(result.weakestTested?.label, "Weak area");
  assert.deepEqual(result.untestedAreas.map((area) => area.label), ["Untested"]);
});

test("scope filters support project and imported Anki deck courses", () => {
  const cards = [
    card("Systems", now - DAY, "project-1"),
    card("Networks", now - DAY, null, "deck-1"),
    card("Biology")
  ];
  assert.equal(buildReviewSkillRadar(cards, [], now, "project:project-1").totalCards, 1);
  assert.equal(buildReviewSkillRadar(cards, [], now, "deck:deck-1").totalCards, 1);
  assert.equal(buildReviewSkillRadar(cards, [], now, "all").totalCards, 3);
});

test("axis labels are case-insensitive and whitespace-normalized", () => {
  const cards = [card("  Systems   Design "), card("systems design")];
  const result = buildReviewSkillRadar(cards, [], now);
  assert.equal(result.areas.length, 1);
  assert.equal(result.areas[0].totalCards, 2);
});
