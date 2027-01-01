import type { ReviewCard, ReviewDeck } from "../../core/models/entities";

export interface ReviewLibraryDeckOption {
  value: string;
  deckId: string;
  deckName: string;
  label: string;
}

export interface ReviewLibraryProjection {
  cards: ReviewCard[];
  fieldNames: string[];
  hasNativeCards: boolean;
  selectedDeckId: string | null;
  selectedDeckName: string | null;
}

export function buildReviewLibraryDeckOptions(decks?: ReviewDeck[]): ReviewLibraryDeckOption[];
export function projectReviewLibrary(cards?: ReviewCard[], decks?: ReviewDeck[], selection?: string): ReviewLibraryProjection;
