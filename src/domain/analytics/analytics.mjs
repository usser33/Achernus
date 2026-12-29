import { getLocalDayBounds, getMinutesInRange } from "../tasks/time-tracking.mjs";
import { summarizePomodoroEntries } from "../time-tracking/pomodoro.mjs";

/** Build an analytics report from the workspace's current task, project and time-entry records. */
export function buildAnalyticsReport({ tasks = [], projects = [], entries = [], statuses = [], priorities = [], period = "30d", projectId = "all", now = Date.now() } = {}) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const safeProjects = Array.isArray(projects) ? projects : [];
  const safeEntries = Array.isArray(entries) ? entries : [];
  const safeStatuses = Array.isArray(statuses) ? statuses : [];
  const safePriorities = Array.isArray(priorities) ? priorities : [];
  const completedStatusIds = new Set(safeStatuses.filter((item) => item.isCompleted).map((item) => item.id));
  const todayStart = getLocalDayBounds(new Date(now)).start;
  const tomorrowDate = new Date(todayStart);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowStart = getLocalDayBounds(tomorrowDate).start;

  const scopeTasks = safeTasks.filter((task) => projectId === "all" || task.projectId === projectId);
  const visibleTasks = scopeTasks.filter((task) => task.archivedAt == null);
  const taskById = new Map(scopeTasks.map((task) => [task.id, task]));
  const scopeEntries = safeEntries.filter((entry) => taskById.has(entry.taskId));
  const activeTasks = visibleTasks.filter((task) => !completedStatusIds.has(task.status) && task.status !== "cancelled");
  const completedCurrentTasks = visibleTasks.filter((task) => completedStatusIds.has(task.status));
  const overdueTasks = activeTasks.filter((task) => Number.isFinite(task.dueAt) && task.dueAt < todayStart);

  const earliestTimestamp = minimumPositive([
    ...scopeTasks.map((task) => task.createdAt),
    ...scopeEntries.map((entry) => entry.startedAt)
  ]);
  const range = resolvePeriod(period, now, earliestTimestamp);
  const inRange = (timestamp) => Number.isFinite(timestamp) && timestamp >= range.start && timestamp < range.end;
  const createdInRange = scopeTasks.filter((task) => inRange(task.createdAt));
  const completedInRange = scopeTasks.filter((task) => inRange(task.completedAt));
  const timeTrackedMinutes = scopeEntries.reduce((sum, entry) => sum + getMinutesInRange(entry, range.start, range.end, now), 0);
  // Pomodoro sessions are ordinary TimeEntries, so their minutes are already included above.
  // This breakdown makes focus time and completed Forest trees visible without double-counting.
  const pomodoroSummary = summarizePomodoroEntries(scopeEntries, range.start, range.end, now);
  const previousRange = range.period === "all" ? null : previousLocalPeriod(range.period, range.start);
  const previousCreated = previousRange ? scopeTasks.filter((task) => task.createdAt >= previousRange.start && task.createdAt < previousRange.end).length : null;
  const previousCompleted = previousRange ? scopeTasks.filter((task) => task.completedAt >= previousRange.start && task.completedAt < previousRange.end).length : null;
  const previousTrackedMinutes = previousRange ? scopeEntries.reduce((sum, entry) => sum + getMinutesInRange(entry, previousRange.start, previousRange.end, now), 0) : null;

  const allTrackedByTask = new Map();
  for (const entry of scopeEntries) {
    const end = Number.isFinite(entry.endedAt) ? entry.endedAt : now;
    const minutes = Number.isFinite(entry.startedAt) && end > entry.startedAt ? (end - entry.startedAt) / 60000 : 0;
    allTrackedByTask.set(entry.taskId, (allTrackedByTask.get(entry.taskId) ?? 0) + minutes);
  }
  const estimatedTasks = visibleTasks.filter((task) => Number.isFinite(task.estimatedMinutes) && task.estimatedMinutes > 0);
  const estimatedMinutes = estimatedTasks.reduce((sum, task) => sum + task.estimatedMinutes, 0);
  const trackedForEstimatedTasks = estimatedTasks.reduce((sum, task) => sum + (allTrackedByTask.get(task.id) ?? 0), 0);
  const estimateVarianceMinutes = trackedForEstimatedTasks - estimatedMinutes;
  const estimateAccuracy = estimatedMinutes > 0 ? trackedForEstimatedTasks / estimatedMinutes * 100 : null;

  const buckets = buildTrendBuckets(period, range, now);
  const trend = buckets.map((bucket) => {
    const created = createdInRange.filter((task) => task.createdAt >= bucket.start && task.createdAt < bucket.end).length;
    const completed = completedInRange.filter((task) => task.completedAt >= bucket.start && task.completedAt < bucket.end).length;
    const clippedStart = Math.max(bucket.start, range.start);
    const clippedEnd = Math.min(bucket.end, range.end);
    const minutes = clippedEnd > clippedStart ? scopeEntries.reduce((sum, entry) => sum + getMinutesInRange(entry, clippedStart, clippedEnd, now), 0) : 0;
    const pomodoroMinutes = clippedEnd > clippedStart ? summarizePomodoroEntries(scopeEntries, clippedStart, clippedEnd, now).focusMinutes : 0;
    return { key: bucket.key, label: bucket.label, start: clippedStart, end: clippedEnd, created, completed, minutes, pomodoroMinutes };
  });

  const statusCounts = countBy(visibleTasks, (task) => task.status);
  const statusDistribution = [...statusCounts.entries()].map(([id, count]) => {
    const definition = safeStatuses.find((item) => item.id === id);
    return { id, label: definition?.label ?? id, color: definition?.color ?? "#78849a", count };
  }).sort((a, b) => b.count - a.count);

  const priorityCounts = countBy(visibleTasks, (task) => task.priority);
  const priorityDistribution = [...priorityCounts.entries()].map(([level, count]) => {
    const definition = safePriorities.find((item) => item.level === Number(level));
    return { level: Number(level), label: definition?.label ?? `Priority ${level}`, color: definition?.color ?? "#78849a", count };
  }).sort((a, b) => (safePriorities.find((item) => item.level === a.level)?.order ?? a.level) - (safePriorities.find((item) => item.level === b.level)?.order ?? b.level));

  const projectsById = new Map(safeProjects.map((project) => [project.id, project]));
  const tasksByProject = new Map();
  for (const task of visibleTasks) {
    const key = task.projectId ?? "__personal__";
    const rows = tasksByProject.get(key) ?? [];
    rows.push(task);
    tasksByProject.set(key, rows);
  }
  const trackedByProject = new Map();
  for (const entry of scopeEntries) {
    const task = taskById.get(entry.taskId);
    const key = task?.projectId ?? "__personal__";
    trackedByProject.set(key, (trackedByProject.get(key) ?? 0) + getMinutesInRange(entry, range.start, range.end, now));
  }
  const projectRows = [...trackedByProject.entries()].map(([id, minutes]) => {
    const project = id === "__personal__" ? null : projectsById.get(id);
    const projectTasks = tasksByProject.get(id) ?? [];
    const completed = projectTasks.filter((task) => completedStatusIds.has(task.status)).length;
    return { id, name: project?.name ?? "Personal / No project", color: project?.color ?? "#8190a8", minutes, taskCount: projectTasks.length, completed, progress: projectTasks.length ? completed / projectTasks.length * 100 : 0 };
  }).sort((a, b) => b.minutes - a.minutes);

  const trackedInRangeByTask = new Map();
  for (const entry of scopeEntries) {
    const minutes = getMinutesInRange(entry, range.start, range.end, now);
    trackedInRangeByTask.set(entry.taskId, (trackedInRangeByTask.get(entry.taskId) ?? 0) + minutes);
  }
  const topTasks = [...visibleTasks].map((task) => ({
    id: task.id,
    issueKey: task.issueKey ?? null,
    title: task.title,
    projectName: task.projectId ? (projectsById.get(task.projectId)?.name ?? "Unknown project") : "Personal",
    minutes: trackedInRangeByTask.get(task.id) ?? 0
  })).filter((item) => item.minutes > 0).sort((a, b) => b.minutes - a.minutes).slice(0, 8);

  const dayCount = countLocalDays(range.start, Math.min(range.end, tomorrowStart));
  const dailyAverageMinutes = dayCount > 0 ? timeTrackedMinutes / dayCount : 0;
  const completionRate = createdInRange.length > 0 ? completedInRange.length / createdInRange.length * 100 : null;

  return {
    period: range.period,
    periodLabel: range.label,
    rangeStart: range.start,
    rangeEnd: range.end,
    current: {
      activeTasks: activeTasks.length,
      completedTasks: completedInRange.length,
      createdTasks: createdInRange.length,
      overdueTasks: overdueTasks.length,
      completionRate,
      trackedMinutes: timeTrackedMinutes,
      pomodoroMinutes: pomodoroSummary.focusMinutes,
      pomodoroSessions: pomodoroSummary.sessionsInRange,
      pomodoroCompletedSessions: pomodoroSummary.completedSessionsInRange,
      treesGrown: pomodoroSummary.treesGrown,
      lifetimePomodoroMinutes: pomodoroSummary.lifetimeFocusMinutes,
      dailyAverageMinutes,
      estimatedMinutes,
      trackedForEstimatedTasks,
      estimateVarianceMinutes,
      estimateAccuracy,
      completedCurrentTasks: completedCurrentTasks.length,
      visibleTasks: visibleTasks.length
    },
    previous: { createdTasks: previousCreated, completedTasks: previousCompleted, trackedMinutes: previousTrackedMinutes },
    trend,
    statusDistribution,
    priorityDistribution,
    projectRows,
    topTasks
  };
}

export function resolvePeriod(period, now = Date.now(), earliestTimestamp = null) {
  const today = getLocalDayBounds(new Date(now)).start;
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const end = getLocalDayBounds(tomorrow).start;
  if (period === "all") {
    const fallback = new Date(now);
    fallback.setDate(fallback.getDate() - 29);
    const fallbackStart = getLocalDayBounds(fallback).start;
    const start = Number.isFinite(earliestTimestamp) ? getLocalDayBounds(new Date(earliestTimestamp)).start : fallbackStart;
    return { period, start, end, label: "All time" };
  }
  const days = period === "7d" ? 7 : period === "90d" ? 90 : 30;
  const startDate = new Date(today);
  startDate.setDate(startDate.getDate() - (days - 1));
  return { period: period === "7d" || period === "90d" ? period : "30d", start: getLocalDayBounds(startDate).start, end, label: `Last ${days} days` };
}

function buildTrendBuckets(period, range, now) {
  if (period === "90d") {
    const buckets = [];
    const first = new Date(range.start);
    first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    for (let index = 0; index < 14; index += 1) {
      const start = new Date(first);
      start.setDate(first.getDate() + index * 7);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      buckets.push({ key: start.toISOString().slice(0, 10), label: new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(start), start: start.getTime(), end: end.getTime() });
    }
    return buckets;
  }
  if (period === "all") {
    const buckets = [];
    const currentNow = new Date(now);
    const current = new Date(currentNow.getFullYear(), currentNow.getMonth() - 11, 1);
    for (let index = 0; index < 12; index += 1) {
      const start = new Date(current.getFullYear(), current.getMonth() + index, 1);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
      buckets.push({ key: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`, label: new Intl.DateTimeFormat(undefined, { month: "short" }).format(start), start: start.getTime(), end: end.getTime() });
    }
    return buckets;
  }
  const buckets = [];
  const cursor = new Date(range.start);
  while (cursor.getTime() < range.end) {
    const start = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    buckets.push({ key: start.toISOString().slice(0, 10), label: new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric" }).format(start), start: start.getTime(), end: end.getTime() });
    cursor.setDate(cursor.getDate() + 1);
  }
  return buckets;
}

function previousLocalPeriod(period, currentStart) {
  const startDate = new Date(currentStart);
  const days = period === "7d" ? 7 : period === "90d" ? 90 : 30;
  startDate.setDate(startDate.getDate() - days);
  return { start: getLocalDayBounds(startDate).start, end: currentStart };
}

function countBy(items, getKey) {
  const counts = new Map();
  for (const item of items) {
    const key = String(getKey(item));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function countLocalDays(start, end) {
  if (end <= start) return 0;
  let count = 0;
  const cursor = new Date(start);
  while (cursor.getTime() < end) {
    count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

function minimumPositive(values) {
  const candidates = values.filter((value) => Number.isFinite(value) && value > 0);
  return candidates.length ? Math.min(...candidates) : null;
}
