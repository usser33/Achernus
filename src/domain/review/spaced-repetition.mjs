export const DEFAULT_NEW_CARDS_PER_DAY = 20;
export const MIN_EASE_FACTOR = 1.3;
export const MAX_EASE_FACTOR = 3.5;

const MINUTE = 60_000;
const DAY = 86_400_000;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const roundInterval = (value) => Math.max(1, Math.round(value * 10) / 10);

/**
 * Simplified SM-2 scheduler for Review.
 * New/learning cards use a short learning step on Again; successful grades
 * graduate them into day-based intervals. All times are absolute timestamps.
 */
export function scheduleReviewCard(card, rating, reviewedAt = Date.now()) {
  if (!card || typeof card !== "object") throw new TypeError("A review card is required.");
  if (!["again", "hard", "good", "easy"].includes(rating)) throw new TypeError("Unsupported review rating.");
  if (!Number.isFinite(reviewedAt) || reviewedAt < 0) throw new RangeError("reviewedAt must be a non-negative timestamp.");

  const previousEase = clamp(Number(card.easeFactor) || 2.5, MIN_EASE_FACTOR, MAX_EASE_FACTOR);
  const previousInterval = Math.max(0, Number(card.intervalDays) || 0);
  const previousRepetitions = Math.max(0, Math.floor(Number(card.repetitions) || 0));
  let easeFactor = previousEase;
  let repetitions = previousRepetitions;
  let lapses = Math.max(0, Math.floor(Number(card.lapses) || 0));
  let intervalDays = previousInterval;
  let state = "review";

  if (rating === "again") {
    state = "learning";
    repetitions = 0;
    lapses += 1;
    easeFactor = clamp(previousEase - 0.2, MIN_EASE_FACTOR, MAX_EASE_FACTOR);
    intervalDays = 0;
    return {
      ...card,
      state,
      dueAt: reviewedAt + 10 * MINUTE,
      intervalDays,
      easeFactor,
      repetitions,
      lapses,
      lastReviewedAt: reviewedAt,
      updatedAt: reviewedAt
    };
  }

  if (rating === "hard") {
    easeFactor = clamp(previousEase - 0.15, MIN_EASE_FACTOR, MAX_EASE_FACTOR);
    intervalDays = previousInterval > 0 ? roundInterval(previousInterval * 1.2) : 1;
    repetitions += 1;
  } else if (rating === "good") {
    intervalDays = previousRepetitions === 0
      ? 1
      : previousRepetitions === 1
        ? 6
        : roundInterval(previousInterval * previousEase);
    repetitions += 1;
  } else {
    easeFactor = clamp(previousEase + 0.15, MIN_EASE_FACTOR, MAX_EASE_FACTOR);
    intervalDays = previousRepetitions === 0
      ? 4
      : previousRepetitions === 1
        ? 7
        : roundInterval(previousInterval * previousEase * 1.3);
    repetitions += 1;
  }

  intervalDays = clamp(intervalDays, 1, 36_500);
  return {
    ...card,
    state,
    dueAt: reviewedAt + intervalDays * DAY,
    intervalDays,
    easeFactor,
    repetitions,
    lapses,
    lastReviewedAt: reviewedAt,
    updatedAt: reviewedAt
  };
}

export function isReviewCardDue(card, now = Date.now()) {
  return Boolean(card && card.state !== "suspended" && card.state !== "new" && Number(card.dueAt) <= now);
}

export function buildReviewQueue(cards, now = Date.now(), newLimit = DEFAULT_NEW_CARDS_PER_DAY) {
  const safeNewLimit = Number.isFinite(newLimit) ? clamp(Math.floor(newLimit), 0, 500) : DEFAULT_NEW_CARDS_PER_DAY;
  const rows = Array.isArray(cards) ? cards : [];
  const learning = rows
    .filter((card) => card.state === "learning" && Number(card.dueAt) <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
  const due = rows
    .filter((card) => card.state === "review" && Number(card.dueAt) <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
  const fresh = rows
    .filter((card) => card.state === "new")
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(0, safeNewLimit);
  return [...learning, ...due, ...fresh];
}

export function formatReviewInterval(intervalDays, state = "review") {
  if (state === "learning" || intervalDays <= 0) return "10 min";
  if (intervalDays < 1) return `${Math.max(1, Math.round(intervalDays * 24))} h`;
  if (intervalDays < 30) return `${Number.isInteger(intervalDays) ? intervalDays : intervalDays.toFixed(1)} d`;
  const months = intervalDays / 30;
  return `${months.toFixed(months < 10 ? 1 : 0)} mo`;
}
