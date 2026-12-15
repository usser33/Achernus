import type { Task } from "../../core/models/entities";
export interface AuraWeekDay {
  label: string;
  date: number;
  elapsed: boolean;
  isToday: boolean;
  completedCount: number;
}
export interface AuraMetrics {
  dateLabel: string;
  auraTotal: number;
  auraToday: number;
  auraLevel: number;
  auraLevelProgress: number;
  completedTaskCount: number;
  todayTasksCount: number;
  todayTasksCompletedCount: number;
  todayTasksPendingCount: number;
  visibleTodayTasks: Task[];
  todayTasksOverflow: number;
  weekDays: AuraWeekDay[];
  weekElapsedDays: number;
  monthProgress: number;
  yearProgress: number;
  daysInMonth: number;
  dayOfMonth: number;
  dayOfYear: number;
  yearDays: number;
}
export function buildAuraMetrics(options?: {
  tasks?: Task[];
  completedStatusIds?: Set<string> | string[];
  now?: number;
  maxVisibleToday?: number;
}): AuraMetrics;
