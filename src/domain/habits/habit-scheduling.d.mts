export type HabitIsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type HabitScheduleRule =
  | { kind: "daily" }
  | { kind: "weekly-days"; weekdays: HabitIsoWeekday[] }
  | { kind: "weekly-target"; timesPerWeek: number; eligibleWeekdays?: HabitIsoWeekday[] }
  | { kind: "interval"; every: number; unit: "days" | "weeks"; anchorDate: string }
  | { kind: "monthly-days"; daysOfMonth: number[]; missingDayPolicy?: "skip" | "last-day" };
export interface HabitScheduleRevision {
  id: string; habitId: string; effectiveFrom: string; rule: HabitScheduleRule;
  timeZone?: string; weekStartsOn?: HabitIsoWeekday; state?: "active" | "paused"; createdAt?: number;
}
export interface HabitException {
  id: string; habitId: string; startDate: string; endDate: string;
  kind: "rest" | "excused" | "skipped"; note?: string; createdAt?: number;
}
export interface DailyHabitOccurrence {
  id: string; habitId: string; localDate: string; scheduleRevisionId: string;
  ruleKind: Exclude<HabitScheduleRule["kind"], "weekly-target">;
  state: "scheduled" | "rest" | "excused" | "skipped"; eligible: boolean;
}
export interface WeeklyHabitTarget {
  id: string; habitId: string; scheduleRevisionId: string; periodStart: string; periodEnd: string;
  targetCount: number; eligibleWeekdays: HabitIsoWeekday[]; eligibleDates: string[];
  state: "active" | "rest" | "excused" | "skipped";
}
export interface HabitScheduleProjection {
  habitId: string; range: { startDate: string; endDate: string };
  dailyOccurrences: DailyHabitOccurrence[]; weeklyTargets: WeeklyHabitTarget[];
}
export const HABIT_MAX_PROJECTION_DAYS: number;
export const HABIT_ISO_WEEKDAYS: readonly HabitIsoWeekday[];
export function isValidHabitDateKey(value: unknown): value is string;
export function addHabitDateDays(dateKey: string, amount: number): string;
export function getHabitIsoWeekday(dateKey: string): HabitIsoWeekday;
export function getHabitWeekStart(dateKey: string, weekStartsOn?: HabitIsoWeekday): string;
export function normalizeHabitScheduleRule(value: unknown): HabitScheduleRule;
export function normalizeHabitScheduleRevision(value: unknown): Required<HabitScheduleRevision>;
export function normalizeHabitException(value: unknown): Required<HabitException>;
export function normalizeHabitScheduleRevisions(values: unknown[]): Array<Required<HabitScheduleRevision>>;
export function normalizeHabitExceptions(values: unknown[], habitId?: string): Array<Required<HabitException>>;
export function matchesDailyHabitSchedule(rule: HabitScheduleRule, dateKey: string): boolean;
export function projectHabitSchedule(input: {
  habitId: string; revisions: HabitScheduleRevision[]; startDate: string; endDate: string; exceptions?: HabitException[];
}): HabitScheduleProjection;
