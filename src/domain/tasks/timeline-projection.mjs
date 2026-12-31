const MINUTES_PER_DAY = 24 * 60;
const MINUTE_MS = 60_000;

function assertFiniteTimestamp(value, label) {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite epoch-millisecond timestamp.`);
  }
}

function assertRange(range) {
  if (!range || typeof range !== "object") {
    throw new TypeError("A visible timeline range is required.");
  }
  assertFiniteTimestamp(range.startAt, "range.startAt");
  assertFiniteTimestamp(range.endAt, "range.endAt");
  if (range.endAt <= range.startAt) {
    throw new RangeError("The visible timeline range must have a positive duration.");
  }
}

function assertTask(task) {
  if (!task || typeof task !== "object" || typeof task.id !== "string" || !task.id) {
    throw new TypeError("A task with a non-empty id is required.");
  }
  const startAt = task.startAt ?? null;
  const dueAt = task.dueAt ?? null;
  if (startAt !== null) assertFiniteTimestamp(startAt, "task.startAt");
  if (dueAt !== null) assertFiniteTimestamp(dueAt, "task.dueAt");
}

function isLocalMidnight(timestamp) {
  const date = new Date(timestamp);
  return date.getHours() === 0
    && date.getMinutes() === 0
    && date.getSeconds() === 0
    && date.getMilliseconds() === 0;
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

/** Returns a local calendar date key (YYYY-MM-DD), not a UTC date. */
export function toLocalDateKey(timestamp) {
  assertFiniteTimestamp(timestamp, "timestamp");
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function dateFromLocalDateKey(dateKey) {
  if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new TypeError("A local date key in YYYY-MM-DD format is required.");
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new RangeError(`Invalid local calendar date: ${dateKey}`);
  }
  return date;
}

/** Adds calendar days locally; it deliberately does not add fixed 24-hour milliseconds. */
export function addLocalCalendarDays(dateKey, amount) {
  if (!Number.isInteger(amount)) throw new TypeError("Calendar-day offset must be an integer.");
  const date = dateFromLocalDateKey(dateKey);
  date.setDate(date.getDate() + amount);
  return toLocalDateKey(date.getTime());
}

/**
 * Classifies the temporal meaning already present in an Achernus Task record.
 * Midnight due-only records retain the legacy all-day interpretation.
 */
export function classifyTaskTemporalKind(task) {
  assertTask(task);
  const startAt = task.startAt ?? null;
  const dueAt = task.dueAt ?? null;

  if (startAt !== null) return "timed";
  if (dueAt === null) return "unscheduled";
  return isLocalMidnight(dueAt) ? "all-day" : "deadline";
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function projectAllDayTask(task, range) {
  const startDate = toLocalDateKey(task.dueAt);
  const declaredEnd = task.allDayEndDateExclusive ?? null;
  const endDateExclusive = declaredEnd ?? addLocalCalendarDays(startDate, 1);
  // Validate the optional range key even when it came from an imported/legacy record.
  dateFromLocalDateKey(endDateExclusive);
  if (endDateExclusive <= startDate) {
    throw new RangeError(`Task ${task.id} has an invalid all-day date range.`);
  }

  const rangeStartDate = toLocalDateKey(range.startAt);
  const rangeLastDate = toLocalDateKey(range.endAt - 1);
  const rangeEndDateExclusive = addLocalCalendarDays(rangeLastDate, 1);
  if (startDate >= rangeEndDateExclusive || endDateExclusive <= rangeStartDate) return null;

  const visibleStartDate = startDate < rangeStartDate ? rangeStartDate : startDate;
  const visibleEndDateExclusive = endDateExclusive > rangeEndDateExclusive
    ? rangeEndDateExclusive
    : endDateExclusive;

  return {
    sourceTaskId: task.id,
    kind: "all-day",
    task,
    startAt: null,
    endAt: null,
    visualEndAt: null,
    durationSource: "date-range",
    startDate,
    endDateExclusive,
    visibleStartDate,
    visibleEndDateExclusive,
    continuesBefore: startDate < rangeStartDate,
    continuesAfter: endDateExclusive > rangeEndDateExclusive,
    visibleStartAt: clamp(dateFromLocalDateKey(visibleStartDate).getTime(), range.startAt, range.endAt),
    visibleEndAt: clamp(dateFromLocalDateKey(visibleEndDateExclusive).getTime(), range.startAt, range.endAt),
    warnings: []
  };
}

function projectDeadlineTask(task, range) {
  const timestamp = task.dueAt;
  if (timestamp < range.startAt || timestamp >= range.endAt) return null;
  return {
    sourceTaskId: task.id,
    kind: "deadline",
    task,
    startAt: timestamp,
    endAt: timestamp,
    visualEndAt: timestamp,
    durationSource: "point",
    continuesBefore: false,
    continuesAfter: false,
    visibleStartAt: timestamp,
    visibleEndAt: timestamp,
    warnings: []
  };
}

function projectTimedTask(task, range) {
  const startAt = task.startAt;
  const persistedEndAt = task.dueAt ?? null;
  const warnings = [];
  let visualEndAt = persistedEndAt;
  let durationSource = "scheduled";

  if (persistedEndAt === null) {
    const estimate = task.estimatedMinutes;
    if (Number.isFinite(estimate) && estimate > 0) {
      visualEndAt = startAt + (estimate * MINUTE_MS);
      if (!Number.isFinite(visualEndAt)) throw new RangeError(`Task ${task.id} has an invalid visual estimate.`);
      durationSource = "estimated";
    } else {
      visualEndAt = null;
      durationSource = "point";
    }
  } else if (persistedEndAt <= startAt) {
    warnings.push("non-positive-scheduled-interval");
    visualEndAt = null;
    durationSource = "point";
  }

  const isPoint = visualEndAt === null;
  const intersects = isPoint
    ? startAt >= range.startAt && startAt < range.endAt
    : startAt < range.endAt && visualEndAt > range.startAt;
  if (!intersects) return null;

  const visibleStartAt = isPoint ? startAt : clamp(startAt, range.startAt, range.endAt);
  const visibleEndAt = isPoint ? startAt : clamp(visualEndAt, range.startAt, range.endAt);

  return {
    sourceTaskId: task.id,
    kind: "timed",
    task,
    startAt,
    endAt: persistedEndAt,
    visualEndAt,
    durationSource,
    continuesBefore: !isPoint && startAt < range.startAt && visualEndAt > range.startAt,
    continuesAfter: !isPoint && startAt < range.endAt && visualEndAt > range.endAt,
    visibleStartAt,
    visibleEndAt,
    warnings
  };
}

/**
 * Projects one canonical Task into a read-only view model for a visible interval.
 * Returns null when the task has no schedulable position or does not intersect the range.
 */
export function projectTaskToTimeline(task, range) {
  assertTask(task);
  assertRange(range);
  const kind = classifyTaskTemporalKind(task);
  if (kind === "unscheduled") return null;
  if (kind === "all-day") return projectAllDayTask(task, range);
  if (kind === "deadline") return projectDeadlineTask(task, range);
  return projectTimedTask(task, range);
}

/** Projects and chronologically orders tasks without mutating the source records. */
export function projectTasksToTimeline(tasks, range) {
  if (!Array.isArray(tasks)) throw new TypeError("tasks must be an array.");
  assertRange(range);
  const kindOrder = { "all-day": 0, timed: 1, deadline: 1 };
  const subtypeOrder = { timed: 0, deadline: 1 };
  return tasks
    .map((task, index) => ({ projection: projectTaskToTimeline(task, range), index }))
    .filter(({ projection }) => projection !== null)
    .sort((a, b) => {
      const left = a.projection;
      const right = b.projection;
      const kindDifference = kindOrder[left.kind] - kindOrder[right.kind];
      if (kindDifference) return kindDifference;
      const leftTime = left.kind === "all-day" ? left.startDate : left.startAt;
      const rightTime = right.kind === "all-day" ? right.startDate : right.startAt;
      if (leftTime < rightTime) return -1;
      if (leftTime > rightTime) return 1;
      const subtypeDifference = (subtypeOrder[left.kind] ?? 0) - (subtypeOrder[right.kind] ?? 0);
      if (subtypeDifference) return subtypeDifference;
      const leftOrder = Number.isFinite(left.task.order) ? left.task.order : a.index;
      const rightOrder = Number.isFinite(right.task.order) ? right.task.order : b.index;
      return leftOrder - rightOrder || a.index - b.index;
    })
    .map(({ projection }) => projection);
}

function validateNightMinute(value, label) {
  if (!Number.isInteger(value) || value < 0 || value >= MINUTES_PER_DAY) {
    throw new RangeError(`${label} must be an integer from 0 to 1439.`);
  }
}

function atLocalMinute(day, minuteOfDay) {
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    Math.floor(minuteOfDay / 60),
    minuteOfDay % 60,
    0,
    0
  ).getTime();
}

/**
 * Builds the continuous night/day/night envelope for the selected local calendar day.
 * The night interval must cross midnight (start minute > end minute).
 */
export function createDailyTimelineWindow(selectedDate, options = {}) {
  if (!(selectedDate instanceof Date) || !Number.isFinite(selectedDate.getTime())) {
    throw new TypeError("A valid selected local date is required.");
  }
  const nightStartMinutes = options.nightStartMinutes ?? (22 * 60);
  const nightEndMinutes = options.nightEndMinutes ?? (6 * 60);
  validateNightMinute(nightStartMinutes, "nightStartMinutes");
  validateNightMinute(nightEndMinutes, "nightEndMinutes");
  if (nightStartMinutes <= nightEndMinutes) {
    throw new RangeError("Night curtains must cross midnight: start must be later than end.");
  }

  const day = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate());
  const previousDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1);
  const nextDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);

  const previousNight = {
    startAt: atLocalMinute(previousDay, nightStartMinutes),
    endAt: atLocalMinute(day, nightEndMinutes)
  };
  const nextNight = {
    startAt: atLocalMinute(day, nightStartMinutes),
    endAt: atLocalMinute(nextDay, nightEndMinutes)
  };
  const window = {
    selectedDateKey: toLocalDateKey(day.getTime()),
    previousNight,
    day: { startAt: previousNight.endAt, endAt: nextNight.startAt },
    nextNight,
    startAt: previousNight.startAt,
    endAt: nextNight.endAt
  };

  if (!(window.startAt < window.day.startAt
    && window.day.startAt < window.day.endAt
    && window.day.endAt < window.endAt)) {
    throw new RangeError("The configured daily timeline produced an invalid chronological window.");
  }
  return window;
}
