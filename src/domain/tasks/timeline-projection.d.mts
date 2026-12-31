export type TimelineProjectionKind = "timed" | "all-day" | "deadline";
export type TimelineDurationSource = "scheduled" | "estimated" | "point" | "date-range";

export interface TimelineTaskRecord {
  id: string;
  startAt: number | null;
  dueAt: number | null;
  estimatedMinutes: number | null;
  order?: number;
  /** Optional local YYYY-MM-DD exclusive end date for multi-day all-day tasks. */
  allDayEndDateExclusive?: string | null;
}

export interface TimelineVisibleRange {
  startAt: number;
  endAt: number;
}

export interface TimelineItemProjection<TTask extends TimelineTaskRecord = TimelineTaskRecord> {
  sourceTaskId: string;
  kind: TimelineProjectionKind;
  task: TTask;
  startAt: number | null;
  endAt: number | null;
  /** Layout-only end. May be derived from estimatedMinutes; never persisted. */
  visualEndAt: number | null;
  durationSource: TimelineDurationSource;
  startDate?: string;
  endDateExclusive?: string;
  visibleStartDate?: string;
  visibleEndDateExclusive?: string;
  continuesBefore: boolean;
  continuesAfter: boolean;
  visibleStartAt: number;
  visibleEndAt: number;
  warnings: string[];
}

export interface DailyTimelineSegment {
  startAt: number;
  endAt: number;
}

export interface DailyTimelineWindow {
  selectedDateKey: string;
  previousNight: DailyTimelineSegment;
  day: DailyTimelineSegment;
  nextNight: DailyTimelineSegment;
  startAt: number;
  endAt: number;
}

export interface DailyTimelineWindowOptions {
  /** Local minute-of-day; default 1320 (22:00). */
  nightStartMinutes?: number;
  /** Local minute-of-day; default 360 (06:00). */
  nightEndMinutes?: number;
}

export function toLocalDateKey(timestamp: number): string;
export function addLocalCalendarDays(dateKey: string, amount: number): string;
export function classifyTaskTemporalKind(task: TimelineTaskRecord): "timed" | "all-day" | "deadline" | "unscheduled";
export function projectTaskToTimeline<TTask extends TimelineTaskRecord>(task: TTask, range: TimelineVisibleRange): TimelineItemProjection<TTask> | null;
export function projectTasksToTimeline<TTask extends TimelineTaskRecord>(tasks: TTask[], range: TimelineVisibleRange): TimelineItemProjection<TTask>[];
export function createDailyTimelineWindow(selectedDate: Date, options?: DailyTimelineWindowOptions): DailyTimelineWindow;
