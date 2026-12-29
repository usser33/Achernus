import type { ActivityRecord } from "../../core/models/entities";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";

export type ActivityEntityType = ActivityRecord["entityType"];

/** Writes a durable, local record of meaningful workspace mutations. Logging is best-effort:
 * a history write must never turn a successful task/project mutation into a reported failure. */
export class ActivityHistoryService {
  constructor(private readonly persistence: PersistenceAdapter) {}

  async record(
    entityType: ActivityEntityType,
    entityId: string,
    action: string,
    metadata: Record<string, unknown> = {}
  ): Promise<void> {
    const normalizedAction = action.trim();
    if (!normalizedAction || !entityId) return;
    const record: ActivityRecord = {
      id: createId(),
      entityType,
      entityId,
      action: normalizedAction,
      timestamp: Date.now(),
      metadata: normalizeMetadata(metadata)
    };
    try {
      await this.persistence.saveActivityRecord(record);
    } catch (error) {
      console.warn("Achernus: activity history could not be written", error);
    }
  }

  async list(limit = 1000): Promise<ActivityRecord[]> {
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(5000, Math.floor(limit))) : 1000;
    return this.persistence.listActivityRecords(safeLimit);
  }

  /** Returns only task status transitions for workspace completion analytics. */
  async listTaskStatusChanges(limit = 5000): Promise<ActivityRecord[]> {
    const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(5000, Math.floor(limit))) : 5000;
    return this.persistence.listTaskStatusChangeRecords(safeLimit);
  }
}

function isMetadataPrimitive(value: unknown): value is string | number | boolean | null {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function normalizeMetadata(value: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value).slice(0, 30)) {
    if (isMetadataPrimitive(entry)) {
      normalized[key] = typeof entry === "string" ? entry.slice(0, 500) : entry;
    } else if (Array.isArray(entry)) {
      normalized[key] = entry.slice(0, 30).map((item: unknown) => {
        if (isMetadataPrimitive(item)) return typeof item === "string" ? item.slice(0, 160) : item;
        return String(item).slice(0, 160);
      });
    }
  }
  return normalized;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
