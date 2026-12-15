/**
 * Build a local-calendar task schedule heatmap.
 * A task contributes to every local day between its startAt and dueAt.
 * If only one of those dates exists, it contributes to that single day.
 * Undated and archived tasks are intentionally excluded.
 */
export function buildTaskActivityHeatmap(tasks, startDate, endDate) {
  const rangeStart = startOfLocalDay(startDate);
  const rangeEnd = startOfLocalDay(endDate);
  if (rangeEnd.getTime() < rangeStart.getTime()) {
    return { cells: [], weeks: [], months: [], weekCount: 0, taskCount: 0, activeDays: 0, maxDailyCount: 0, validRange: false };
  }

  // Difference-array aggregation keeps the heatmap O(tasks + days), even for large vaults.
  const totalRangeDays = daysBetween(rangeStart, rangeEnd) + 1;
  const dayDeltas = new Array(totalRangeDays + 1).fill(0);
  const includedTaskIds = new Set();
  for (const task of tasks ?? []) {
    if (!task || task.archivedAt != null) continue;
    const start = task.startAt == null ? null : startOfLocalDay(new Date(task.startAt));
    const due = task.dueAt == null ? null : startOfLocalDay(new Date(task.dueAt));
    if (!start && !due) continue;

    const scheduledStart = start && due ? (start <= due ? start : due) : (start ?? due);
    const scheduledEnd = start && due ? (start <= due ? due : start) : (due ?? start);
    if (!scheduledStart || !scheduledEnd || scheduledEnd < rangeStart || scheduledStart > rangeEnd) continue;

    includedTaskIds.add(task.id);
    const clippedStart = scheduledStart < rangeStart ? rangeStart : scheduledStart;
    const clippedEnd = scheduledEnd > rangeEnd ? rangeEnd : scheduledEnd;
    const firstDay = daysBetween(rangeStart, clippedStart);
    const lastDay = daysBetween(rangeStart, clippedEnd);
    dayDeltas[firstDay] += 1;
    dayDeltas[lastDay + 1] -= 1;
  }

  const counts = new Map();
  let runningCount = 0;
  const rangeCursor = new Date(rangeStart);
  for (let index = 0; index < totalRangeDays; index += 1) {
    runningCount += dayDeltas[index];
    counts.set(localDateKey(rangeCursor), runningCount);
    rangeCursor.setDate(rangeCursor.getDate() + 1);
  }

  const gridStart = startOfLocalDay(rangeStart);
  const dayOffset = (gridStart.getDay() + 6) % 7; // Monday-first grid.
  gridStart.setDate(gridStart.getDate() - dayOffset);
  const gridEnd = startOfLocalDay(rangeEnd);
  const endOffset = (7 - ((gridEnd.getDay() + 6) % 7) - 1);
  gridEnd.setDate(gridEnd.getDate() + endOffset);

  const cells = [];
  const weeks = [];
  const cursor = new Date(gridStart);
  let maxDailyCount = 0;
  let activeDays = 0;
  while (cursor <= gridEnd) {
    const key = localDateKey(cursor);
    const inRange = cursor >= rangeStart && cursor <= rangeEnd;
    const count = inRange ? (counts.get(key) ?? 0) : 0;
    const cell = {
      date: new Date(cursor),
      dateKey: key,
      count,
      inRange,
      level: intensityLevel(count),
    };
    cells.push(cell);
    if (inRange && count > 0) activeDays += 1;
    if (count > maxDailyCount) maxDailyCount = count;
    if (cells.length % 7 === 0) weeks.push(cells.slice(cells.length - 7));
    cursor.setDate(cursor.getDate() + 1);
  }

  const months = [];
  const monthCursor = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
  while (monthCursor <= rangeEnd) {
    const markerDate = monthCursor < rangeStart ? rangeStart : monthCursor;
    const dayOffset = Math.max(0, daysBetween(gridStart, markerDate));
    const weekIndex = Math.floor(dayOffset / 7);
    const label = new Intl.DateTimeFormat("en", { month: "short" }).format(monthCursor);
    months.push({ label, weekIndex, dayOffset, dateKey: localDateKey(markerDate) });
    monthCursor.setMonth(monthCursor.getMonth() + 1);
  }

  return {
    cells,
    weeks,
    months,
    weekCount: weeks.length,
    taskCount: includedTaskIds.size,
    activeDays,
    maxDailyCount,
    validRange: true,
  };
}

export function intensityLevel(count) {
  if (!Number.isFinite(count) || count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  return 4;
}

export function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function startOfLocalDay(value) {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function localDateInput(value) {
  return localDateKey(value);
}

function daysBetween(start, end) {
  const a = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const b = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((b - a) / 86_400_000);
}
