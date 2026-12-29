import type { TimeEntry } from "../../core/models/entities";
export type PomodoroStatus = "running" | "completed" | "abandoned";
export interface PomodoroEntryMetadata { durationMinutes: number; status: PomodoroStatus; userNote: string; }
export interface PomodoroSummary { sessionsInRange: number; completedSessionsInRange: number; focusMinutes: number; treesGrown: number; lifetimeFocusMinutes: number; }
export function createPomodoroEntryNote(durationMinutes: number, status?: PomodoroStatus, userNote?: string): string;
export function parsePomodoroEntryNote(note: string | null | undefined): PomodoroEntryMetadata | null;
export function updatePomodoroEntryStatus(note: string, status: PomodoroStatus): string;
export function getPomodoroUserNote(note: string | null | undefined): string;
export function getPomodoroEntryLabel(note: string | null | undefined): string;
export function summarizePomodoroEntries(entries: TimeEntry[], rangeStart?: number, rangeEnd?: number, now?: number): PomodoroSummary;

export interface PomodoroCountdownParts { days: number; hours: number; minutes: number; seconds: number; }
export function splitPomodoroCountdown(totalSeconds: number): PomodoroCountdownParts;
