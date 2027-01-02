import type { GlobalGoal, Task, TaskStatusDefinition } from '../../core/models/entities';
interface GoalDashboardItemBase {
  id: string; key: string; title: string; description: string;
  status: 'active' | 'completed' | 'on-hold'; priority: 'low' | 'normal' | 'high' | 'critical';
  category: string; owner: string; dueAt: number | null; createdAt: number; updatedAt: number;
  progress: { percent: number; source: string; completed: number; total: number; label: string };
  projects: Array<{ id: string; name: string }>; linkedTaskIds: string[];
}
export type GoalDashboardItem = GoalDashboardItemBase & (
  | { source: 'global'; record: GlobalGoal }
  | { source: 'project'; record: import('../../core/models/entities').ProjectGoal }
);
export interface GlobalGoalsDashboard {
  total: number; active: number; completed: number; onHold: number; overdue: number; dueSoon: number;
  averageProgress: number; completionRate: number;
  priorityBreakdown: Array<{ priority: string; count: number }>;
  statusBreakdown: Array<{ status: string; count: number }>;
  byProject: Array<{ id: string; name: string; count: number; completed: number; progressTotal: number; averageProgress: number }>;
  upcoming: GoalDashboardItem[]; atRisk: GoalDashboardItem[]; recent: GoalDashboardItem[]; dueSoonRows: GoalDashboardItem[];
}
export function normalizeGlobalGoal(value: Partial<GlobalGoal> & { title: string }, now?: number): GlobalGoal;
export function getGlobalGoalProgress(goal: GlobalGoal, options?: { projectGoals?: Array<{ progress?: { percent: number }; percent?: number }>; linkedTasks?: Task[]; statuses?: TaskStatusDefinition[] }): { percent: number; source: string; completed: number; total: number; label: string };
export function buildGlobalGoalsDashboard(goals?: GoalDashboardItem[], now?: number): GlobalGoalsDashboard;
export function filterAndSortGlobalGoals(goals: GoalDashboardItem[], options?: { query?: string; status?: string; priority?: string; projectId?: string; source?: string; sort?: string }): GoalDashboardItem[];
