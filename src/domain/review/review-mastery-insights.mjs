import { getMemoryStats } from "./spaced-repetition.mjs";

const RATING_WEIGHT = Object.freeze({ again: 0, hard: 0.55, good: 0.85, easy: 1 });

function recentQuality(cardLogs, now) {
  const recent = cardLogs
    .filter((log) => log.reviewedAt <= now && RATING_WEIGHT[log.rating] !== undefined)
    .sort((a, b) => a.reviewedAt - b.reviewedAt)
    .slice(-3);
  return recent.length ? recent.reduce((sum, log) => sum + RATING_WEIGHT[log.rating], 0) / recent.length : 0;
}

function retrievability(card, now) {
  try {
    const value = getMemoryStats(card, now).retrievability;
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  } catch {
    return 0;
  }
}

function indexLogs(logs) {
  const result = new Map();
  for (const log of logs) {
    const rows = result.get(log.cardId) ?? [];
    rows.push(log);
    result.set(log.cardId, rows);
  }
  for (const rows of result.values()) rows.sort((a, b) => a.reviewedAt - b.reviewedAt);
  return result;
}

/** Groups linked cards into a note-level memory map; unreviewed cards count as zero. */
export function buildReviewMemoryMap(cards = [], logs = [], now = Date.now()) {
  const byCard = indexLogs(logs);
  const byNote = new Map();
  let unlinkedCards = 0;

  for (const card of cards) {
    const path = typeof card.sourcePath === "string" ? card.sourcePath.trim() : "";
    if (!path) {
      unlinkedCards += 1;
      continue;
    }
    const group = byNote.get(path) ?? {
      path,
      totalCards: 0,
      dueCards: 0,
      reviewedCards: 0,
      reviewCount: 0,
      scoreSum: 0,
      lastReviewedAt: null
    };
    const history = byCard.get(card.id) ?? [];
    const quality = recentQuality(history, now);
    const ret = history.length ? retrievability(card, now) : 0;
    group.totalCards += 1;
    group.dueCards += Number((card.state === "learning" || card.state === "review") && card.dueAt <= now);
    group.reviewedCards += Number(history.length > 0);
    group.reviewCount += history.filter((log) => log.reviewedAt <= now).length;
    group.scoreSum += quality * ret;
    if (card.lastReviewedAt !== null && card.lastReviewedAt !== undefined) {
      group.lastReviewedAt = Math.max(group.lastReviewedAt ?? 0, card.lastReviewedAt);
    }
    byNote.set(path, group);
  }

  const notes = [...byNote.values()].map((group) => ({
    path: group.path,
    totalCards: group.totalCards,
    dueCards: group.dueCards,
    reviewedCards: group.reviewedCards,
    reviewCount: group.reviewCount,
    score: Math.round(group.scoreSum / Math.max(1, group.totalCards) * 100),
    lastReviewedAt: group.lastReviewedAt
  })).sort((a, b) => b.dueCards - a.dueCards || a.score - b.score || a.path.localeCompare(b.path));

  return { notes, unlinkedCards, linkedCards: cards.length - unlinkedCards };
}

/**
 * Finds review leeches: cards with repeated FSRS lapses that have not since
 * achieved two consecutive non-Again ratings.
 */
export function findReviewLeeches(cards = [], logs = [], threshold = 4) {
  const byCard = indexLogs(logs);
  return cards.flatMap((card) => {
    const history = (byCard.get(card.id) ?? []).filter((log) => log.rating);
    const lastTwo = history.slice(-2);
    const recovered = lastTwo.length === 2 && lastTwo.every((log) => log.rating !== "again");
    if (Number(card.lapses) < threshold || recovered) return [];
    return [{
      card,
      lapses: Number(card.lapses) || 0,
      recentRatings: history.slice(-5).map((log) => log.rating),
      lastReviewedAt: card.lastReviewedAt ?? null
    }];
  }).sort((a, b) => b.lapses - a.lapses || (a.lastReviewedAt ?? 0) - (b.lastReviewedAt ?? 0));
}
