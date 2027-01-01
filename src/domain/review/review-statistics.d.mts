import type { ReviewCard, ReviewLog } from "../../core/models/entities";

export interface ReviewAnalyticsSeriesPoint {
  key: string;
  timestamp: number;
  new: number;
  learning: number;
  review: number;
  total: number;
  timeMs: number;
}

export interface ReviewStatistics {
  scope: string;
  days: number;
  totals: {
    reviews: number;
    new: number;
    learning: number;
    review: number;
    activeDays: number;
    averagePerActiveDay: number;
  };
  retentionPercent: number | null;
  learningSuccessPercent: number | null;
  streak: { current: number; best: number };
  trackedTimeMs: number;
  trackedTimeCount: number;
  averageTimeMs: number | null;
  ratingDistribution: {
    learning: Record<"again" | "hard" | "good" | "easy", number>;
    review: Record<"again" | "hard" | "good" | "easy", number>;
  };
  confidenceDistribution: { guess: number; unsure: number; sure: number; unknown: number };
  maturity: { new: number; learning: number; young: number; mature: number; suspended: number };
  hardestCards: Array<{
    cardId: string;
    title: string;
    sourcePath: string | null;
    skillArea: string | null;
    lapses: number;
    stability: number | null;
    lastReviewedAt: number | null;
  }>;
  series: ReviewAnalyticsSeriesPoint[];
  heatmap: Array<{ key: string; timestamp: number; count: number; future: boolean }>;
  forecast: Array<{ key: string; timestamp: number; learning: number; review: number; total: number }>;
  trackedHistoryAvailable: boolean;
}

export function buildReviewStatistics(cards: ReviewCard[], logs: ReviewLog[], now?: number, days?: number, scope?: string): ReviewStatistics;
export const REVIEW_ANALYTICS_PERIODS: readonly number[];
export const REVIEW_ANALYTICS_MATURITY_DAYS: number;
