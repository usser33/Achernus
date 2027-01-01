const DAY = 86_400_000;
const RATINGS = ["again", "hard", "good", "easy"];
const STREAK_DAY_LIMIT = 20_000;

function startOfLocalDay(timestamp) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function addLocalDays(timestamp, amount) {
  const date = new Date(timestamp);
  date.setDate(date.getDate() + amount);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function localDayKey(timestamp) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function classifyLog(log) {
  if (log.previousState === "new") return "new";
  if (log.previousState === "learning") return "learning";
  return "review";
}

function selectedRating(log) {
  return RATINGS.includes(log.selectedRating) ? log.selectedRating : log.rating;
}

function scopeMatches(card, scope) {
  if (!scope || scope === "all") return true;
  if (scope.startsWith("project:")) return card.projectId === scope.slice(8);
  if (scope.startsWith("deck:")) {
    const deckId = card.sourceDeckId ?? card.anki?.deckId ?? null;
    return deckId === scope.slice(5);
  }
  return false;
}

function streaks(dayCounts, today) {
  const activeKeys = [...dayCounts.entries()]
    .filter(([, count]) => count > 0)
    .map(([key]) => key)
    .sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const key of activeKeys) {
    const current = new Date(key + "T12:00:00");
    const ordinal = Date.UTC(current.getFullYear(), current.getMonth(), current.getDate());
    run = previous !== null && ordinal - previous === DAY ? run + 1 : 1;
    best = Math.max(best, run);
    previous = ordinal;
  }

  const todayKey = localDayKey(today);
  let cursor = dayCounts.get(todayKey) > 0 ? startOfLocalDay(today) : addLocalDays(startOfLocalDay(today), -1);
  let current = 0;
  while (dayCounts.get(localDayKey(cursor)) > 0 && current < STREAK_DAY_LIMIT) {
    current += 1;
    cursor = addLocalDays(cursor, -1);
  }
  return { current, best };
}

function makeSeries(logs, now, days) {
  const todayStart = startOfLocalDay(now);
  const firstDay = addLocalDays(todayStart, -(days - 1));
  const byDay = new Map();
  for (const log of logs) {
    if (!Number.isFinite(log.reviewedAt) || log.reviewedAt < firstDay || log.reviewedAt > now) continue;
    const key = localDayKey(log.reviewedAt);
    const bucket = byDay.get(key) ?? { new: 0, learning: 0, review: 0, total: 0, timeMs: 0 };
    bucket[classifyLog(log)] += 1;
    bucket.total += 1;
    bucket.timeMs += Math.min(60_000, Math.max(0, Number(log.timeSpentMs) || 0));
    byDay.set(key, bucket);
  }
  const series = [];
  for (let index = 0; index < days; index += 1) {
    const timestamp = addLocalDays(firstDay, index);
    const key = localDayKey(timestamp);
    series.push({
      key,
      timestamp,
      ...(byDay.get(key) ?? { new: 0, learning: 0, review: 0, total: 0, timeMs: 0 })
    });
  }
  return series;
}

function makeHeatmap(logs, now, weeks = 20) {
  const todayStart = startOfLocalDay(now);
  const currentDay = new Date(todayStart);
  const startOfWeek = addLocalDays(todayStart, -currentDay.getDay());
  const firstDay = addLocalDays(startOfWeek, -((weeks - 1) * 7));
  const counts = new Map();
  for (const log of logs) {
    if (!Number.isFinite(log.reviewedAt) || log.reviewedAt > now) continue;
    const key = localDayKey(log.reviewedAt);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from({ length: weeks * 7 }, (_, index) => {
    const timestamp = addLocalDays(firstDay, index);
    const key = localDayKey(timestamp);
    return { key, timestamp, count: counts.get(key) ?? 0, future: timestamp > todayStart };
  });
}

function buildForecast(cards, now, days = 7) {
  const start = startOfLocalDay(now);
  const buckets = Array.from({ length: days }, (_, index) => ({
    key: localDayKey(addLocalDays(start, index)),
    timestamp: addLocalDays(start, index),
    learning: 0,
    review: 0,
    total: 0
  }));
  const indexByKey = new Map(buckets.map((bucket, index) => [bucket.key, index]));
  for (const card of cards) {
    if (card.state !== "learning" && card.state !== "review") continue;
    if (!Number.isFinite(card.dueAt)) continue;
    const key = localDayKey(Math.max(start, card.dueAt));
    const index = indexByKey.get(key);
    if (index === undefined) continue;
    const bucket = buckets[index];
    bucket[card.state] += 1;
    bucket.total += 1;
  }
  return buckets;
}

function buildMaturity(cards) {
  const maturity = { new: 0, learning: 0, young: 0, mature: 0, suspended: 0 };
  for (const card of cards) {
    if (card.state === "suspended") {
      maturity.suspended += 1;
    } else if (card.state === "new" || !card.fsrs) {
      maturity.new += 1;
    } else if (card.state === "learning") {
      maturity.learning += 1;
    } else {
      const intervalDays = Number(card.fsrs.scheduledDays ?? card.intervalDays) || 0;
      if (intervalDays >= 21) maturity.mature += 1;
      else maturity.young += 1;
    }
  }
  return maturity;
}

/**
 * Builds the Recall Insights dashboard from durable Achernus review records.
 * Missing historical timeSpentMs is deliberately treated as unknown/zero.
 */
export function buildReviewStatistics(cards = [], logs = [], now = Date.now(), days = 30, scope = "all") {
  const safeDays = [7, 30, 90, 365].includes(days) ? days : 30;
  const eligibleCards = cards.filter((card) => card && scopeMatches(card, scope));
  const eligibleIds = new Set(eligibleCards.map((card) => card.id));
  const scopedLogs = logs.filter((log) => eligibleIds.has(log.cardId) && Number.isFinite(log.reviewedAt) && log.reviewedAt <= now);
  const start = addLocalDays(startOfLocalDay(now), -(safeDays - 1));
  const rangeLogs = scopedLogs.filter((log) => log.reviewedAt >= start);

  const reviewLogs = rangeLogs.filter((log) => log.previousState === "review");
  const learningLogs = rangeLogs.filter((log) => log.previousState !== "review");
  const successfulReviews = reviewLogs.filter((log) => log.rating !== "again").length;
  const ratingDistribution = {
    learning: Object.fromEntries(RATINGS.map((rating) => [rating, 0])),
    review: Object.fromEntries(RATINGS.map((rating) => [rating, 0]))
  };
  const confidenceDistribution = { guess: 0, unsure: 0, sure: 0, unknown: 0 };
  for (const log of rangeLogs) {
    const phase = log.previousState === "review" ? "review" : "learning";
    const rating = selectedRating(log);
    if (ratingDistribution[phase][rating] !== undefined) ratingDistribution[phase][rating] += 1;
    const confidence = log.confidence;
    if (confidenceDistribution[confidence] !== undefined) confidenceDistribution[confidence] += 1;
    else confidenceDistribution.unknown += 1;
  }

  const dayCounts = new Map();
  for (const log of scopedLogs) {
    const key = localDayKey(log.reviewedAt);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
  }
  const streak = streaks(dayCounts, now);
  const series = makeSeries(rangeLogs, now, safeDays);
  const trackedLogs = rangeLogs.filter((log) => Number.isFinite(log.timeSpentMs) && log.timeSpentMs > 0);
  const trackedTimeMs = trackedLogs.reduce((sum, log) => sum + Math.min(60_000, Math.max(0, log.timeSpentMs)), 0);
  const activeDays = series.filter((bucket) => bucket.total > 0).length;

  const hardestCards = eligibleCards
    .filter((card) => Number(card.lapses) > 0)
    .sort((a, b) => (Number(b.lapses) - Number(a.lapses))
      || ((a.fsrs?.stability ?? Infinity) - (b.fsrs?.stability ?? Infinity)))
    .slice(0, 5)
    .map((card) => ({
      cardId: card.id,
      title: card.title,
      sourcePath: card.sourcePath,
      skillArea: card.skillArea ?? null,
      lapses: Number(card.lapses) || 0,
      stability: Number.isFinite(card.fsrs?.stability) ? card.fsrs.stability : null,
      lastReviewedAt: card.lastReviewedAt
    }));

  return {
    scope,
    days: safeDays,
    totals: {
      reviews: rangeLogs.length,
      new: learningLogs.filter((log) => log.previousState === "new").length,
      learning: learningLogs.filter((log) => log.previousState === "learning").length,
      review: reviewLogs.length,
      activeDays,
      averagePerActiveDay: activeDays ? rangeLogs.length / activeDays : 0
    },
    retentionPercent: reviewLogs.length ? Math.round(successfulReviews / reviewLogs.length * 100) : null,
    learningSuccessPercent: learningLogs.length
      ? Math.round(learningLogs.filter((log) => log.rating !== "again").length / learningLogs.length * 100)
      : null,
    streak,
    trackedTimeMs,
    trackedTimeCount: trackedLogs.length,
    averageTimeMs: trackedLogs.length ? trackedTimeMs / trackedLogs.length : null,
    ratingDistribution,
    confidenceDistribution,
    maturity: buildMaturity(eligibleCards),
    hardestCards,
    series: safeDays > 90
      ? Array.from({ length: Math.ceil(series.length / 7) }, (_, index) => {
        const week = series.slice(index * 7, index * 7 + 7);
        return week.reduce((sum, day) => ({
          key: day.key,
          timestamp: day.timestamp,
          new: sum.new + day.new,
          learning: sum.learning + day.learning,
          review: sum.review + day.review,
          total: sum.total + day.total,
          timeMs: sum.timeMs + day.timeMs
        }), { key: week[0]?.key ?? "", timestamp: week[0]?.timestamp ?? 0, new: 0, learning: 0, review: 0, total: 0, timeMs: 0 });
      })
      : series,
    heatmap: makeHeatmap(scopedLogs, now, 20),
    forecast: buildForecast(eligibleCards, now, 7),
    trackedHistoryAvailable: trackedLogs.length > 0
  };
}

export const REVIEW_ANALYTICS_PERIODS = [7, 30, 90, 365];
export const REVIEW_ANALYTICS_MATURITY_DAYS = 21;
