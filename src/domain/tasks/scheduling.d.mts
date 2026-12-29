import type { Task, RecurrenceRule } from "../../core/models/entities.js";

export type ScheduleTaskFields = Pick<Task, "startAt" | "dueAt" | "estimatedMinutes">;
export interface SchedulePatch { startAt: number | null; dueAt: number | null; }
export interface ScheduleOptions { hour?: number; allDay?: boolean; defaultDurationMinutes?: number; }
export function startOfLocalDay(date: Date): Date;
export function shiftCalendarCursor(cursor: Date, mode: "month" | "week" | "day", direction: -1 | 1): Date;
export function getSchedulePatchForDate(task: ScheduleTaskFields, day: Date, options?: ScheduleOptions): SchedulePatch;
export function taskOccursOnDay(task: ScheduleTaskFields, day: Date): boolean;
export function taskTimestampOnDay(task: ScheduleTaskFields, day: Date): number | null;
export function taskHourOnDay(task: ScheduleTaskFields, day: Date): number | null;
export function shiftTimestampToCalendarDay(timestamp: number, anchorDate: Date, targetDay: Date): number;
export function nextOccurrence(timestamp: number, frequency: RecurrenceRule["frequency"], interval: number, anchorDay?: number, anchorMonth?: number): number;
export function isWithinRecurrenceEndDate(nextAt: number, endsAt: number | null): boolean;
