import type { ReviewCard, ReviewLog, ReviewRating, ReviewCardState, ReviewConfidence } from "../../core/models/entities";
import type { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import {
  buildReviewQueue,
  DEFAULT_NEW_CARDS_PER_DAY,
  createFsrsState,
  getMemoryStats,
  getSchedulingPreview,
  migrateLegacyReviewCard,
  resolveConfidenceRating,
  scheduleReview
} from "./spaced-repetition.mjs";

export interface CreateReviewCardInput {
  title: string;
  prompt: string;
  answer: string;
  sourcePath?: string | null;
  projectId?: string | null;
  tags?: string[];
  skillArea?: string | null;
}
export type UpdateReviewCardInput = Partial<Pick<ReviewCard, "title" | "prompt" | "answer" | "sourcePath" | "projectId" | "tags" | "skillArea">>;

export interface ReviewOverviewStats {
  total: number;
  newCount: number;
  learningCount: number;
  dueCount: number;
  suspendedCount: number;
  reviewedToday: number;
  retentionPercent: number;
}

export class ReviewService {
  private fsrsMigrationPromise: Promise<void> | null = null;

  constructor(private readonly persistence: PersistenceAdapter, private readonly events: EventBus) {}

  subscribe(listener: () => void): () => void {
    return this.events.subscribe((event) => {
      if (event.type.startsWith("reviews.") || event.type === "workspace.restored" || event.type === "projects.deleted") listener();
    });
  }

  async listCards(): Promise<ReviewCard[]> {
    await this.ensureFsrsMigration();
    return this.persistence.listReviewCards();
  }

  async getCard(id: string): Promise<ReviewCard | undefined> {
    await this.ensureFsrsMigration();
    return this.persistence.getReviewCard(id);
  }

  async listLogs(limit = 5000): Promise<ReviewLog[]> {
    return this.persistence.listReviewLogs(limit);
  }

  async createCard(input: CreateReviewCardInput): Promise<ReviewCard> {
    const now = Date.now();
    const prompt = requiredText(input.prompt, "A card needs a question", 1200);
    const card: ReviewCard = {
      id: createId(),
      title: requiredText(input.title || prompt.slice(0, 72), "A card needs a title", 160),
      prompt,
      answer: requiredText(input.answer, "A card needs an answer", 2400),
      sourcePath: normalizeOptionalText(input.sourcePath, 1000),
      projectId: normalizeOptionalText(input.projectId, 128),
      tags: normalizeTags(input.tags),
      skillArea: normalizeOptionalText(input.skillArea, 80),
      fsrs: createFsrsState(now),
      state: "new",
      dueAt: now,
      intervalDays: 0,
      easeFactor: 2.5,
      repetitions: 0,
      lapses: 0,
      lastReviewedAt: null,
      createdAt: now,
      updatedAt: now
    };
    await this.validateProject(card.projectId);
    await this.persistence.saveReviewCard(card);
    this.events.emit({ type: "reviews.changed", cardId: card.id });
    return card;
  }

  async updateCard(id: string, patch: UpdateReviewCardInput): Promise<ReviewCard> {
    const current = await this.requireCard(id);
    const next: ReviewCard = {
      ...current,
      ...(patch.title === undefined ? {} : { title: requiredText(patch.title, "A card needs a title", 160) }),
      ...(patch.prompt === undefined ? {} : { prompt: requiredText(patch.prompt, "A card needs a question", 1200) }),
      ...(patch.answer === undefined ? {} : { answer: requiredText(patch.answer, "A card needs an answer", 2400) }),
      ...(patch.sourcePath === undefined ? {} : { sourcePath: normalizeOptionalText(patch.sourcePath, 1000) }),
      ...(patch.projectId === undefined ? {} : { projectId: normalizeOptionalText(patch.projectId, 128) }),
      ...(patch.tags === undefined ? {} : { tags: normalizeTags(patch.tags) }),
      ...(patch.skillArea === undefined ? {} : { skillArea: normalizeOptionalText(patch.skillArea, 80) }),
      updatedAt: Date.now()
    };
    await this.validateProject(next.projectId);
    await this.persistence.saveReviewCard(next);
    this.events.emit({ type: "reviews.changed", cardId: id });
    return next;
  }

  async setSuspended(id: string, suspended: boolean): Promise<ReviewCard> {
    const current = await this.requireCard(id);
    const state: ReviewCardState = suspended ? "suspended" : resumeState(current);
    const next = { ...current, state, updatedAt: Date.now() };
    await this.persistence.saveReviewCard(next);
    this.events.emit({ type: "reviews.changed", cardId: id });
    return next;
  }

  async deleteCard(id: string): Promise<void> {
    const current = await this.persistence.getReviewCard(id);
    if (!current) return;
    await this.persistence.deleteReviewCard(id);
    this.events.emit({ type: "reviews.deleted", cardId: id });
  }

  async setCardsSuspended(ids: string[], suspended: boolean): Promise<void> {
    await this.ensureFsrsMigration();
    const uniqueIds = [...new Set(ids)].filter(Boolean);
    const cards = (await Promise.all(uniqueIds.map((id) => this.persistence.getReviewCard(id))))
      .filter((card): card is ReviewCard => Boolean(card));
    const updatedAt = Date.now();
    await Promise.all(cards.map((current) => {
      const state: ReviewCardState = suspended ? "suspended" : resumeState(current);
      return this.persistence.saveReviewCard({ ...current, state, updatedAt });
    }));
    if (cards.length) this.events.emit({ type: "reviews.changed", cardId: cards.map((card) => card.id).join(",") });
  }

  async deleteCards(ids: string[]): Promise<void> {
    const uniqueIds = [...new Set(ids)].filter(Boolean);
    if (!uniqueIds.length) return;
    await Promise.all(uniqueIds.map((id) => this.persistence.deleteReviewCard(id)));
    this.events.emit({ type: "reviews.deleted", cardId: uniqueIds.join(",") });
  }

  getQueue(cards: ReviewCard[], now = Date.now(), newLimit = DEFAULT_NEW_CARDS_PER_DAY): ReviewCard[] {
    return buildReviewQueue(cards, now, newLimit);
  }

  getSchedulingPreview(card: ReviewCard, now = Date.now()): Record<ReviewRating, string> {
    return getSchedulingPreview(card, now);
  }

  getMemoryStats(card: ReviewCard, now = Date.now()) {
    return getMemoryStats(card, now);
  }

  async gradeCard(id: string, rating: ReviewRating, reviewedAt = Date.now(), confidence: ReviewConfidence = "unsure", timeSpentMs = 0): Promise<ReviewCard> {
    const current = await this.requireCard(id);
    if (current.state === "suspended") throw new Error("Resume this card before reviewing it.");
    if (current.state !== "new" && current.dueAt > reviewedAt) throw new Error("This card is not due yet.");
    const effectiveRating = resolveConfidenceRating(rating, confidence);
    const scheduled = scheduleReview(current, effectiveRating, reviewedAt);
    const next = scheduled.card;
    const log: ReviewLog = {
      id: createId(),
      cardId: current.id,
      rating: effectiveRating,
      confidence,
      selectedRating: rating,
      timeSpentMs: Number.isFinite(timeSpentMs) ? Math.min(60_000, Math.max(0, Math.round(timeSpentMs))) : 0,
      reviewedAt,
      previousState: current.state,
      nextState: next.state,
      previousDueAt: current.dueAt,
      nextDueAt: next.dueAt,
      intervalDays: next.intervalDays,
      fsrs: scheduled.fsrsLog
    };
    await this.persistence.recordReview(next, log);
    this.events.emit({ type: "reviews.changed", cardId: id });
    return next;
  }

  async getOverviewStats(now = Date.now()): Promise<ReviewOverviewStats> {
    const [cards, logs] = await Promise.all([this.listCards(), this.listLogs(5000)]);
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const todayLogs = logs.filter((log) => log.reviewedAt >= todayStart.getTime() && log.reviewedAt <= now);
    const recentLogs = logs.filter((log) => log.reviewedAt >= now - 30 * 86_400_000);
    const successful = recentLogs.filter((log) => log.rating !== "again").length;
    return {
      total: cards.length,
      newCount: cards.filter((card) => card.state === "new").length,
      learningCount: cards.filter((card) => card.state === "learning").length,
      dueCount: cards.filter((card) => (card.state === "learning" || card.state === "review") && card.dueAt <= now).length,
      suspendedCount: cards.filter((card) => card.state === "suspended").length,
      reviewedToday: todayLogs.length,
      retentionPercent: recentLogs.length ? Math.round((successful / recentLogs.length) * 100) : 0
    };
  }

  private async requireCard(id: string): Promise<ReviewCard> {
    await this.ensureFsrsMigration();
    const card = await this.persistence.getReviewCard(id);
    if (!card) throw new Error("This review card no longer exists.");
    if (card.fsrs) return card;
    const logs = await this.persistence.listAllReviewLogs();
    const migrated = migrateLegacyReviewCard(card, logs.filter((log) => log.cardId === id)).card;
    await this.persistence.saveReviewCard(migrated);
    return migrated;
  }

  private async ensureFsrsMigration(): Promise<void> {
    if (this.fsrsMigrationPromise) return this.fsrsMigrationPromise;
    const migration = (async () => {
      const cards = await this.persistence.listReviewCards();
      const legacyCards = cards.filter((card) => !card.fsrs || card.fsrs.model !== "FSRS-6");
      if (!legacyCards.length) return;
      const logs = await this.persistence.listAllReviewLogs();
      const logsByCard = new Map<string, ReviewLog[]>();
      for (const log of logs) {
        const list = logsByCard.get(log.cardId) ?? [];
        list.push(log);
        logsByCard.set(log.cardId, list);
      }
      const migrated = legacyCards.map((card) =>
        migrateLegacyReviewCard(card, logsByCard.get(card.id) ?? []).card
      );
      await Promise.all(migrated.map((card) => this.persistence.saveReviewCard(card)));
    })();
    this.fsrsMigrationPromise = migration;
    try {
      await migration;
    } finally {
      if (this.fsrsMigrationPromise === migration) this.fsrsMigrationPromise = null;
    }
  }

  private async validateProject(projectId: string | null): Promise<void> {
    if (projectId && !(await this.persistence.getProject(projectId))) throw new Error("The linked project no longer exists.");
  }
}


function resumeState(card: ReviewCard): ReviewCardState {
  const state = card.fsrs?.state;
  if (state === 0) return "new";
  if (state === 1 || state === 3) return "learning";
  if (state === 2) return "review";
  if (card.repetitions > 0) return "review";
  if (card.lapses > 0) return "learning";
  return "new";
}

function requiredText(value: unknown, label: string, maxLength: number): string {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) throw new Error(label + ".");
  if (normalized.length > maxLength) throw new RangeError("Review card text is too long.");
  return normalized;
}
function normalizeOptionalText(value: unknown, maxLength: number): string | null {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  if (normalized.length > maxLength) throw new RangeError("Linked value is too long.");
  return normalized;
}
function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((tag) => String(tag).trim().slice(0, 40)).filter(Boolean))).slice(0, 20);
}
function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
