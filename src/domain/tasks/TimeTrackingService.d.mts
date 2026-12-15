import type { TimeEntry } from "../../core/models/entities";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import type { EventBus } from "../../core/events/EventBus";
import type { ActivityHistoryService } from "../activity/ActivityHistoryService";

export class TimeTrackingService {
  constructor(persistence: PersistenceAdapter, events: EventBus, clock?: () => number, idFactory?: () => string, activity?: ActivityHistoryService | null);
  listEntries(): Promise<TimeEntry[]>;
  getActiveEntry(): Promise<TimeEntry | null>;
  startTimer(taskId: string, note?: string): Promise<TimeEntry>;
  stopTimer(entryId?: string | null): Promise<TimeEntry>;
  startPomodoroTimer(taskId: string, durationMinutes?: number, note?: string): Promise<TimeEntry>;
  completePomodoroTimer(entryId: string): Promise<TimeEntry>;
  abandonPomodoroTimer(entryId: string): Promise<TimeEntry>;
  addManualEntry(input: { taskId: string; startedAt: number; endedAt: number; note?: string }): Promise<TimeEntry>;
  updateManualEntry(id: string, input: { taskId?: string; startedAt?: number; endedAt?: number; note?: string }): Promise<TimeEntry>;
  deleteEntry(id: string): Promise<void>;
  subscribe(listener: (event: unknown) => void): () => void;
}
