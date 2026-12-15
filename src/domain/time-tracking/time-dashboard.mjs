import { getLocalDayBounds, getMinutesInRange, formatMinutes } from "../tasks/time-tracking.mjs";

const DAY_MS = 86400000;
const CLOSED_STATUS = /cancel|closed|archiv|abandon|quite/i;
const BACKLOG_STATUS = /backlog/i;

/** Resolve a local-calendar range. `anchor` is a local date represented as epoch ms. */
export function resolveTimeTrackingRange(period = "month", anchor = Date.now(), entries = [], tasks = [], now = Date.now()) {
  const anchorDate = new Date(anchor);
  const year = anchorDate.getFullYear();
  const month = anchorDate.getMonth();
  const dayStart = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  let startDate;
  let endDate;
  let label;

  if (period === "week") {
    const mondayOffset = (anchorDate.getDay() + 6) % 7;
    startDate = new Date(year, month, anchorDate.getDate() - mondayOffset);
    endDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 7);
    label = `${formatDate(startDate)} – ${formatDate(new Date(endDate.getTime() - 1))}`;
  } else if (period === "season") {
    const firstMonth = Math.floor(month / 3) * 3;
    startDate = new Date(year, firstMonth, 1);
    endDate = new Date(year, firstMonth + 3, 1);
    label = `Q${Math.floor(firstMonth / 3) + 1} ${year}`;
  } else if (period === "year") {
    startDate = new Date(year, 0, 1);
    endDate = new Date(year + 1, 0, 1);
    label = String(year);
  } else if (period === "all") {
    const earliest = minimumTimestamp([
      ...entries.map((entry) => entry.startedAt),
      ...tasks.map((task) => task.createdAt)
    ]);
    if (earliest === null) startDate = new Date(year, month, 1);
    else {
      const date = new Date(earliest);
      startDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    }
    endDate = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate() + 1);
    label = "All time";
  } else {
    period = "month";
    startDate = new Date(year, month, 1);
    endDate = new Date(year, month + 1, 1);
    label = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(startDate);
  }

  const start = dayStart(startDate);
  const end = dayStart(endDate);
  const today = dayStart(new Date(now));
  const tomorrow = dayStart(new Date(today + DAY_MS));
  const effectiveEnd = start > today ? start : Math.min(end, tomorrow);
  const elapsedDays = Math.max(0, localDayCount(start, effectiveEnd));
  const previousStart = period === "all" || elapsedDays === 0 ? null : addLocalDays(start, -elapsedDays);
  const previousEnd = previousStart === null ? null : start;

  return {
    period,
    label,
    start,
    end,
    effectiveEnd,
    elapsedDays,
    previousStart,
    previousEnd,
    canNavigate: period !== "all"
  };
}

/**
 * Build the time-tracking dashboard from the plugin's canonical task and
 * TimeEntry records. Entries are clipped to the selected range; running
 * entries stop at `now` and are never counted beyond the present.
 */
export function buildTimeTrackingDashboard({
  tasks = [], projects = [], entries = [], statuses = [], priorities = [],
  period = "month", anchor = Date.now(), projectId = "all", now = Date.now()
} = {}) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const safeProjects = Array.isArray(projects) ? projects : [];
  const safeEntries = Array.isArray(entries) ? entries : [];
  const safeStatuses = Array.isArray(statuses) ? statuses : [];
  const safePriorities = Array.isArray(priorities) ? priorities : [];

  const taskById = new Map(safeTasks.map((task) => [task.id, task]));
  const projectById = new Map(safeProjects.map((project) => [project.id, project]));
  const scopedTasks = safeTasks.filter((task) => projectId === "all" || task.projectId === projectId);
  const visibleTasks = scopedTasks.filter((task) => task.archivedAt == null);
  const scopedTaskIds = new Set(scopedTasks.map((task) => task.id));
  const scopedEntries = safeEntries.filter((entry) => {
    if (!scopedTaskIds.has(entry.taskId)) return false;
    return Number.isFinite(entry.startedAt);
  });

  const range = resolveTimeTrackingRange(period, anchor, scopedEntries, scopedTasks, now);
  const entriesInRange = scopedEntries
    .map((entry) => ({ ...entry, minutesInRange: getMinutesInRange(entry, range.start, range.effectiveEnd, now) }))
    .filter((entry) => entry.minutesInRange > 0)
    .sort((a, b) => b.startedAt - a.startedAt);

  const trackedMinutes = round2(entriesInRange.reduce((sum, entry) => sum + entry.minutesInRange, 0));
  const previousTrackedMinutes = range.previousStart === null ? null : round2(scopedEntries.reduce(
    (sum, entry) => sum + getMinutesInRange(entry, range.previousStart, range.previousEnd, now), 0
  ));

  const activeDateKeys = collectActiveDateKeys(scopedEntries, range.start, range.effectiveEnd, now);
  const activeDays = activeDateKeys.size;
  const dailyAverageMinutes = activeDays ? trackedMinutes / activeDays : 0;
  const allActivityDateKeys = collectActiveDateKeys(scopedEntries, null, dayStart(new Date(now)) + 86400000, now);
  const streak = calculateStreak(allActivityDateKeys, now);

  const completedStatusIds = new Set(safeStatuses.filter((status) => status.isCompleted).map((status) => status.id));
  const isCompleted = (task) => completedStatusIds.has(task.status) || Number.isFinite(task.completedAt);
  const isOpen = (task) => task.archivedAt == null && !isCompleted(task) && !CLOSED_STATUS.test(String(task.status ?? "")) && !BACKLOG_STATUS.test(String(task.status ?? ""));
  const openTasks = visibleTasks.filter(isOpen);
  const todayStart = dayStart(new Date(now));
  const overdueTasks = openTasks.filter((task) => Number.isFinite(task.dueAt) && task.dueAt < todayStart)
    .sort((a, b) => a.dueAt - b.dueAt);
  const soonEnd = addLocalDays(todayStart, 7);
  const needsAttention = openTasks.filter((task) => Number.isFinite(task.dueAt) && task.dueAt < soonEnd)
    .sort((a, b) => a.dueAt - b.dueAt);
  const doneTasks = scopedTasks.filter((task) => {
    const completedAt = Number.isFinite(task.completedAt) ? task.completedAt : null;
    return completedAt !== null && completedAt >= range.start && completedAt < range.effectiveEnd;
  }).sort((a, b) => b.completedAt - a.completedAt);

  const statusCounts = countBy(visibleTasks, (task) => task.status || "unknown");
  const statusDistribution = [...statusCounts.entries()].map(([id, count]) => {
    const definition = safeStatuses.find((item) => item.id === id);
    return { id, label: definition?.label ?? id, color: definition?.color ?? "#78849a", count };
  }).sort((a, b) => (safeStatuses.find((item) => item.id === a.id)?.order ?? 999) - (safeStatuses.find((item) => item.id === b.id)?.order ?? 999));

  const priorityDistribution = safePriorities.map((priority) => ({
    level: priority.level,
    label: priority.label,
    color: priority.color,
    order: priority.order,
    count: openTasks.filter((task) => task.priority === priority.level).length
  })).filter((item) => item.count > 0 || safePriorities.length <= 4)
    .sort((a, b) => a.order - b.order);

  const minutesByTask = new Map();
  const minutesByProject = new Map();
  for (const entry of entriesInRange) {
    const task = taskById.get(entry.taskId);
    const taskKey = task?.id ?? `deleted:${entry.taskId}`;
    const existing = minutesByTask.get(taskKey) ?? { id: taskKey, issueKey: task?.issueKey ?? null, title: task?.title ?? "Deleted task", projectId: task?.projectId ?? null, minutes: 0 };
    existing.minutes += entry.minutesInRange;
    minutesByTask.set(taskKey, existing);

    const key = task?.projectId ?? "__personal__";
    minutesByProject.set(key, (minutesByProject.get(key) ?? 0) + entry.minutesInRange);
  }

  const projectRows = [...minutesByProject.entries()].map(([id, minutes]) => {
    const project = id === "__personal__" ? null : projectById.get(id);
    return {
      id,
      name: project?.name ?? (id === "__personal__" ? "Personal / No project" : "Archived / missing project"),
      color: project?.color ?? "#8190a8",
      minutes: round2(minutes)
    };
  }).sort((a, b) => b.minutes - a.minutes);

  const topTasks = [...minutesByTask.values()].map((item) => ({
    ...item,
    projectName: item.projectId ? projectById.get(item.projectId)?.name ?? "Archived project" : "Personal / No project",
    minutes: round2(item.minutes)
  })).sort((a, b) => b.minutes - a.minutes).slice(0, 8);

  const dayBuckets = buildTimeBuckets(range.start, range.effectiveEnd, period, scopedEntries, now);
  const recentEntries = entriesInRange.slice(0, 10);
  const daysInRange = Math.max(0, localDayCount(range.start, range.effectiveEnd));
  const doneBefore = range.previousStart === null ? null : scopedTasks.filter((task) =>
    Number.isFinite(task.completedAt) && task.completedAt >= range.previousStart && task.completedAt < range.previousEnd
  ).length;

  return {
    ...range,
    trackedMinutes,
    previousTrackedMinutes,
    activeDays,
    daysInRange,
    dailyAverageMinutes,
    currentStreak: streak.current,
    longestStreak: streak.longest,
    openTasks,
    doneTasks,
    doneBefore,
    overdueTasks,
    needsAttention: needsAttention.slice(0, 10),
    statusDistribution,
    priorityDistribution,
    projectRows,
    topTasks,
    dayBuckets,
    entriesInRange,
    recentEntries,
    tasksInScope: visibleTasks.length
  };
}

export function shiftTimeTrackingAnchor(anchor, period, direction) {
  const date = new Date(anchor);
  const day = date.getDate();
  let next;
  if (period === "week") next = new Date(date.getFullYear(), date.getMonth(), day + direction * 7);
  else if (period === "season") next = new Date(date.getFullYear(), date.getMonth() + direction * 3, 1);
  else if (period === "year") next = new Date(date.getFullYear() + direction, date.getMonth(), 1);
  else next = new Date(date.getFullYear(), date.getMonth() + direction, 1);
  return next.getTime();
}

export function formatTrackingDelta(current, previous) {
  if (previous === null) return "All-time period";
  if (previous === 0) return current > 0 ? `+${formatMinutes(current)} vs previous period` : "No change vs previous period";
  const delta = Math.round(((current - previous) / previous) * 100);
  return `${delta > 0 ? "↑" : delta < 0 ? "↓" : "→"} ${Math.abs(delta)}% vs previous period`;
}

function buildTimeBuckets(start, end, period, entries, now) {
  if (end <= start) return [];
  const days = localDayCount(start, end);
  const mode = period === "all" && days > 800 ? "year" : period === "year" || days > 180 ? "month" : period === "season" || days > 45 ? "week" : "day";
  const buckets = [];
  if (mode === "day") {
    for (let cursor = start; cursor < end; cursor = addLocalDays(cursor, 1)) {
      buckets.push(makeBucket(cursor, addLocalDays(cursor, 1), entries, now, "day"));
    }
  } else if (mode === "week") {
    const first = new Date(start);
    const offset = (first.getDay() + 6) % 7;
    let cursor = addLocalDays(start, -offset);
    while (cursor < end) {
      const next = addLocalDays(cursor, 7);
      buckets.push(makeBucket(Math.max(cursor, start), Math.min(next, end), entries, now, "week", cursor));
      cursor = next;
    }
  } else {
    const d = new Date(start);
    let cursor = mode === "year"
      ? new Date(d.getFullYear(), 0, 1).getTime()
      : new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    while (cursor < end) {
      const date = new Date(cursor);
      const next = mode === "year"
        ? new Date(date.getFullYear() + 1, 0, 1).getTime()
        : new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
      buckets.push(makeBucket(Math.max(cursor, start), Math.min(next, end), entries, now, mode, cursor));
      cursor = next;
    }
  }
  return buckets;
}

function makeBucket(start, end, entries, now, mode, labelAnchor = start) {
  const minutes = round2(entries.reduce((sum, entry) => sum + getMinutesInRange(entry, start, end, now), 0));
  const date = new Date(labelAnchor);
  let label;
  if (mode === "day") label = new Intl.DateTimeFormat(undefined, { day: "numeric" }).format(date);
  else if (mode === "week") label = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  else if (mode === "year") label = String(date.getFullYear());
  else label = new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
  const title = mode === "day"
    ? new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(date)
    : mode === "week"
      ? `Week of ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date)}`
      : mode === "year"
        ? String(date.getFullYear())
        : new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(date);
  return { key: String(start), start, end, label, title, minutes };
}

function collectActiveDateKeys(entries, rangeStart, rangeEnd, now) {
  const dates = new Set();
  for (const entry of entries) {
    if (!Number.isFinite(entry.startedAt)) continue;
    const actualEnd = Number.isFinite(entry.endedAt) ? entry.endedAt : now;
    let from = Math.max(entry.startedAt, rangeStart ?? entry.startedAt);
    const to = Math.min(actualEnd, rangeEnd ?? now);
    if (to <= from) continue;
    let cursor = dayStart(new Date(from));
    const last = dayStart(new Date(Math.max(from, to - 1)));
    while (cursor <= last) {
      const bounds = getLocalDayBounds(new Date(cursor));
      if (Math.min(to, bounds.end) > Math.max(from, bounds.start)) dates.add(localDateKey(cursor));
      cursor = addLocalDays(cursor, 1);
    }
  }
  return dates;
}

function calculateStreak(dateKeys, now) {
  const today = localDateKey(dayStart(new Date(now)));
  const yesterday = localDateKey(addLocalDays(dayStart(new Date(now)), -1));
  let cursor = dateKeys.has(today) ? today : yesterday;
  let current = 0;
  while (dateKeys.has(cursor)) {
    current += 1;
    const currentDate = new Date(`${cursor}T00:00:00`);
    currentDate.setDate(currentDate.getDate() - 1);
    cursor = localDateKey(currentDate.getTime());
  }

  const sorted = [...dateKeys].sort();
  let longest = 0;
  let run = 0;
  let previous = null;
  for (const key of sorted) {
    const ts = new Date(`${key}T00:00:00`).getTime();
    const previousTs = previous === null ? null : new Date(`${previous}T00:00:00`).getTime();
    run = previous !== null && localDayCount(previousTs, ts) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = key;
  }
  return { current, longest };
}

function countBy(items, keyOf) {
  const map = new Map();
  for (const item of items) {
    const key = keyOf(item);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}

function minimumTimestamp(values) {
  let minimum = Infinity;
  for (const value of values) {
    if (Number.isFinite(value) && value > 0 && value < minimum) minimum = value;
  }
  return minimum === Infinity ? null : minimum;
}

function localDayCount(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const a = new Date(start);
  const b = new Date(end);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.max(0, Math.round((utcB - utcA) / DAY_MS));
}

function addLocalDays(timestamp, amount) {
  const date = new Date(timestamp);
  date.setDate(date.getDate() + amount);
  return date.getTime();
}

function dayStart(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function localDateKey(timestamp) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(date) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function round2(value) {
  return Math.round(value * 100) / 100;
}
