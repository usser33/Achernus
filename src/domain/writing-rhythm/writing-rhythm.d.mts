export interface WritingRhythmFileEntry {
  path: string;
  name: string;
  words: number;
  characters: number;
  edits: number;
  lastEditedAt: number;
}
export interface WritingRhythmDay {
  date: string;
  files: WritingRhythmFileEntry[];
}
export interface WritingRhythmData {
  settings: { dailyGoal: number; unit: "words" | "characters" };
  days: WritingRhythmDay[];
}
export interface WritingHeatmapCell {
  date: string;
  week: number;
  weekday: number;
  words: number;
  characters: number;
  edits: number;
  files: number;
  value: number;
  level: number;
  isToday: boolean;
  isFuture: boolean;
}
export const DEFAULT_WRITING_RHYTHM_SETTINGS: Readonly<{dailyGoal:number;unit:"words"}>;
export const WRITING_RHYTHM_RETENTION_DAYS: number;
export function normalizeWritingRhythmData(value: unknown): WritingRhythmData;
export function countMarkdownWords(content: string): number;
export function countMarkdownCharacters(content: string): number;
export function stripFrontmatter(content: string): string;
export function localDateKey(value?: Date | number | string): string;
export function recordWritingDelta(data: WritingRhythmData, input: {path:string;name?:string;date?:string;timestamp?:number;deltaWords?:number;deltaCharacters?:number}): WritingRhythmData;
export function renameWritingFile(data: WritingRhythmData, oldPath: string, newPath: string, newName?: string): WritingRhythmData;
export function getDailyWritingTotals(day: WritingRhythmDay | null | undefined): {words:number;characters:number;edits:number;files:number};
export function getWritingRhythmSummary(data: WritingRhythmData, now?: Date): {date:string;todayWords:number;todayCharacters:number;todayEdits:number;todayFiles:WritingRhythmFileEntry[];goal:number;unit:"words"|"characters";todayValue:number;percent:number;streak:number;weekWords:number};
export function calculateCurrentStreak(days: WritingRhythmDay[], goal: number, unit?: "words"|"characters", now?: Date): number;
export function buildWritingHeatmap(data: WritingRhythmData, now?: Date, weeks?: number): {cells:WritingHeatmapCell[];monthLabels:Array<{week:number;label:string}>;weeks:number};
