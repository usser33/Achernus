export function getGoalProgress(goal) {
  if (goal?.status === "completed") return 100;
  const target = Number(goal?.targetValue);
  const current = Number(goal?.currentValue);
  if (!Number.isFinite(target) || target <= 0 || !Number.isFinite(current)) return 0;
  return clampPercent(Math.round((current / target) * 100));
}


export function getLinkedTaskProgress(tasks = [], statuses = []) {
  if (!tasks.length) return { total: 0, completed: 0, percent: 0 };
  const completedIds = new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id));
  const completed = tasks.filter((task) => completedIds.has(task.status)).length;
  return { total: tasks.length, completed, percent: clampPercent(Math.round((completed / tasks.length) * 100)) };
}

export function getMetricProgress(metric) {
  const target = Number(metric?.targetValue);
  const current = Number(metric?.value);
  if (!Number.isFinite(target) || target <= 0 || !Number.isFinite(current)) return null;
  return clampPercent(Math.round((current / target) * 100));
}

export function getMilestoneTiming(milestone, now = Date.now()) {
  if (milestone?.status === "completed") return "completed";
  if (milestone?.status === "cancelled") return "cancelled";
  if (milestone?.dueAt == null || !Number.isFinite(milestone.dueAt)) return "unscheduled";
  const today = startOfLocalDay(now);
  const due = startOfLocalDay(milestone.dueAt);
  if (due < today) return "overdue";
  if (due === today) return "due-today";
  return localCalendarDayIndex(due) - localCalendarDayIndex(today) <= 7 ? "due-soon" : "upcoming";
}

export function getMilestoneProgress(milestone, linkedTasks = [], statuses = []) {
  if (milestone?.status === "completed") return { percent: 100, source: "completed", completed: 1, total: 1, label: "Completed" };
  if ((milestone?.progressMode === "tasks" || milestone?.progressMode == null) && linkedTasks.length) {
    const result = getLinkedTaskProgress(linkedTasks, statuses);
    return { ...result, source: "tasks", label: `${result.completed}/${result.total} linked tasks complete` };
  }
  const raw = Number(milestone?.progress ?? 0);
  const percent = clampPercent(Math.round(Number.isFinite(raw) ? raw : 0));
  return { percent, source: "manual", completed: percent >= 100 ? 1 : 0, total: 1, label: `${percent}% manually tracked` };
}

export function getMilestoneTimelineRange(milestones = [], project = null) {
  const dates = milestones.flatMap((item) => [item.startAt, item.dueAt]).filter(Number.isFinite);
  const startAt = Number.isFinite(project?.startAt) ? project.startAt : dates.length ? Math.min(...dates) : Date.now();
  const endAt = Number.isFinite(project?.dueAt) ? project.dueAt : dates.length ? Math.max(...dates) : startAt + 86400000;
  return { startAt, endAt: Math.max(endAt, startAt + 86400000) };
}

export function getMilestoneTimelineSegment(milestone, range) {
  if (!range || !Number.isFinite(range.startAt) || !Number.isFinite(range.endAt)) return null;
  if (!Number.isFinite(milestone?.startAt) && !Number.isFinite(milestone?.dueAt)) return null;
  const start = Number.isFinite(milestone.startAt) ? milestone.startAt : (Number.isFinite(milestone.dueAt) ? milestone.dueAt : range.startAt);
  const end = Number.isFinite(milestone.dueAt) ? milestone.dueAt : start + 86400000;
  const span = Math.max(1, range.endAt - range.startAt);
  const left = clampPercent(((start - range.startAt) / span) * 100);
  const right = clampPercent(((end - range.startAt) / span) * 100);
  const width = Math.max(2, right - left);
  return { left: Math.min(98, left), width: Math.min(100 - Math.min(98, left), width) };
}

export function getTaskStatusBreakdown(tasks, statuses) {
  const total = tasks.length;
  return statuses.map((status) => {
    const count = tasks.filter((task) => task.status === status.id).length;
    return { id: status.id, label: status.label, color: status.color, count, percent: total ? Math.round(count / total * 100) : 0 };
  }).filter((item) => item.count > 0);
}

export function getMemberWorkload(member, tasks, statuses, now = Date.now()) {
  const assigned = tasks.filter((task) => (task.assigneeIds ?? []).includes(member.id));
  const completedIds = new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id));
  const completed = assigned.filter((task) => completedIds.has(task.status));
  const active = assigned.filter((task) => !completedIds.has(task.status) && task.status !== "cancelled");
  const estimatedMinutes = assigned.reduce((sum, task) => sum + (Number.isFinite(task.estimatedMinutes) ? Math.max(0, task.estimatedMinutes ?? 0) : 0), 0);
  const actualMinutes = assigned.reduce((sum, task) => sum + (Number.isFinite(task.actualMinutes) ? Math.max(0, task.actualMinutes ?? 0) : 0), 0);
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekStartDay = localCalendarDayIndex(weekStart.getTime());
  const weekEndDay = localCalendarDayIndex(weekEnd.getTime()) - 1;
  const weeklyEstimatedMinutes = active.reduce((sum, task) => {
    if (task.startAt == null && task.dueAt == null) return sum;
    const rawStart = task.startAt ?? task.dueAt;
    const rawEnd = task.dueAt ?? task.startAt;
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawEnd < rawStart) return sum;
    const taskStartDay = localCalendarDayIndex(rawStart);
    const taskEndDay = localCalendarDayIndex(rawEnd);
    const totalDays = Math.max(1, taskEndDay - taskStartDay + 1);
    const overlapStart = Math.max(taskStartDay, weekStartDay);
    const overlapEnd = Math.min(taskEndDay, weekEndDay);
    const overlapDays = Math.max(0, overlapEnd - overlapStart + 1);
    const estimate = Number.isFinite(task.estimatedMinutes) ? Math.max(0, task.estimatedMinutes ?? 0) : 0;
    return sum + estimate * (overlapDays / totalDays);
  }, 0);
  const capacityMinutes = Number.isFinite(member.weeklyCapacityHours) && (member.weeklyCapacityHours ?? 0) > 0 ? (member.weeklyCapacityHours ?? 0) * 60 : null;
  return {
    assignedCount: assigned.length,
    activeCount: active.length,
    completedCount: completed.length,
    estimatedMinutes,
    weeklyEstimatedMinutes,
    actualMinutes,
    capacityMinutes,
    capacityPercent: capacityMinutes ? Math.round((weeklyEstimatedMinutes / capacityMinutes) * 100) : null
  };
}

export function getMetricTrend(history = []) {
  const points = [...history].filter((point) => Number.isFinite(point.value) && Number.isFinite(point.recordedAt)).sort((a, b) => a.recordedAt - b.recordedAt);
  if (points.length < 2) return { direction: "neutral", delta: 0, percent: null, points };
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const delta = last - first;
  const percent = first === 0 ? null : Math.round((delta / Math.abs(first)) * 100);
  return { direction: delta > 0 ? "up" : delta < 0 ? "down" : "neutral", delta, percent, points };
}

export function getProjectTaskHealth(tasks, statuses, now = Date.now()) {
  const completedIds = new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id));
  const active = tasks.filter((task) => !completedIds.has(task.status) && task.status !== "cancelled");
  const overdue = active.filter((task) => task.dueAt !== null && task.dueAt < startOfLocalDay(now));
  const unassigned = active.filter((task) => !(task.assigneeIds ?? []).length);
  const completed = tasks.filter((task) => completedIds.has(task.status));
  const cancelled = tasks.filter((task) => task.status === "cancelled");
  return { total: tasks.length, active: active.length, completed: completed.length, cancelled: cancelled.length, overdue: overdue.length, unassigned: unassigned.length };
}

function startOfLocalDay(timestamp) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function clampPercent(value) {
  return Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
}

function localCalendarDayIndex(timestamp) {
  const date = new Date(timestamp);
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
