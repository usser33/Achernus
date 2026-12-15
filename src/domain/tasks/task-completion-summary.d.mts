import type { Task } from "../../core/models/entities.js";

export interface TaskCompletionSummary {
  total: number;
  completed: number;
  remaining: number;
  percentage: number;
}

export function getTaskCompletionSummary(
  tasks: readonly Pick<Task, "status" | "archivedAt">[],
  completedStatusIds: ReadonlySet<string>
): TaskCompletionSummary;
