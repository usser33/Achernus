/** Normalize records created by older Achernus versions before exposing them to the UI. */
export function normalizeTaskRecord(task) {
  const createdAt = finiteNumber(task.createdAt) ? task.createdAt
    : finiteNumber(task.updatedAt) ? task.updatedAt : 0;
  const updatedAt = finiteNumber(task.updatedAt) ? task.updatedAt : createdAt;
  const assigneeIds = Array.isArray(task.assigneeIds)
    ? Array.from(new Set(task.assigneeIds.filter((id) => typeof id === 'string' && id.length > 0)))
    : [];
  const customFields = isRecord(task.customFields) ? { ...task.customFields } : {};

  return {
    ...task,
    ...(typeof task.issueKey === 'string' && task.issueKey.trim() ? { issueKey: task.issueKey.trim().toUpperCase() } : {}),
    description: typeof task.description === 'string' ? task.description : '',
    status: typeof task.status === 'string' && task.status ? task.status : 'todo',
    priority: finiteNumber(task.priority) ? task.priority : 1,
    projectId: typeof task.projectId === 'string' ? task.projectId : null,
    parentId: typeof task.parentId === 'string' ? task.parentId : null,
    dueAt: finiteNumber(task.dueAt) ? task.dueAt : null,
    startAt: finiteNumber(task.startAt) ? task.startAt : null,
    completedAt: finiteNumber(task.completedAt) ? task.completedAt : null,
    estimatedMinutes: finiteNumber(task.estimatedMinutes) && task.estimatedMinutes >= 0 ? task.estimatedMinutes : null,
    actualMinutes: finiteNumber(task.actualMinutes) && task.actualMinutes >= 0 ? task.actualMinutes : 0,
    customFields,
    taskTypeId: typeof task.taskTypeId === 'string' ? task.taskTypeId : null,
    assigneeIds,
    order: finiteNumber(task.order) ? task.order : createdAt,
    createdAt,
    updatedAt,
    archivedAt: finiteNumber(task.archivedAt) ? task.archivedAt : null
  };
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
