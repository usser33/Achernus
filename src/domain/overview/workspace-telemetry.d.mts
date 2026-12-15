import type { ActivityRecord, GlobalGoal, Project, ProjectGoal, ProjectMilestone, Task, TaskStatusDefinition, TimeEntry } from "../../core/models/entities";
export type WorkspaceTelemetryMode = "auto" | "expanded" | "compact" | "minimized";
export interface WorkspaceTelemetrySettings { mode: WorkspaceTelemetryMode; gaugesMinimized: boolean; weeklyGaugeMinimized: boolean; milestoneGaugeMinimized: boolean; }
export interface WorkspaceTelemetryDay { label: string; date: number; isPast: boolean; isToday: boolean; isFuture: boolean; completionCount: number; dueCount: number; }
export interface WorkspaceTelemetryMilestoneMarker { date: number; count: number; items: Array<ProjectMilestone & { projectName: string }>; }
export interface WorkspaceTelemetry {
  now: number; weekStart: number; weekEnd: number; weekLabel: string; weekOffset: number; weekProgress: number; actualWeekProgress: number;
  elapsedDays: number; dayRows: WorkspaceTelemetryDay[]; completedThisWeek: number; completedToday: number; averageTasksPerDay: number;
  scheduledTasks: number; completedScheduledTasks: number; weeklyDelivery: number | null;
  activeProjects: number; totalActiveProjects: number; completedMilestones: number; totalMilestones: number; milestoneProgress: number | null;
  nextMilestone: (ProjectMilestone & { projectName: string }) | null; nextMilestoneDays: number | null; milestoneMarkers: WorkspaceTelemetryMilestoneMarker[];
  globalGoalProgress: number | null; measurableGoalCount: number;
  pomodoro: { focusMinutes: number; completedSessions: number; sessions: number; treesGrown: number; todayFocusMinutes: number; todayCompletedSessions: number };
}
export function getLocalDayBounds(value: number): { start: number; end: number };
export function getLocalWeekBounds(now?: number, offset?: number): { start: number; end: number };
export function getLocalDateOrdinal(value: number): number;
export function formatTelemetryWeekLabel(start: number, end: number): string;
export function updateWorkspaceTelemetryClock(snapshot: WorkspaceTelemetry, timeEntries?: TimeEntry[], now?: number): WorkspaceTelemetry;
export function buildWorkspaceTelemetry(options?: {
  now?: number; weekOffset?: number; tasks?: Task[]; projects?: Project[]; projectGoals?: ProjectGoal[]; milestones?: ProjectMilestone[]; globalGoals?: GlobalGoal[];
  activityRecords?: ActivityRecord[]; timeEntries?: TimeEntry[]; completedStatusIds?: Set<string> | string[]; statuses?: TaskStatusDefinition[];
}): WorkspaceTelemetry;
