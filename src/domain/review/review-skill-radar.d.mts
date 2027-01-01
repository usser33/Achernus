import type { ReviewCard, ReviewLog } from "../../core/models/entities";

export interface ReviewSkillRadarArea {
  id: string;
  label: string;
  score: number;
  before: number | null;
  totalCards: number;
  testedCards: number;
  reviewCount: number;
  averageRetrievability: number;
}

export interface ReviewSkillRadarResult {
  scope: string;
  areas: ReviewSkillRadarArea[];
  totalCards: number;
  assignedCards: number;
  unassignedCards: number;
  testedAreas: number;
  weakestTested: ReviewSkillRadarArea | null;
  untestedAreas: ReviewSkillRadarArea[];
}

export function buildReviewSkillRadar(
  cards: ReviewCard[],
  logs: ReviewLog[],
  now?: number,
  scope?: string
): ReviewSkillRadarResult;

export const REVIEW_SKILL_RADAR_HISTORY_DAYS: number;
