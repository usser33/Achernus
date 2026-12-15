const DAY_MS = 86400000;

export function startOfLocalDay(value) {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('A valid date is required.');
  date.setHours(0, 0, 0, 0);
  return date;
}

export function calendarDayOrdinal(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('A valid date is required.');
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

export function differenceInCalendarDays(from, to) {
  return calendarDayOrdinal(to) - calendarDayOrdinal(from);
}

export function shiftLocalDate(timestamp, days) {
  if (!Number.isFinite(timestamp)) throw new TypeError('A valid timestamp is required.');
  if (!Number.isInteger(days)) throw new TypeError('The day offset must be an integer.');
  const date = new Date(timestamp);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

export function getTaskGanttRange(task) {
  const first = task.startAt ?? task.dueAt ?? null;
  const last = task.dueAt ?? task.startAt ?? null;
  if (first === null || last === null) return null;
  const startAt = startOfLocalDay(Math.min(first, last)).getTime();
  const endAt = startOfLocalDay(Math.max(first, last)).getTime();
  return { startAt, endAt, durationDays: differenceInCalendarDays(startAt, endAt) + 1 };
}

export function getGanttBarBounds(task, rangeStart, dayCount) {
  const range = getTaskGanttRange(task);
  if (!range || !Number.isInteger(dayCount) || dayCount < 1) return null;
  const rawStart = differenceInCalendarDays(rangeStart, range.startAt);
  const rawEnd = differenceInCalendarDays(rangeStart, range.endAt);
  if (rawEnd < 0 || rawStart >= dayCount) return null;
  const left = Math.max(0, rawStart);
  const right = Math.min(dayCount - 1, rawEnd);
  return { left, span: right - left + 1, clippedStart: rawStart < 0, clippedEnd: rawEnd >= dayCount };
}

export function getGanttWindow(cursor, scale = 'week') {
  const current = startOfLocalDay(cursor);
  let start;
  let dayCount;
  if (scale === 'day') {
    start = new Date(current);
    start.setDate(start.getDate() - 7);
    dayCount = 35;
  } else if (scale === 'week') {
    start = new Date(current);
    const mondayOffset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - mondayOffset - 21);
    dayCount = 84;
  } else if (scale === 'month') {
    start = new Date(current.getFullYear(), current.getMonth() - 1, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 6, 0);
    dayCount = differenceInCalendarDays(start, end) + 1;
  } else {
    throw new TypeError(`Unsupported Gantt scale: ${scale}`);
  }
  start.setHours(0, 0, 0, 0);
  const days = Array.from({ length: dayCount }, (_, index) => {
    const day = new Date(start);
    day.setDate(day.getDate() + index);
    return day;
  });
  return { startAt: start.getTime(), endAt: days[days.length - 1].getTime(), dayCount, days };
}

export function shiftGanttTask(task, deltaDays) {
  if (!Number.isInteger(deltaDays)) throw new TypeError('The day offset must be an integer.');
  if (task.startAt === null && task.dueAt === null) return {};
  return {
    startAt: task.startAt === null ? null : shiftLocalDate(task.startAt, deltaDays),
    dueAt: task.dueAt === null ? null : shiftLocalDate(task.dueAt, deltaDays)
  };
}

export function resizeGanttTask(task, edge, deltaDays) {
  if (edge !== 'start' && edge !== 'end') throw new TypeError('A Gantt resize edge must be start or end.');
  if (!Number.isInteger(deltaDays)) throw new TypeError('The day offset must be an integer.');
  const range = getTaskGanttRange(task);
  if (!range) return {};

  if (edge === 'start') {
    const existingStart = task.startAt ?? range.startAt;
    const nextStart = shiftLocalDate(existingStart, deltaDays);
    const candidateDay = startOfLocalDay(nextStart).getTime();
    const clampedStart = candidateDay > range.endAt ? (task.dueAt ?? task.startAt ?? range.endAt) : nextStart;
    return { startAt: clampedStart, dueAt: task.dueAt ?? range.endAt };
  }

  const existingEnd = task.dueAt ?? range.endAt;
  const nextEnd = shiftLocalDate(existingEnd, deltaDays);
  const candidateDay = startOfLocalDay(nextEnd).getTime();
  const clampedEnd = candidateDay < range.startAt ? (task.startAt ?? task.dueAt ?? range.startAt) : nextEnd;
  return { startAt: task.startAt ?? range.startAt, dueAt: clampedEnd };
}

export function placeUnscheduledTask(task, targetDate) {
  if (task.startAt !== null || task.dueAt !== null) throw new Error('Only unscheduled tasks can be placed from the unscheduled list.');
  return { startAt: null, dueAt: startOfLocalDay(targetDate).getTime() };
}

export function shiftGanttCursor(cursor, scale, direction) {
  if (direction !== -1 && direction !== 1) throw new RangeError('Direction must be -1 or 1.');
  const next = new Date(cursor);
  if (scale === 'day') next.setDate(next.getDate() + direction * 7);
  else if (scale === 'week') next.setDate(next.getDate() + direction * 28);
  else if (scale === 'month') {
    const targetMonth = new Date(next.getFullYear(), next.getMonth() + direction * 3, 1);
    const lastDay = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate();
    next.setFullYear(targetMonth.getFullYear(), targetMonth.getMonth(), Math.min(next.getDate(), lastDay));
  }
  else throw new TypeError(`Unsupported Gantt scale: ${scale}`);
  return startOfLocalDay(next);
}
