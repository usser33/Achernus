import type { ReviewCard, ReviewRating } from "../../core/models/entities";
export const DEFAULT_NEW_CARDS_PER_DAY: number;
export const MIN_EASE_FACTOR: number;
export const MAX_EASE_FACTOR: number;
export function scheduleReviewCard(card: ReviewCard, rating: ReviewRating, reviewedAt?: number): ReviewCard;
export function isReviewCardDue(card: ReviewCard, now?: number): boolean;
export function buildReviewQueue(cards: ReviewCard[], now?: number, newLimit?: number): ReviewCard[];
export function formatReviewInterval(intervalDays: number, state?: ReviewCard["state"]): string;
