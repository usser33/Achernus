export function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function calendarDayOrdinal(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}

export function shiftTimestampToCalendarDay(timestamp, anchorDate, targetDay) {
  const source = new Date(timestamp);
  const dayOffset = calendarDayOrdinal(source) - calendarDayOrdinal(anchorDate);
  return new Date(
    targetDay.getFullYear(),
    targetDay.getMonth(),
    targetDay.getDate() + dayOffset,
    source.getHours(),
    source.getMinutes(),
    source.getSeconds(),
    source.getMilliseconds()
  ).getTime();
}

/**
 * Returns the task date fields resulting from a calendar drop.
 * - allDay: convert the task to an all-day due date.
 * - hour: schedule a timed block on the target date.
 * - default: move the existing date range while preserving local clock times.
 */
export function getSchedulePatchForDate(task, day, options = {}) {
  if (!(day instanceof Date) || !Number.isFinite(day.getTime())) {
    throw new TypeError('A valid calendar date is required.');
  }
  const targetDay = startOfLocalDay(day);
  const targetAt = targetDay.getTime();

  if (options.allDay) {
    return { startAt: null, dueAt: targetAt };
  }

  if (options.hour !== undefined) {
    if (!Number.isInteger(options.hour) || options.hour < 0 || options.hour > 23) {
      throw new RangeError('The scheduled hour must be between 0 and 23.');
    }
    const targetStart = new Date(
      targetDay.getFullYear(), targetDay.getMonth(), targetDay.getDate(), options.hour, 0, 0, 0
    ).getTime();
    const existingDuration = task.startAt !== null && task.dueAt !== null && task.dueAt > task.startAt
      ? task.dueAt - task.startAt
      : 0;
    const estimate = Number.isFinite(task.estimatedMinutes) && task.estimatedMinutes > 0
      ? task.estimatedMinutes
      : (options.defaultDurationMinutes ?? 30);
    const duration = existingDuration > 0 ? existingDuration : Math.max(15, estimate) * 60000;
    return { startAt: targetStart, dueAt: targetStart + duration };
  }

  const anchor = task.startAt ?? task.dueAt;
  if (anchor === null) return { startAt: null, dueAt: targetAt };

  const anchorDate = new Date(anchor);
  return {
    startAt: task.startAt === null ? null : shiftTimestampToCalendarDay(task.startAt, anchorDate, targetDay),
    dueAt: task.dueAt === null ? null : shiftTimestampToCalendarDay(task.dueAt, anchorDate, targetDay)
  };
}


/** Move the calendar's cursor by one month/week/day without JavaScript month overflow. */
export function shiftCalendarCursor(cursor, mode, direction) {
  if (!(cursor instanceof Date) || !Number.isFinite(cursor.getTime())) throw new TypeError('A valid calendar cursor is required.');
  if (direction !== -1 && direction !== 1) throw new RangeError('Calendar direction must be -1 or 1.');
  const next = new Date(cursor);
  if (mode === 'month') {
    const targetMonth = new Date(cursor.getFullYear(), cursor.getMonth() + direction, 1);
    const lastDay = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate();
    return new Date(targetMonth.getFullYear(), targetMonth.getMonth(), Math.min(cursor.getDate(), lastDay));
  }
  if (mode === 'week') next.setDate(next.getDate() + direction * 7);
  else if (mode === 'day') next.setDate(next.getDate() + direction);
  else throw new TypeError(`Unsupported calendar mode: ${mode}`);
  return startOfLocalDay(next);
}

/** True when a task's inclusive local-date range intersects the supplied day. */
export function taskOccursOnDay(task, day) {
  const start = task.startAt ?? task.dueAt;
  const end = task.dueAt ?? task.startAt;
  if (start === null || end === null) return false;

  const firstDate = new Date(Math.min(start, end));
  const lastDate = new Date(Math.max(start, end));
  const dayStart = startOfLocalDay(day).getTime();
  const nextDayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const rangeStart = startOfLocalDay(firstDate).getTime();
  const rangeEndExclusive = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate() + 1).getTime();
  return rangeStart < nextDayStart && rangeEndExclusive > dayStart;
}

/** Returns the task boundary timestamp shown on a local calendar day.
 * A null result means the task is all-day or is continuing through this day.
 */
export function taskTimestampOnDay(task, day) {
  if (!(day instanceof Date) || !Number.isFinite(day.getTime())) {
    throw new TypeError('A valid calendar date is required.');
  }
  const isSameLocalDay = (timestamp) => {
    if (timestamp === null) return false;
    const date = new Date(timestamp);
    return date.getFullYear() === day.getFullYear()
      && date.getMonth() === day.getMonth()
      && date.getDate() === day.getDate();
  };

  // A non-null startAt denotes a timed task, including tasks starting at 00:00.
  if (task.startAt !== null && isSameLocalDay(task.startAt)) return task.startAt;
  if (task.dueAt !== null && isSameLocalDay(task.dueAt)) {
    if (task.startAt !== null) return task.dueAt;
    const due = new Date(task.dueAt);
    if (due.getHours() !== 0 || due.getMinutes() !== 0 || due.getSeconds() !== 0 || due.getMilliseconds() !== 0) {
      return task.dueAt;
    }
  }
  return null;
}

/** Returns the hour slot for a task on a local day. Multi-day timed tasks continue in hour 00. */
export function taskHourOnDay(task, day) {
  const timestamp = taskTimestampOnDay(task, day);
  if (timestamp !== null) return new Date(timestamp).getHours();
  if (task.startAt !== null && task.dueAt !== null && taskOccursOnDay(task, day)) return 0;
  return null;
}

/** Calculates the next local-calendar occurrence without drifting after short months/leap years. */
export function nextOccurrence(timestamp, frequency, interval, anchorDay, anchorMonth) {
  if (!Number.isFinite(timestamp)) throw new TypeError('A valid recurrence anchor is required.');
  if (!Number.isInteger(interval) || interval < 1) throw new RangeError('Recurrence interval must be a positive integer.');
  const date = new Date(timestamp);
  const day = anchorDay ?? date.getDate();
  if (!Number.isInteger(day) || day < 1 || day > 31) throw new RangeError('Invalid recurrence anchor day.');

  switch (frequency) {
    case 'daily':
      date.setDate(date.getDate() + interval);
      break;
    case 'weekly':
      date.setDate(date.getDate() + (7 * interval));
      break;
    case 'monthly': {
      date.setDate(1);
      date.setMonth(date.getMonth() + interval);
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      date.setDate(Math.min(day, lastDay));
      break;
    }
    case 'yearly': {
      const month = anchorMonth ?? date.getMonth();
      if (!Number.isInteger(month) || month < 0 || month > 11) throw new RangeError('Invalid recurrence anchor month.');
      date.setDate(1);
      date.setFullYear(date.getFullYear() + interval);
      date.setMonth(month);
      const lastDay = new Date(date.getFullYear(), month + 1, 0).getDate();
      date.setDate(Math.min(day, lastDay));
      break;
    }
    default:
      throw new TypeError(`Unsupported recurrence frequency: ${frequency}`);
  }
  return date.getTime();
}

export function isWithinRecurrenceEndDate(nextAt, endsAt) {
  return endsAt === null || nextAt <= endsAt;
}
