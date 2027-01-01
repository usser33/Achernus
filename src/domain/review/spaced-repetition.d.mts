import type { ReviewCard, ReviewRating, ReviewConfidence, ReviewFSRSState, ReviewFSRSLog, ReviewLog } from "../../core/models/entities";
import type { Card } from "ts-fsrs";

export const DEFAULT_NEW_CARDS_PER_DAY: number;
export const FSRS_MODEL: "FSRS-6";
export const FSRS_SCHEMA_VERSION: number;
export const FSRS_DESIRED_RETENTION: 0.9;
export const FSRS_MAXIMUM_INTERVAL_DAYS: number;
export function createFsrsState(createdAt?: number): ReviewFSRSState;
export function migrateLegacyReviewCard(card: ReviewCard, reviewLogs?: ReviewLog[]): { card: ReviewCard; fsrsCard: Card; migrated: boolean };
export function resolveConfidenceRating(rating: ReviewRating, confidence?: ReviewConfidence): ReviewRating;
export function scheduleReview(card: ReviewCard, rating: ReviewRating, reviewedAt?: number): { card: ReviewCard; fsrsLog: ReviewFSRSLog };
export function scheduleReviewCard(card: ReviewCard, rating: ReviewRating, reviewedAt?: number): ReviewCard;
export function getSchedulingPreview(card: ReviewCard, now?: number): Record<ReviewRating, string>;
export function getMemoryStats(card: ReviewCard, now?: number): { stability: number; difficulty: number; retrievability: number; fsrsState: number; model: string; migration: string };
export function isReviewCardDue(card: ReviewCard, now?: number): boolean;
export function buildReviewQueue(cards: ReviewCard[], now?: number, newLimit?: number): ReviewCard[];
export function formatFsrsDue(delayMs: number): string;
export function formatReviewInterval(intervalDays: number, state?: ReviewCard["state"]): string;
