/**
 * Summarize task completion for the persistent workspace sidebar widget.
 * Only archived tasks are excluded; cancelled tasks remain in the total but
 * count as incomplete, matching the literal completed / total ratio.
 */
export function getTaskCompletionSummary(tasks, completedStatusIds) {
  let total = 0;
  let completed = 0;

  for (const task of tasks) {
    if (!task || task.archivedAt !== null) continue;
    total += 1;
    if (completedStatusIds.has(task.status)) completed += 1;
  }

  return {
    total,
    completed,
    remaining: total - completed,
    percentage: total === 0 ? 0 : Math.round((completed / total) * 100)
  };
}
