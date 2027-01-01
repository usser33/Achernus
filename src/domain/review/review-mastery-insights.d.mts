import type { ReviewCard, ReviewLog } from "../../core/models/entities";

export interface ReviewMemoryMapNote {
  path: string;
  totalCards: number;
  dueCards: number;
  reviewedCards: number;
  reviewCount: number;
  score: number;
  lastReviewedAt: number | null;
}

export interface ReviewMemoryMapResult {
  notes: ReviewMemoryMapNote[];
  unlinkedCards: number;
  linkedCards: number;
}

export interface ReviewLeech {
  card: ReviewCard;
  lapses: number;
  recentRatings: ReviewLog["rating"][];
  lastReviewedAt: number | null;
}

export function buildReviewMemoryMap(cards: ReviewCard[], logs: ReviewLog[], now?: number): ReviewMemoryMapResult;
export function findReviewLeeches(cards: ReviewCard[], logs: ReviewLog[], threshold?: number): ReviewLeech[];
