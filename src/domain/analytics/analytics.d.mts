import type { Project, PriorityDefinition, Task, TaskStatusDefinition, TimeEntry } from "../../core/models/entities";
export type AnalyticsPeriod = "7d" | "30d" | "90d" | "all";
export interface AnalyticsReport {
  period: AnalyticsPeriod;
  periodLabel: string;
  rangeStart: number;
  rangeEnd: number;
  current: {
    activeTasks: number; completedTasks: number; createdTasks: number; overdueTasks: number;
    completionRate: number | null; trackedMinutes: number; dailyAverageMinutes: number;
    pomodoroMinutes: number; pomodoroSessions: number; pomodoroCompletedSessions: number;
    treesGrown: number; lifetimePomodoroMinutes: number;
    estimatedMinutes: number; trackedForEstimatedTasks: number; estimateVarianceMinutes: number;
    estimateAccuracy: number | null; completedCurrentTasks: number; visibleTasks: number;
  };
  previous: { createdTasks: number | null; completedTasks: number | null; trackedMinutes: number | null };
  trend: Array<{ key: string; label: string; start: number; end: number; created: number; completed: number; minutes: number; pomodoroMinutes: number }>;
  statusDistribution: Array<{ id: string; label: string; color: string; count: number }>;
  priorityDistribution: Array<{ level: number; label: string; color: string; count: number }>;
  projectRows: Array<{ id: string; name: string; color: string; minutes: number; taskCount: number; completed: number; progress: number }>;
  topTasks: Array<{ id: string; issueKey: string | null; title: string; projectName: string; minutes: number }>;
}
export function buildAnalyticsReport(options?: {
  tasks?: Task[]; projects?: Project[]; entries?: TimeEntry[]; statuses?: TaskStatusDefinition[];
  priorities?: PriorityDefinition[]; period?: AnalyticsPeriod; projectId?: string; now?: number;
}): AnalyticsReport;
export function resolvePeriod(period: AnalyticsPeriod, now?: number, earliestTimestamp?: number | null): { period: AnalyticsPeriod; start: number; end: number; label: string };
