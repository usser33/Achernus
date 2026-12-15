import type { Task } from "../../core/models/entities.js";
export function validateTaskSchedule(startAt: number | null, dueAt: number | null, estimatedMinutes: number | null): void;
export function validateParentLink(childTaskId: string | null, parentId: string | null, projectId: string | null, tasks: Pick<Task, "id" | "parentId" | "projectId">[]): void;
export function validateDependencySelection(taskId: string, dependencyIds: string[], taskIds: Set<string>, existingEdges: Array<{ taskId: string; dependsOnTaskId: string }>): string[];
