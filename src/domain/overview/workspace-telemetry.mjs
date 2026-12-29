import { parsePomodoroEntryNote, summarizePomodoroEntries } from "../time-tracking/pomodoro.mjs";
import { getGlobalGoalProgress } from "../goals/global-goals.mjs";
import { getGoalOutcomeProgress } from "../projects/project-operations.mjs";

const DAY_MS = 86_400_000;
const DAY_NAMES = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

export function getLocalDayBounds(value) {
  const start = new Date(value);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

export function getLocalWeekBounds(now = Date.now(), offset = 0) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + (Number.isFinite(offset) ? Math.trunc(offset) : 0) * 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start: start.getTime(), end: end.getTime() };
}

export function getLocalDateOrdinal(value) {
  const date = new Date(value);
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

export function formatTelemetryWeekLabel(start, end) {
  const finalDay = new Date(end);
  finalDay.setDate(finalDay.getDate() - 1);
  const month = new Intl.DateTimeFormat("en-US", { month: "short" });
  const day = new Intl.DateTimeFormat("en-US", { day: "numeric" });
  const first = new Date(start);
  if (first.getFullYear() !== finalDay.getFullYear()) {
    return `${month.format(first)} ${day.format(first)} – ${month.format(finalDay)} ${day.format(finalDay)}, ${finalDay.getFullYear()}`;
  }
  if (first.getMonth() === finalDay.getMonth()) return `${month.format(first)} ${day.format(first)}–${day.format(finalDay)}`;
  return `${month.format(first)} ${day.format(first)} – ${month.format(finalDay)} ${day.format(finalDay)}`;
}


/** Updates the live clock fields without rebuilding workspace-wide aggregates every second. */
export function updateWorkspaceTelemetryClock(snapshot, timeEntries = [], now = Date.now()) {
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const today = getLocalDayBounds(safeNow);
  const dayRows = snapshot.dayRows.map((day) => {
    const bounds = getLocalDayBounds(day.date);
    return {
      ...day,
      isPast: bounds.end <= safeNow,
      isToday: bounds.start === today.start,
      isFuture: bounds.start > today.start
    };
  });
  const elapsedDays = snapshot.weekOffset < 0
    ? 7
    : snapshot.weekOffset > 0
      ? 0
      : Math.max(1, Math.min(7, dayRows.filter((day) => day.date <= today.start).length));
  const weekDuration = Math.max(1, snapshot.weekEnd - snapshot.weekStart);
  const weekProgress = snapshot.weekOffset < 0
    ? 100
    : snapshot.weekOffset > 0
      ? 0
      : clampPercent(((safeNow - snapshot.weekStart) / weekDuration) * 100);
  const actualWeek = getLocalWeekBounds(safeNow, 0);
  const actualWeekProgress = clampPercent(((safeNow - actualWeek.start) / Math.max(1, actualWeek.end - actualWeek.start)) * 100);
  const snapshotDay = getLocalDayBounds(snapshot.now);
  const currentDayPomodoro = snapshotDay.start === today.start;
  let weekFocusDelta = 0;
  let todayFocusDelta = 0;
  for (const entry of timeEntries) {
    if (entry?.endedAt !== null || parsePomodoroEntryNote(entry?.note)?.status !== "running" || !Number.isFinite(entry.startedAt)) continue;
    const incrementalStart = Math.max(snapshot.now, entry.startedAt, snapshot.weekStart);
    const weekIncrementalEnd = Math.min(safeNow, snapshot.weekEnd);
    if (weekIncrementalEnd > incrementalStart) weekFocusDelta += (weekIncrementalEnd - incrementalStart) / 60_000;
    if (currentDayPomodoro) {
      const todayStart = Math.max(snapshot.now, entry.startedAt, today.start);
      const todayEnd = Math.min(safeNow, today.end);
      if (todayEnd > todayStart) todayFocusDelta += (todayEnd - todayStart) / 60_000;
    }
  }
  return {
    ...snapshot,
    now: safeNow,
    weekProgress,
    actualWeekProgress,
    elapsedDays,
    dayRows,
    completedToday: dayRows.find((day) => day.isToday)?.completionCount ?? 0,
    averageTasksPerDay: elapsedDays ? snapshot.completedThisWeek / elapsedDays : 0,
    nextMilestoneDays: snapshot.nextMilestone
      ? getLocalDateOrdinal(snapshot.nextMilestone.dueAt) - getLocalDateOrdinal(safeNow)
      : null,
    pomodoro: {
      ...snapshot.pomodoro,
      focusMinutes: snapshot.pomodoro.focusMinutes + weekFocusDelta,
      todayFocusMinutes: currentDayPomodoro ? snapshot.pomodoro.todayFocusMinutes + todayFocusDelta : 0
    }
  };
}

/** Build transparent workspace-wide telemetry from existing Achernus records. */
export function buildWorkspaceTelemetry(options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const weekOffset = Number.isFinite(options.weekOffset) ? Math.trunc(options.weekOffset) : 0;
  const tasks = Array.isArray(options.tasks) ? options.tasks : [];
  const projects = Array.isArray(options.projects) ? options.projects : [];
  const milestones = Array.isArray(options.milestones) ? options.milestones : [];
  const projectGoals = Array.isArray(options.projectGoals) ? options.projectGoals : [];
  const globalGoals = Array.isArray(options.globalGoals) ? options.globalGoals : [];
  const activityRecords = Array.isArray(options.activityRecords) ? options.activityRecords : [];
  const timeEntries = Array.isArray(options.timeEntries) ? options.timeEntries : [];
  const completedStatusIds = options.completedStatusIds instanceof Set
    ? options.completedStatusIds
    : new Set(Array.isArray(options.completedStatusIds) ? options.completedStatusIds : []);
  const statuses = Array.isArray(options.statuses) ? options.statuses : [];

  const week = getLocalWeekBounds(now, weekOffset);
  const today = getLocalDayBounds(now);
  const actualWeek = getLocalWeekBounds(now, 0);
  const weekDuration = Math.max(1, week.end - week.start);
  const weekProgress = weekOffset < 0 ? 100 : weekOffset > 0 ? 0 : clampPercent(((now - week.start) / weekDuration) * 100);
  const dayRows = [];
  const completionCounts = new Map();

  const allCompletionEvents = activityRecords
    .filter((record) => {
      if (record?.entityType !== "task" || record.action !== "task.status-changed") return false;
      const nextStatus = String(record.metadata?.status ?? "");
      const previousStatus = String(record.metadata?.previousStatus ?? "");
      return completedStatusIds.has(nextStatus)
        && !completedStatusIds.has(previousStatus)
        && Number.isFinite(record.timestamp);
    })
    .sort((a, b) => a.timestamp - b.timestamp);
  const completionTimestampsByTask = new Map();
  for (const record of allCompletionEvents) {
    const rows = completionTimestampsByTask.get(record.entityId) ?? [];
    rows.push(record.timestamp);
    completionTimestampsByTask.set(record.entityId, rows);
  }
  const completionEvents = allCompletionEvents.filter((record) => record.timestamp >= week.start && record.timestamp < week.end);
  const completionTaskIdsInWeek = new Set();
  for (const record of completionEvents) {
    const dayStart = getLocalDayBounds(record.timestamp).start;
    completionCounts.set(dayStart, (completionCounts.get(dayStart) ?? 0) + 1);
    completionTaskIdsInWeek.add(record.entityId);
  }

  // Older tasks may have no retained activity event; use completedAt as a one-time fallback.
  for (const task of tasks) {
    if (!task || task.archivedAt != null || !completedStatusIds.has(task.status)
      || !Number.isFinite(task.completedAt) || task.completedAt < week.start || task.completedAt >= week.end
      || completionTaskIdsInWeek.has(task.id)) continue;
    const dayStart = getLocalDayBounds(task.completedAt).start;
    completionCounts.set(dayStart, (completionCounts.get(dayStart) ?? 0) + 1);
  }

  for (let index = 0; index < 7; index += 1) {
    const date = new Date(week.start);
    date.setDate(date.getDate() + index);
    const bounds = getLocalDayBounds(date.getTime());
    const dueCount = tasks.filter((task) => task && task.archivedAt == null && task.status !== "cancelled"
      && Number.isFinite(task.dueAt) && task.dueAt >= bounds.start && task.dueAt < bounds.end).length;
    dayRows.push({
      label: DAY_NAMES[index],
      date: bounds.start,
      isPast: bounds.end <= now,
      isToday: bounds.start === today.start,
      isFuture: bounds.start > today.start,
      completionCount: completionCounts.get(bounds.start) ?? 0,
      dueCount
    });
  }

  const completedThisWeek = dayRows.reduce((sum, day) => sum + day.completionCount, 0);
  const elapsedDays = weekOffset < 0 ? 7 : weekOffset > 0 ? 0 : Math.max(1, Math.min(7, dayRows.filter((day) => day.date <= today.start).length));
  const averageTasksPerDay = elapsedDays ? completedThisWeek / elapsedDays : 0;
  const scheduledTasks = tasks.filter((task) => task && task.archivedAt == null && task.status !== "cancelled"
    && Number.isFinite(task.dueAt) && task.dueAt >= week.start && task.dueAt < week.end);
  const completedScheduledTasks = scheduledTasks.filter((task) => {
    const deadline = getLocalDayBounds(task.dueAt).end;
    const completionTimes = completionTimestampsByTask.get(task.id) ?? [];
    if (completionTimes.length) return completionTimes.some((timestamp) => timestamp < deadline);
    if (Number.isFinite(task.completedAt)) return task.completedAt < deadline;
    // Older imported tasks may have a completed status but no retained timestamp.
    return completedStatusIds.has(task.status);
  }).length;
  const weeklyDelivery = scheduledTasks.length ? (completedScheduledTasks / scheduledTasks.length) * 100 : null;
  const completedToday = dayRows.find((day) => day.isToday)?.completionCount ?? 0;

  const visibleProjects = projects.filter((project) => project && project.archivedAt == null);
  const visibleProjectIds = new Set(visibleProjects.map((project) => project.id));
  const activeProjects = visibleProjects.filter((project) => project.status === "active");
  const liveMilestones = milestones.filter((item) => item && item.status !== "cancelled"
    && visibleProjectIds.has(item.projectId));
  const completedMilestones = liveMilestones.filter((item) => item.status === "completed").length;
  const milestoneProgress = liveMilestones.length ? (completedMilestones / liveMilestones.length) * 100 : null;
  const projectNames = new Map(projects.map((project) => [project.id, project.name]));
  const upcomingMilestones = milestones
    .filter((item) => item && (item.status === "pending" || item.status === "in-progress")
      && Number.isFinite(item.dueAt) && visibleProjectIds.has(item.projectId))
    .map((item) => ({ ...item, projectName: projectNames.get(item.projectId) ?? "Unknown project" }))
    .sort((a, b) => a.dueAt - b.dueAt);
  const nextMilestone = upcomingMilestones[0] ?? null;
  const nextMilestoneDays = nextMilestone
    ? getLocalDateOrdinal(nextMilestone.dueAt) - getLocalDateOrdinal(now)
    : null;

  const visibleProjectGoals = projectGoals.filter((goal) => goal && visibleProjectIds.has(goal.projectId));
  const projectGoalProgressRows = visibleProjectGoals.map((goal) => ({
    goal,
    progress: getGoalOutcomeProgress(goal, tasks.filter((task) => (goal.linkedTaskIds ?? []).includes(task.id)), statuses)
  }));
  const projectGoalProgressById = new Map(projectGoalProgressRows.map((row) => [row.goal.id, row.progress]));
  const globalGoalProgressRows = globalGoals.map((goal) => {
    const contributingGoals = (goal.linkedProjectGoalIds ?? [])
      .map((id) => projectGoalProgressById.get(id))
      .filter(Boolean)
      .map((progress) => ({ progress }));
    const linkedTasks = tasks.filter((task) => (goal.linkedTaskIds ?? []).includes(task.id));
    return { goal, progress: getGlobalGoalProgress(goal, { projectGoals: contributingGoals, linkedTasks, statuses }) };
  });
  // A project goal rolled up into a global goal is counted once, through its parent outcome.
  const rolledUpProjectGoalIds = new Set(globalGoals.flatMap((goal) => goal.linkedProjectGoalIds ?? []));
  const measurableProgressRows = [
    ...globalGoalProgressRows
      .filter((row) => row.progress.source !== "manual" || row.goal.status === "completed")
      .map((row) => row.progress.percent),
    ...projectGoalProgressRows
      .filter((row) => !rolledUpProjectGoalIds.has(row.goal.id)
        && (row.progress.source !== "manual" || row.goal.status === "completed"))
      .map((row) => row.progress.percent)
  ];
  const globalGoalProgress = measurableProgressRows.length
    ? measurableProgressRows.reduce((sum, value) => sum + value, 0) / measurableProgressRows.length
    : null;

  const weekMilestonesByDay = new Map();
  for (const milestone of milestones) {
    if (!milestone || !Number.isFinite(milestone.dueAt) || milestone.status === "cancelled"
      || !visibleProjectIds.has(milestone.projectId)) continue;
    if (milestone.dueAt < week.start || milestone.dueAt >= week.end) continue;
    const dayStart = getLocalDayBounds(milestone.dueAt).start;
    const group = weekMilestonesByDay.get(dayStart) ?? [];
    group.push({ ...milestone, projectName: projectNames.get(milestone.projectId) ?? "Unknown project" });
    weekMilestonesByDay.set(dayStart, group);
  }
  const milestoneMarkers = [...weekMilestonesByDay.entries()].map(([date, items]) => ({
    date,
    count: items.length,
    items: items.sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0) || a.title.localeCompare(b.title))
  })).sort((a, b) => a.date - b.date);

  const pomodoro = summarizePomodoroEntries(timeEntries, week.start, week.end, now);
  const todayPomodoro = summarizePomodoroEntries(timeEntries, today.start, today.end, now);
  const weekLabel = formatTelemetryWeekLabel(week.start, week.end);
  const actualWeekProgress = clampPercent(((now - actualWeek.start) / Math.max(1, actualWeek.end - actualWeek.start)) * 100);

  return {
    now,
    weekStart: week.start,
    weekEnd: week.end,
    weekLabel,
    weekOffset,
    weekProgress,
    actualWeekProgress,
    elapsedDays,
    dayRows,
    completedThisWeek,
    completedToday,
    averageTasksPerDay,
    scheduledTasks: scheduledTasks.length,
    completedScheduledTasks,
    weeklyDelivery: weeklyDelivery === null ? null : clampPercent(weeklyDelivery),
    activeProjects: activeProjects.length,
    totalActiveProjects: visibleProjects.length,
    completedMilestones,
    totalMilestones: liveMilestones.length,
    milestoneProgress: milestoneProgress === null ? null : clampPercent(milestoneProgress),
    nextMilestone,
    nextMilestoneDays,
    milestoneMarkers,
    globalGoalProgress: globalGoalProgress === null ? null : clampPercent(globalGoalProgress),
    measurableGoalCount: measurableProgressRows.length,
    pomodoro: {
      focusMinutes: pomodoro.focusMinutes,
      completedSessions: pomodoro.completedSessionsInRange,
      sessions: pomodoro.sessionsInRange,
      treesGrown: pomodoro.treesGrown,
      todayFocusMinutes: todayPomodoro.focusMinutes,
      todayCompletedSessions: todayPomodoro.completedSessionsInRange
    }
  };
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}
