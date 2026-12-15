import type { Task } from "../../core/models/entities.js";

export interface TaskActivityHeatmapCell {
  date: Date;
  dateKey: string;
  count: number;
  inRange: boolean;
  level: number;
}

export interface TaskActivityHeatmapMonth {
  label: string;
  weekIndex: number;
  dayOffset: number;
  dateKey: string;
}

export interface TaskActivityHeatmapModel {
  cells: TaskActivityHeatmapCell[];
  weeks: TaskActivityHeatmapCell[][];
  months: TaskActivityHeatmapMonth[];
  weekCount: number;
  taskCount: number;
  activeDays: number;
  maxDailyCount: number;
  validRange: boolean;
}

export function buildTaskActivityHeatmap(
  tasks: readonly Task[],
  startDate: Date,
  endDate: Date
): TaskActivityHeatmapModel;

export function localDateInput(value: Date | number | string): string;
export function startOfLocalDay(value: Date | number | string): Date;
export function localDateKey(date: Date): string;
export function intensityLevel(count: number): number;
