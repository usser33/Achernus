import { createEmptyCard, fsrs, generatorParameters, Rating, State } from "ts-fsrs";

export const DEFAULT_NEW_CARDS_PER_DAY = 20;
export const FSRS_MODEL = "FSRS-6";
export const FSRS_SCHEMA_VERSION = 1;
export const FSRS_DESIRED_RETENTION = 0.9;
export const FSRS_MAXIMUM_INTERVAL_DAYS = 36_500;
const DAY = 86_400_000;

const RATING_TO_FSRS = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy
};

const scheduler = fsrs(generatorParameters({
  request_retention: FSRS_DESIRED_RETENTION,
  maximum_interval: FSRS_MAXIMUM_INTERVAL_DAYS,
  enable_fuzz: true,
  enable_short_term: true,
  learning_steps: ["1m", "10m"],
  relearning_steps: ["10m"]
}));

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isFsrsState(value) {
  return value === State.New || value === State.Learning ||
    value === State.Review || value === State.Relearning;
}

function stateForLegacyCard(card) {
  if (card.state === "new") return State.New;
  if (card.state === "learning" || (card.state === "suspended" && Number(card.lapses) > 0 && Number(card.repetitions) === 0)) {
    return Number(card.repetitions) > 0 ? State.Relearning : State.Learning;
  }
  return Number(card.repetitions) > 0 ? State.Review : State.New;
}

function toFsrsCard(card) {
  const stored = card.fsrs;
  if (!stored || stored.model !== FSRS_MODEL) {
    return migrateLegacyReviewCard(card, []).fsrsCard;
  }
  return {
    due: new Date(stored.dueAt),
    stability: stored.stability,
    difficulty: stored.difficulty,
    elapsed_days: stored.elapsedDays,
    scheduled_days: stored.scheduledDays,
    learning_steps: stored.learningSteps,
    reps: stored.repetitions,
    lapses: stored.lapses,
    state: isFsrsState(stored.state) ? stored.state : stateForLegacyCard(card),
    last_review: stored.lastReviewedAt === null ? undefined : new Date(stored.lastReviewedAt)
  };
}

function snapshotFsrsCard(card, migration) {
  return {
    version: FSRS_SCHEMA_VERSION,
    model: FSRS_MODEL,
    state: card.state,
    dueAt: card.due.getTime(),
    stability: Number(card.stability) || 0,
    difficulty: Number(card.difficulty) || 0,
    elapsedDays: Number(card.elapsed_days) || 0,
    scheduledDays: Number(card.scheduled_days) || 0,
    learningSteps: Number(card.learning_steps) || 0,
    repetitions: Number(card.reps) || 0,
    lapses: Number(card.lapses) || 0,
    lastReviewedAt: card.last_review ? card.last_review.getTime() : null,
    migration
  };
}

function legacyUiState(card, fsrsCard) {
  if (card.state === "suspended") return "suspended";
  if (fsrsCard.state === State.New) return "new";
  if (fsrsCard.state === State.Learning || fsrsCard.state === State.Relearning) return "learning";
  return "review";
}

function applyFsrsCard(card, fsrsCard, reviewedAt, migration) {
  return {
    ...card,
    fsrs: snapshotFsrsCard(fsrsCard, migration),
    state: legacyUiState(card, fsrsCard),
    dueAt: fsrsCard.due.getTime(),
    intervalDays: Number(fsrsCard.scheduled_days) || 0,
    repetitions: Number(fsrsCard.reps) || 0,
    lapses: Number(fsrsCard.lapses) || 0,
    lastReviewedAt: fsrsCard.last_review ? fsrsCard.last_review.getTime() : null,
    updatedAt: reviewedAt
  };
}

function reviewLogSnapshot(log, before, after, migration) {
  return {
    model: FSRS_MODEL,
    before: snapshotFsrsCard(before, migration),
    after: snapshotFsrsCard(after, migration),
    schedulerLog: {
      state: log.state,
      dueAt: log.due.getTime(),
      stability: Number(log.stability) || 0,
      difficulty: Number(log.difficulty) || 0,
      elapsedDays: Number(log.elapsed_days) || 0,
      lastElapsedDays: Number(log.last_elapsed_days) || 0,
      scheduledDays: Number(log.scheduled_days) || 0,
      learningSteps: Number(log.learning_steps) || 0,
      reviewedAt: log.review.getTime()
    }
  };
}

export function createFsrsState(createdAt = Date.now()) {
  const card = createEmptyCard(new Date(createdAt));
  return snapshotFsrsCard(card, "fresh");
}

/**
 * Convert an existing SM-2 record without moving its current due date.
 * When review logs exist, replay their original ratings/timestamps; older
 * cards without logs receive a conservative stability/difficulty estimate.
 */
export function migrateLegacyReviewCard(card, reviewLogs = []) {
  if (card.fsrs && card.fsrs.model === FSRS_MODEL) {
    return { card, fsrsCard: toFsrsCard(card), migrated: false };
  }

  const orderedLogs = [...reviewLogs]
    .filter((log) => log && log.cardId === card.id && RATING_TO_FSRS[log.rating])
    .sort((a, b) => a.reviewedAt - b.reviewedAt || String(a.id).localeCompare(String(b.id)));

  let engineCard;
  let migration;
  if (orderedLogs.length) {
    engineCard = createEmptyCard(new Date(card.createdAt || orderedLogs[0].reviewedAt));
    for (const log of orderedLogs) {
      engineCard = scheduler.next(
        engineCard,
        new Date(log.reviewedAt),
        RATING_TO_FSRS[log.rating]
      ).card;
    }
    // Keep the current workload intact on the first launch after migration.
    engineCard = {
      ...engineCard,
      due: new Date(card.dueAt),
      scheduled_days: Math.max(0, Number(card.intervalDays) || engineCard.scheduled_days),
      last_review: card.lastReviewedAt === null
        ? engineCard.last_review
        : new Date(card.lastReviewedAt)
    };
    migration = "replayed";
  } else if (
    Number(card.repetitions) > 0 ||
    Number(card.lapses) > 0 ||
    card.state === "learning" ||
    card.state === "review" ||
    card.state === "suspended"
  ) {
    const ease = clamp(Number(card.easeFactor) || 2.5, 1.3, 3.5);
    const difficulty = clamp(10 - ((ease - 1.3) / 2.2) * 9, 1, 10);
    const lastReview = card.lastReviewedAt === null ? undefined : new Date(card.lastReviewedAt);
    engineCard = {
      ...createEmptyCard(new Date(card.createdAt || card.dueAt)),
      due: new Date(card.dueAt),
      stability: Math.max(0.1, Number(card.intervalDays) || 1),
      difficulty,
      elapsed_days: lastReview ? Math.max(0, Math.floor((Date.now() - lastReview.getTime()) / DAY)) : 0,
      scheduled_days: Math.max(0, Number(card.intervalDays) || 0),
      learning_steps: 0,
      reps: Math.max(0, Math.floor(Number(card.repetitions) || 0)),
      lapses: Math.max(0, Math.floor(Number(card.lapses) || 0)),
      state: stateForLegacyCard(card),
      last_review: lastReview
    };
    migration = "estimated";
  } else {
    engineCard = createEmptyCard(new Date(card.createdAt || card.dueAt));
    engineCard = { ...engineCard, due: new Date(card.dueAt) };
    migration = "fresh";
  }

  const migrated = {
    ...card,
    fsrs: snapshotFsrsCard(engineCard, migration),
    state: card.state === "suspended" ? "suspended" : legacyUiState(card, engineCard),
    dueAt: Number(card.dueAt) || engineCard.due.getTime(),
    intervalDays: Math.max(0, Number(card.intervalDays) || engineCard.scheduled_days || 0),
    repetitions: orderedLogs.length ? engineCard.reps : Math.max(0, Number(card.repetitions) || engineCard.reps),
    lapses: orderedLogs.length ? engineCard.lapses : Math.max(0, Number(card.lapses) || engineCard.lapses),
    lastReviewedAt: card.lastReviewedAt ?? engineCard.last_review?.getTime() ?? null
  };
  return { card: migrated, fsrsCard: engineCard, migrated: true };
}

export function resolveConfidenceRating(rating, confidence = "unsure") {
  if (!RATING_TO_FSRS[rating]) throw new TypeError("Unsupported review rating.");
  if (confidence !== "guess" && confidence !== "unsure" && confidence !== "sure") {
    throw new TypeError("Unsupported review confidence.");
  }
  if (confidence === "guess") return "again";
  if (confidence === "unsure" && rating === "easy") return "good";
  return rating;
}

export function scheduleReview(card, rating, reviewedAt = Date.now()) {
  if (!card || typeof card !== "object") throw new TypeError("A review card is required.");
  if (!RATING_TO_FSRS[rating]) throw new TypeError("Unsupported review rating.");
  if (!Number.isFinite(reviewedAt) || reviewedAt < 0) {
    throw new RangeError("reviewedAt must be a non-negative timestamp.");
  }
  if (!card.fsrs) card = migrateLegacyReviewCard(card, []).card;
  const before = toFsrsCard(card);
  const result = scheduler.next(before, new Date(reviewedAt), RATING_TO_FSRS[rating]);
  const nextCard = applyFsrsCard(card, result.card, reviewedAt, card.fsrs.migration);
  return {
    card: nextCard,
    fsrsLog: reviewLogSnapshot(result.log, before, result.card, card.fsrs.migration)
  };
}

export function scheduleReviewCard(card, rating, reviewedAt = Date.now()) {
  return scheduleReview(card, rating, reviewedAt).card;
}

export function getSchedulingPreview(card, now = Date.now()) {
  const engineCard = toFsrsCard(card);
  const preview = scheduler.repeat(engineCard, new Date(now));
  const names = {
    again: Rating.Again,
    hard: Rating.Hard,
    good: Rating.Good,
    easy: Rating.Easy
  };
  return Object.fromEntries(Object.entries(names).map(([name, grade]) => {
    const dueAt = preview[grade].card.due.getTime();
    return [name, formatFsrsDue(dueAt - now)];
  }));
}

export function getMemoryStats(card, now = Date.now()) {
  const engineCard = toFsrsCard(card);
  const retrievability = engineCard.state === State.New
    ? 0
    : scheduler.get_retrievability(engineCard, new Date(now), false);
  return {
    stability: engineCard.stability,
    difficulty: engineCard.difficulty,
    retrievability: Number.isFinite(retrievability) ? retrievability : 0,
    fsrsState: engineCard.state,
    model: FSRS_MODEL,
    migration: card.fsrs && card.fsrs.migration ? card.fsrs.migration : "fresh"
  };
}

export function isReviewCardDue(card, now = Date.now()) {
  return Boolean(
    card &&
    card.state !== "suspended" &&
    card.state !== "new" &&
    Number(card.dueAt) <= now
  );
}

export function buildReviewQueue(cards, now = Date.now(), newLimit = DEFAULT_NEW_CARDS_PER_DAY) {
  const safeNewLimit = Number.isFinite(newLimit)
    ? clamp(Math.floor(newLimit), 0, 500)
    : DEFAULT_NEW_CARDS_PER_DAY;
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

export function formatFsrsDue(delayMs) {
  const safeMinutes = Math.max(1, Math.round(Number(delayMs) / 60_000));
  if (safeMinutes < 60) return safeMinutes + " min";
  if (safeMinutes < 24 * 60) {
    const hours = Math.floor(safeMinutes / 60);
    const minutes = safeMinutes % 60;
    return minutes ? hours + " h " + minutes + " min" : hours + " h";
  }
  const days = safeMinutes / (24 * 60);
  if (days < 30) return (days < 10 ? days.toFixed(1) : String(Math.round(days))) + " d";
  const months = days / 30;
  return (months < 10 ? months.toFixed(1) : String(Math.round(months))) + " mo";
}

export function formatReviewInterval(intervalDays, state = "review") {
  if (state === "learning" || intervalDays <= 0) return "1 min";
  return formatFsrsDue(Number(intervalDays) * DAY);
}
