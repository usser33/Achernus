export type GanttScale = 'day' | 'week' | 'month';
export type GanttResizeEdge = 'start' | 'end';
export interface GanttTaskRange { startAt: number; endAt: number; durationDays: number; }
export interface GanttBarBounds { left: number; span: number; clippedStart: boolean; clippedEnd: boolean; }
export interface GanttWindow { startAt: number; endAt: number; dayCount: number; days: Date[]; }
export function startOfLocalDay(value: number | Date): Date;
export function calendarDayOrdinal(value: number | Date): number;
export function differenceInCalendarDays(from: number | Date, to: number | Date): number;
export function shiftLocalDate(timestamp: number, days: number): number;
export function getTaskGanttRange(task: { startAt: number | null; dueAt: number | null }): GanttTaskRange | null;
export function getGanttBarBounds(task: { startAt: number | null; dueAt: number | null }, rangeStart: number | Date, dayCount: number): GanttBarBounds | null;
export function getGanttWindow(cursor: number | Date, scale?: GanttScale): GanttWindow;
export function shiftGanttTask(task: { startAt: number | null; dueAt: number | null }, deltaDays: number): { startAt: number | null; dueAt: number | null } | Record<string, never>;
export function resizeGanttTask(task: { startAt: number | null; dueAt: number | null }, edge: GanttResizeEdge, deltaDays: number): { startAt: number | null; dueAt: number | null } | Record<string, never>;
export function placeUnscheduledTask(task: { startAt: number | null; dueAt: number | null }, targetDate: number | Date): { startAt: null; dueAt: number };
export function shiftGanttCursor(cursor: number | Date, scale: GanttScale, direction: -1 | 1): Date;
