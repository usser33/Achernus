export function calculateDurationMinutes(startedAt: number, endedAt: number): number;
export function validateTimeRange(startedAt: number, endedAt: number): true;
export function findTimeEntryOverlap(entries: import("../../core/models/entities").TimeEntry[], startedAt: number, endedAt: number, excludeId?: string | null, now?: number): import("../../core/models/entities").TimeEntry | null;
export function getMinutesInRange(entry: import("../../core/models/entities").TimeEntry, rangeStart: number, rangeEnd: number, now?: number): number;
export function getLocalDayBounds(date: Date): { start: number; end: number };
export function getWeekStart(date: Date): Date;
export function formatDuration(totalMinutes: number): string;
export function formatMinutes(totalMinutes: number): string;
export function summarizeEntries(entries: import("../../core/models/entities").TimeEntry[], rangeStart: number, rangeEnd: number, now?: number): number;
