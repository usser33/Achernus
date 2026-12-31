import type { HabitEntry, HabitTrackingConfig, HabitTrackingRevision } from "../../core/models/entities";

export function normalizeHabitTrackingConfig(value: unknown): HabitTrackingConfig;
export function normalizeHabitTrackingRevisions(values: unknown[], habitId?: string): HabitTrackingRevision[];
export function resolveHabitTrackingRevision(
  revisions: HabitTrackingRevision[],
  habitId: string,
  localDate: string
): HabitTrackingRevision;
export function validateHabitEntryAgainstTracking(
  entry: Pick<HabitEntry, "habitId" | "localDate" | "trackingRevisionId" | "recordedAt" | "value" | "source" | "sourceId">,
  revisions: HabitTrackingRevision[]
): HabitTrackingRevision;
