import { createFsrsState, getMemoryStats } from "./spaced-repetition.mjs";

const DAY = 86_400_000;
const RATING_WEIGHT = Object.freeze({ again: 0, hard: 0.55, good: 0.85, easy: 1 });

function normalizeArea(value) {
  return typeof value === "string" ? value.trim().replace(/\\s+/g, " ").slice(0, 80) : "";
}

function cardScopeMatches(card, scope) {
  if (!scope || scope === "all") return true;
  if (scope.startsWith("project:")) return card.projectId === scope.slice(8);
  if (scope.startsWith("deck:")) {
    const deckId = card.sourceDeckId ?? card.anki?.deckId ?? null;
    return deckId === scope.slice(5);
  }
  return false;
}

function logsForCard(logs, cardId) {
  return logs.filter((log) => log.cardId === cardId && Number.isFinite(log.reviewedAt))
    .sort((a, b) => a.reviewedAt - b.reviewedAt);
}

function qualityAt(cardLogs, timestamp) {
  const recent = cardLogs.filter((log) => log.reviewedAt <= timestamp && RATING_WEIGHT[log.rating] !== undefined).slice(-3);
  if (!recent.length) return 0;
  return recent.reduce((sum, log) => sum + RATING_WEIGHT[log.rating], 0) / recent.length;
}

function stateAt(card, cardLogs, timestamp) {
  const prior = cardLogs.filter((log) => log.reviewedAt <= timestamp).at(-1);
  if (prior?.fsrs?.after) {
    const snapshot = prior.fsrs.after;
    const state = snapshot.state === 0 ? "new" : snapshot.state === 2 ? "review" : "learning";
    return {
      ...card,
      fsrs: snapshot,
      state,
      dueAt: snapshot.dueAt,
      intervalDays: snapshot.scheduledDays,
      repetitions: snapshot.repetitions,
      lapses: snapshot.lapses,
      lastReviewedAt: snapshot.lastReviewedAt
    };
  }
  if (prior) return null;
  if (card.createdAt > timestamp) return null;
  return {
    ...card,
    fsrs: createFsrsState(card.createdAt),
    state: "new",
    dueAt: card.createdAt,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    lastReviewedAt: null
  };
}

function memoryAt(card, timestamp) {
  try {
    const stats = getMemoryStats(card, timestamp);
    return Number.isFinite(stats.retrievability) ? Math.max(0, Math.min(1, stats.retrievability)) : 0;
  } catch {
    return 0;
  }
}

function scoreCardNow(card, cardLogs, now) {
  if (!cardLogs.length) return 0;
  return qualityAt(cardLogs, now) * memoryAt(card, now);
}

function scoreCardBefore(card, cardLogs, timestamp) {
  if (card.createdAt > timestamp) return null;
  const quality = qualityAt(cardLogs, timestamp);
  if (quality <= 0) return 0;
  const historical = stateAt(card, cardLogs, timestamp);
  return historical ? quality * memoryAt(historical, timestamp) : 0;
}

/**
 * Computes a mastery radar from Achernus cards and FSRS history.
 * Each card belongs to one user-defined skill area. Unreviewed cards count
 * as zero; reviewed cards use their last-three-rating mean multiplied by
 * current FSRS retrievability. A seven-day baseline is returned separately.
 */
export function buildReviewSkillRadar(cards = [], logs = [], now = Date.now(), scope = "all") {
  const eligible = cards.filter((card) => card && cardScopeMatches(card, scope));
  const assigned = eligible.filter((card) => normalizeArea(card.skillArea));
  const unassignedCards = eligible.length - assigned.length;
  const grouped = new Map();

  for (const card of assigned) {
    const label = normalizeArea(card.skillArea);
    const key = label.toLocaleLowerCase();
    const group = grouped.get(key) ?? { id: key, label, cards: [] };
    group.cards.push(card);
    grouped.set(key, group);
  }

  const cutoff = now - 7 * DAY;
  const areas = [...grouped.values()].map((group) => {
    let currentSum = 0;
    let previousSum = 0;
    let testedCards = 0;
    let previousCards = 0;
    let reviewCount = 0;
    let retrievabilitySum = 0;
    let retrievabilityCount = 0;

    for (const card of group.cards) {
      const history = logsForCard(logs, card.id);
      if (history.length) {
        testedCards += 1;
        reviewCount += history.filter((log) => log.reviewedAt <= now).length;
        currentSum += scoreCardNow(card, history, now);
        const ret = memoryAt(card, now);
        retrievabilitySum += ret;
        retrievabilityCount += 1;
      }
      const before = scoreCardBefore(card, history, cutoff);
      if (before !== null) {
        previousCards += 1;
        previousSum += before;
      }
    }

    return {
      id: group.id,
      label: group.label,
      score: Math.round((currentSum / Math.max(1, group.cards.length)) * 100),
      before: previousCards ? Math.round((previousSum / previousCards) * 100) : null,
      totalCards: group.cards.length,
      testedCards,
      reviewCount,
      averageRetrievability: retrievabilityCount ? retrievabilitySum / retrievabilityCount : 0
    };
  }).sort((a, b) => a.label.localeCompare(b.label));

  const tested = areas.filter((area) => area.testedCards > 0);
  const weakestTested = tested.length ? [...tested].sort((a, b) => a.score - b.score)[0] : null;
  const untestedAreas = areas.filter((area) => area.testedCards === 0);

  return {
    scope,
    areas,
    totalCards: eligible.length,
    assignedCards: assigned.length,
    unassignedCards,
    testedAreas: tested.length,
    weakestTested,
    untestedAreas
  };
}

export const REVIEW_SKILL_RADAR_HISTORY_DAYS = 7;
