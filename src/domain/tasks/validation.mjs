/** Validate the persisted time model for a task. Timestamps are local-time-independent epoch values. */
export function validateTaskSchedule(startAt, dueAt, estimatedMinutes) {
  if (startAt !== null && !Number.isFinite(startAt)) {
    throw new TypeError('Task start date must be a valid timestamp.');
  }
  if (dueAt !== null && !Number.isFinite(dueAt)) {
    throw new TypeError('Task due date must be a valid timestamp.');
  }
  if (startAt !== null && dueAt !== null && dueAt < startAt) {
    throw new RangeError('Task due date cannot be earlier than its start date.');
  }
  if (estimatedMinutes !== null && (!Number.isFinite(estimatedMinutes) || estimatedMinutes < 0)) {
    throw new RangeError('Estimated minutes must be a finite, non-negative number.');
  }
}

/** Validate a task's parent link against existing tasks and their ancestor chain. */
export function validateParentLink(childTaskId, parentId, projectId, tasks) {
  if (parentId === null) return;
  if (parentId === childTaskId) throw new Error('A task cannot be its own parent.');

  const taskById = new Map(tasks.map((task) => [task.id, task]));
  const parent = taskById.get(parentId);
  if (!parent) throw new Error('The parent task no longer exists.');
  if (parent.projectId !== projectId) {
    throw new Error('A subtask must belong to the same project as its parent.');
  }

  const visited = new Set();
  let cursor = parent;
  while (cursor) {
    if (cursor.id === childTaskId) throw new Error('This parent would create a circular task hierarchy.');
    if (visited.has(cursor.id)) throw new Error('The existing task hierarchy contains a circular relationship.');
    visited.add(cursor.id);
    if (cursor.parentId === null) break;
    const next = taskById.get(cursor.parentId);
    if (!next) throw new Error('The existing task hierarchy contains a missing parent.');
    cursor = next;
  }
}

/** Normalize dependency IDs and reject missing nodes, self-links and cycles. */
export function validateDependencySelection(taskId, dependencyIds, taskIds, existingEdges) {
  const uniqueIds = Array.from(new Set(dependencyIds));
  if (uniqueIds.includes(taskId)) throw new Error('A task cannot depend on itself.');
  for (const dependencyId of uniqueIds) {
    if (!taskIds.has(dependencyId)) throw new Error('One of the selected dependency tasks no longer exists.');
  }

  const graph = new Map();
  for (const edge of existingEdges) {
    // The current task's old edges are replaced by this selection.
    if (edge.taskId === taskId) continue;
    const edges = graph.get(edge.taskId) ?? [];
    edges.push(edge.dependsOnTaskId);
    graph.set(edge.taskId, edges);
  }

  for (const dependencyId of uniqueIds) {
    if (pathExists(graph, dependencyId, taskId)) {
      throw new Error('This dependency would create a circular relationship.');
    }
  }
  return uniqueIds;
}

function pathExists(graph, from, target) {
  const visited = new Set();
  const stack = [from];
  while (stack.length) {
    const current = stack.pop();
    if (current === target) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    stack.push(...(graph.get(current) ?? []));
  }
  return false;
}
