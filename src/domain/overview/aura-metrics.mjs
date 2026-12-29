const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function localDayBounds(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

function getMondayStart(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const offset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - offset);
  return start;
}

function isCancelled(status) {
  return typeof status === "string" && status.toLowerCase().startsWith("cancel");
}

/**
 * Builds the compact personal overview metrics used by the Aura sidebar.
 * Aura is intentionally transparent: one point per currently completed task;
 * every 100 points advances one level. Today Tasks contains scheduled tasks due today,
 * including completed tasks so progress can be shown with distinct markers.
 */
export function buildAuraMetrics(options = {}) {
  const tasks = Array.isArray(options.tasks) ? options.tasks : [];
  const completedStatusIds = options.completedStatusIds instanceof Set
    ? options.completedStatusIds
    : new Set(Array.isArray(options.completedStatusIds) ? options.completedStatusIds : []);
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const maxVisibleToday = Number.isInteger(options.maxVisibleToday) && options.maxVisibleToday > 0
    ? options.maxVisibleToday
    : 60;

  const currentDate = new Date(now);
  const today = localDayBounds(currentDate);
  const validTasks = tasks.filter((task) => task);
  // Completed archived tasks retain their Aura point; archiving must not penalize finished work.
  const completedTasks = validTasks.filter((task) => completedStatusIds.has(task.status));
  const completedToday = completedTasks.filter((task) => Number.isFinite(task.completedAt)
    && task.completedAt >= today.start && task.completedAt < today.end);

  // Today Tasks contains every non-archived, non-cancelled task whose due date falls
  // on the current local calendar day. Completed tasks remain visible so the same
  // marker grid can distinguish pending (open) from completed (filled) tasks.
  const todayTasks = validTasks
    .filter((task) => task.archivedAt == null
      && !isCancelled(task.status)
      && Number.isFinite(task.dueAt)
      && task.dueAt >= today.start
      && task.dueAt < today.end)
    .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0)
      || Number(completedStatusIds.has(a.status)) - Number(completedStatusIds.has(b.status))
      || String(a.title ?? "").localeCompare(String(b.title ?? "")));
  const todayTasksCompleted = todayTasks.filter((task) => completedStatusIds.has(task.status)).length;

  const auraTotal = completedTasks.length;
  const auraLevel = Math.floor(auraTotal / 100) + 1;
  const auraLevelProgress = auraTotal % 100;

  const weekStart = getMondayStart(currentDate);
  const todayStart = today.start;
  const weekDays = DAY_NAMES.map((label, index) => {
    const date = new Date(weekStart);
    date.setDate(date.getDate() + index);
    const bounds = localDayBounds(date);
    const completedCount = completedTasks.filter((task) => Number.isFinite(task.completedAt)
      && task.completedAt >= bounds.start && task.completedAt < bounds.end).length;
    return {
      label,
      date: bounds.start,
      elapsed: bounds.start <= todayStart,
      isToday: bounds.start === todayStart,
      completedCount
    };
  });

  const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();
  const monthProgress = Math.round((currentDate.getDate() / daysInMonth) * 100);
  const yearDays = isLeapYear(currentDate.getFullYear()) ? 366 : 365;
  const dayOfYear = Math.floor((Date.UTC(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate())
    - Date.UTC(currentDate.getFullYear(), 0, 1)) / 86_400_000) + 1;
  const yearProgress = Math.round((dayOfYear / yearDays) * 100);

  return {
    dateLabel: new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" }).format(currentDate),
    auraTotal,
    auraToday: completedToday.length,
    auraLevel,
    auraLevelProgress,
    completedTaskCount: completedTasks.length,
    todayTasksCount: todayTasks.length,
    todayTasksCompletedCount: todayTasksCompleted,
    todayTasksPendingCount: todayTasks.length - todayTasksCompleted,
    visibleTodayTasks: todayTasks.slice(0, maxVisibleToday),
    todayTasksOverflow: Math.max(0, todayTasks.length - maxVisibleToday),
    weekDays,
    weekElapsedDays: weekDays.filter((day) => day.elapsed).length,
    monthProgress,
    yearProgress,
    daysInMonth,
    dayOfMonth: currentDate.getDate(),
    dayOfYear,
    yearDays
  };
}

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}
