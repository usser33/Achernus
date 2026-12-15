import { buildWorkspaceTelemetry, getLocalDayBounds, getLocalDateOrdinal, getLocalWeekBounds } from "./workspace-telemetry.mjs";
import { summarizePomodoroEntries } from "../time-tracking/pomodoro.mjs";
import { getMinutesInRange } from "../tasks/time-tracking.mjs";

const CLOSED_STATUS = /cancel|closed|archiv|abandon|quite/i;

/** Build the weekly Sanctuary summary from Achernus' canonical task, project and time records. */
export function buildSanctuarySnapshot(options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const tasks = Array.isArray(options.tasks) ? options.tasks : [];
  const projects = Array.isArray(options.projects) ? options.projects : [];
  const milestones = Array.isArray(options.milestones) ? options.milestones : [];
  const activityRecords = Array.isArray(options.activityRecords) ? options.activityRecords : [];
  const timeEntries = Array.isArray(options.timeEntries) ? options.timeEntries : [];
  const statuses = Array.isArray(options.statuses) ? options.statuses : [];
  const completedStatusIds = options.completedStatusIds instanceof Set
    ? options.completedStatusIds
    : new Set(Array.isArray(options.completedStatusIds) ? options.completedStatusIds : statuses.filter((item) => item.isCompleted).map((item) => item.id));

  const week = getLocalWeekBounds(now, 0);
  const today = getLocalDayBounds(now);
  const telemetry = buildWorkspaceTelemetry({
    now, tasks, projects, milestones,
    projectGoals: options.projectGoals ?? [],
    globalGoals: options.globalGoals ?? [],
    activityRecords, timeEntries, statuses, completedStatusIds
  });

  const isCompleted = (task) => completedStatusIds.has(task.status) || Number.isFinite(task.completedAt);
  const isOpen = (task) => task && task.archivedAt == null && !isCompleted(task) && !CLOSED_STATUS.test(String(task.status ?? ""));
  const openTasks = tasks.filter(isOpen);
  const remainingTasks = openTasks.length;
  const overdueTasks = openTasks.filter((task) => Number.isFinite(task.dueAt) && task.dueAt < today.start).length;
  const focusMinutes = timeEntries.reduce((sum, entry) => sum + getMinutesInRange(entry, week.start, Math.min(week.end, now), now), 0);
  const pomodoro = summarizePomodoroEntries(timeEntries, week.start, week.end, now);
  const treesGrown = pomodoro.completedSessionsInRange;

  const visibleProjectIds = new Set(projects.filter((project) => project && project.archivedAt == null).map((project) => project.id));
  const milestonesCompletedThisWeek = milestones.filter((item) => item && visibleProjectIds.has(item.projectId)
    && item.status === "completed" && Number.isFinite(item.completedAt)
    && item.completedAt >= week.start && item.completedAt < week.end).length;
  const completedTasks = telemetry.completedThisWeek;
  // A transparent weekly score: 1 point per completed task, 2 per grown tree and 5 per delivered milestone.
  const weeklyScore = completedTasks + (treesGrown * 2) + (milestonesCompletedThisWeek * 5);
  const focusStreakDays = getCurrentFocusStreak(timeEntries, now);
  const nextItem = getNextSanctuaryItem(telemetry.nextMilestone, openTasks, tasks, projects, completedStatusIds, now);

  return {
    now,
    weekStart: week.start,
    weekEnd: week.end,
    weekLabel: telemetry.weekLabel,
    completedTasks,
    remainingTasks,
    treesGrown,
    focusMinutes: Math.round(focusMinutes),
    focusStreakDays,
    weeklyScore,
    milestonesCompletedThisWeek,
    overdueTasks,
    nextItem
  };
}

function getCurrentFocusStreak(entries, now) {
  const activeDays = new Set();
  for (const entry of entries) {
    if (!Number.isFinite(entry?.startedAt)) continue;
    const end = Math.min(Number.isFinite(entry.endedAt) ? entry.endedAt : now, now);
    if (end <= entry.startedAt) continue;
    let cursor = getLocalDayBounds(entry.startedAt).start;
    while (cursor < end) {
      activeDays.add(cursor);
      const next = new Date(cursor);
      next.setDate(next.getDate() + 1);
      cursor = next.getTime();
    }
  }
  const today = getLocalDayBounds(now).start;
  const yesterdayDate = new Date(today);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  let cursor = activeDays.has(today) ? today : yesterdayDate.getTime();
  if (!activeDays.has(cursor)) return 0;
  let streak = 0;
  while (activeDays.has(cursor)) {
    streak += 1;
    const previous = new Date(cursor);
    previous.setDate(previous.getDate() - 1);
    cursor = previous.getTime();
  }
  return streak;
}

function getNextSanctuaryItem(nextMilestone, openTasks, allTasks, projects, completedStatusIds, now) {
  const todayOrdinal = getLocalDateOrdinal(now);
  if (nextMilestone) {
    const linkedTasks = (nextMilestone.linkedTaskIds ?? []).map((id) => allTasks.find((task) => task.id === id)).filter(Boolean);
    let progress = Number.isFinite(nextMilestone.progress) ? clamp(nextMilestone.progress) : 0;
    if (nextMilestone.progressMode === "tasks" && linkedTasks.length) {
      progress = linkedTasks.filter((task) => completedStatusIds.has(task.status) || Number.isFinite(task.completedAt)).length / linkedTasks.length * 100;
    } else if (nextMilestone.status === "completed") progress = 100;
    const project = projects.find((item) => item.id === nextMilestone.projectId);
    return {
      kind: "milestone",
      id: nextMilestone.id,
      projectId: nextMilestone.projectId,
      title: nextMilestone.title,
      projectName: nextMilestone.projectName ?? project?.name ?? "Project",
      dueAt: nextMilestone.dueAt,
      daysUntil: Number.isFinite(nextMilestone.dueAt) ? getLocalDateOrdinal(nextMilestone.dueAt) - todayOrdinal : null,
      progress: clamp(progress)
    };
  }

  const nextTask = openTasks.filter((task) => Number.isFinite(task.dueAt)).sort((a, b) => a.dueAt - b.dueAt)[0];
  if (!nextTask) return null;
  const project = projects.find((item) => item.id === nextTask.projectId);
  return {
    kind: "task",
    id: nextTask.id,
    title: nextTask.title,
    projectName: project?.name ?? "Workspace task",
    dueAt: nextTask.dueAt,
    daysUntil: getLocalDateOrdinal(nextTask.dueAt) - todayOrdinal,
    progress: 0
  };
}

function clamp(value) {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}
