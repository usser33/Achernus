import type { Task } from "../../core/models/entities.js";
export function normalizeTaskRecord(task: Partial<Task> & Pick<Task, "id" | "title">): Task;
