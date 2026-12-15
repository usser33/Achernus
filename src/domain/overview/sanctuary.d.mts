import type { ActivityRecord, GlobalGoal, Project, ProjectGoal, ProjectMilestone, Task, TaskStatusDefinition, TimeEntry } from "../../core/models/entities";
export interface SanctuaryNextItem {
  kind: "milestone" | "task";
  id: string;
  projectId?: string;
  title: string;
  projectName: string;
  dueAt: number;
  daysUntil: number;
  progress: number;
}
export interface SanctuarySnapshot {
  now: number;
  weekStart: number;
  weekEnd: number;
  weekLabel: string;
  completedTasks: number;
  remainingTasks: number;
  treesGrown: number;
  focusMinutes: number;
  focusStreakDays: number;
  weeklyScore: number;
  milestonesCompletedThisWeek: number;
  overdueTasks: number;
  nextItem: SanctuaryNextItem | null;
}
export function buildSanctuarySnapshot(options?: {
  now?: number; tasks?: Task[]; projects?: Project[]; milestones?: ProjectMilestone[];
  projectGoals?: ProjectGoal[]; globalGoals?: GlobalGoal[]; activityRecords?: ActivityRecord[];
  timeEntries?: TimeEntry[]; statuses?: TaskStatusDefinition[]; completedStatusIds?: Set<string> | string[];
}): SanctuarySnapshot;
