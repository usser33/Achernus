import type { PriorityDefinition, Project, Task, TaskStatusDefinition, TimeEntry } from "../../core/models/entities";

export type TimeTrackingDashboardPeriod = "week" | "month" | "season" | "year" | "all";

export interface TimeTrackingRange {
  period: TimeTrackingDashboardPeriod;
  label: string;
  start: number;
  end: number;
  effectiveEnd: number;
  elapsedDays: number;
  previousStart: number | null;
  previousEnd: number | null;
  canNavigate: boolean;
}

export interface TimeTrackingBucket {
  key: string;
  start: number;
  end: number;
  label: string;
  title: string;
  minutes: number;
}

export interface TimeTrackingDashboardReport extends TimeTrackingRange {
  trackedMinutes: number;
  previousTrackedMinutes: number | null;
  activeDays: number;
  daysInRange: number;
  dailyAverageMinutes: number;
  currentStreak: number;
  longestStreak: number;
  openTasks: Task[];
  doneTasks: Task[];
  doneBefore: number | null;
  overdueTasks: Task[];
  needsAttention: Task[];
  statusDistribution: Array<{ id: string; label: string; color: string; count: number }>;
  priorityDistribution: Array<{ level: number; label: string; color: string; count: number; order: number }>;
  projectRows: Array<{ id: string; name: string; color: string; minutes: number }>;
  topTasks: Array<{ id: string; issueKey: string | null; title: string; projectName: string; minutes: number; projectId: string | null }>;
  dayBuckets: TimeTrackingBucket[];
  entriesInRange: Array<TimeEntry & { minutesInRange: number }>;
  recentEntries: Array<TimeEntry & { minutesInRange: number }>;
  tasksInScope: number;
}

export function resolveTimeTrackingRange(
  period?: TimeTrackingDashboardPeriod,
  anchor?: number,
  entries?: TimeEntry[],
  tasks?: Task[],
  now?: number
): TimeTrackingRange;

export function buildTimeTrackingDashboard(options?: {
  tasks?: Task[];
  projects?: Project[];
  entries?: TimeEntry[];
  statuses?: TaskStatusDefinition[];
  priorities?: PriorityDefinition[];
  period?: TimeTrackingDashboardPeriod;
  anchor?: number;
  projectId?: string;
  now?: number;
}): TimeTrackingDashboardReport;

export function shiftTimeTrackingAnchor(anchor: number, period: TimeTrackingDashboardPeriod, direction: -1 | 1): number;
export function formatTrackingDelta(current: number, previous: number | null): string;
