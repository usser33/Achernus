/**
 * Pure calendar-date scheduler for Achernus Habits.
 * Date keys use YYYY-MM-DD in the schedule revision's saved IANA timezone.
 * This module does not read the clock, access storage or create future records.
 */
export const HABIT_MAX_PROJECTION_DAYS = 3660;
export const HABIT_ISO_WEEKDAYS = Object.freeze([1, 2, 3, 4, 5, 6, 7]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RULE_KINDS = new Set(["daily", "weekly-days", "weekly-target", "interval", "monthly-days"]);
const EXCEPTION_KINDS = new Set(["rest", "excused", "skipped"]);

export function isValidHabitDateKey(value) {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = utcDate(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
export function addHabitDateDays(value, amount) {
  assertDate(value, "dateKey");
  if (!Number.isSafeInteger(amount)) throw new TypeError("amount must be a safe integer.");
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return formatDate(date);
}
export function getHabitIsoWeekday(value) {
  const day = parseDate(assertDate(value, "dateKey")).getUTCDay();
  return day === 0 ? 7 : day;
}
export function getHabitWeekStart(value, weekStartsOn = 1) {
  assertDate(value, "dateKey");
  assertWeekday(weekStartsOn, "weekStartsOn");
  return addHabitDateDays(value, -((getHabitIsoWeekday(value) - weekStartsOn + 7) % 7));
}
export function normalizeHabitScheduleRule(value) {
  if (!value || typeof value !== "object" || !RULE_KINDS.has(value.kind)) throw new TypeError("A supported habit schedule rule is required.");
  switch (value.kind) {
    case "daily": return { kind: "daily" };
    case "weekly-days": return { kind: "weekly-days", weekdays: normalizeWeekdays(value.weekdays, "weekdays") };
    case "weekly-target": {
      const timesPerWeek = integer(value.timesPerWeek, 1, 7, "timesPerWeek");
      const eligibleWeekdays = value.eligibleWeekdays == null ? [...HABIT_ISO_WEEKDAYS] : normalizeWeekdays(value.eligibleWeekdays, "eligibleWeekdays");
      if (timesPerWeek > eligibleWeekdays.length) throw new RangeError("timesPerWeek cannot exceed the number of eligible weekdays.");
      return { kind: "weekly-target", timesPerWeek, eligibleWeekdays };
    }
    case "interval": {
      const every = integer(value.every, 1, 365, "every");
      if (value.unit !== "days" && value.unit !== "weeks") throw new TypeError('interval.unit must be "days" or "weeks".');
      return { kind: "interval", every, unit: value.unit, anchorDate: assertDate(value.anchorDate, "anchorDate") };
    }
    case "monthly-days": {
      if (!Array.isArray(value.daysOfMonth) || value.daysOfMonth.length === 0) throw new RangeError("daysOfMonth must contain at least one day.");
      const daysOfMonth = [...new Set(value.daysOfMonth.map((day) => integer(day, 1, 31, "daysOfMonth[]")))].sort((a, b) => a - b);
      const missingDayPolicy = value.missingDayPolicy ?? "skip";
      if (missingDayPolicy !== "skip" && missingDayPolicy !== "last-day") throw new TypeError('missingDayPolicy must be "skip" or "last-day".');
      return { kind: "monthly-days", daysOfMonth, missingDayPolicy };
    }
    default: throw new TypeError("Unsupported habit schedule rule.");
  }
}
export function normalizeHabitScheduleRevision(value) {
  if (!value || typeof value !== "object") throw new TypeError("A schedule revision is required.");
  const id = nonEmpty(value.id, "revision.id");
  const habitId = nonEmpty(value.habitId, "revision.habitId");
  const effectiveFrom = assertDate(value.effectiveFrom, "effectiveFrom");
  const weekStartsOn = value.weekStartsOn == null ? 1 : value.weekStartsOn;
  assertWeekday(weekStartsOn, "weekStartsOn");
  const state = value.state ?? "active";
  if (state !== "active" && state !== "paused") throw new TypeError('revision.state must be "active" or "paused".');
  const timeZone = typeof value.timeZone === "string" && value.timeZone.trim() ? value.timeZone.trim() : "UTC";
  try { new Intl.DateTimeFormat("en-US", { timeZone }).format(0); }
  catch { throw new RangeError("Invalid IANA timezone: " + timeZone); }
  const rule = normalizeHabitScheduleRule(value.rule);
  if (rule.kind === "weekly-target" && getHabitWeekStart(effectiveFrom, weekStartsOn) !== effectiveFrom) {
    throw new RangeError("A weekly-target schedule revision must begin on its configured week start.");
  }
  if (rule.kind === "interval" && rule.anchorDate > effectiveFrom) throw new RangeError("An interval anchorDate cannot be later than effectiveFrom.");
  return { id, habitId, effectiveFrom, rule, timeZone, weekStartsOn, state, createdAt: Number.isFinite(value.createdAt) ? Number(value.createdAt) : 0 };
}
export function normalizeHabitException(value) {
  if (!value || typeof value !== "object") throw new TypeError("A habit exception is required.");
  const startDate = assertDate(value.startDate, "exception.startDate");
  const endDate = assertDate(value.endDate, "exception.endDate");
  if (endDate < startDate) throw new RangeError("exception.endDate must not be before startDate.");
  if (!EXCEPTION_KINDS.has(value.kind)) throw new TypeError("exception.kind is not supported.");
  return {
    id: nonEmpty(value.id, "exception.id"),
    habitId: nonEmpty(value.habitId, "exception.habitId"),
    startDate, endDate, kind: value.kind,
    note: typeof value.note === "string" ? value.note : "",
    createdAt: Number.isFinite(value.createdAt) ? Number(value.createdAt) : 0
  };
}
export function normalizeHabitScheduleRevisions(values) {
  if (!Array.isArray(values) || values.length === 0) throw new RangeError("At least one schedule revision is required.");
  const revisions = values.map(normalizeHabitScheduleRevision).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const habitId = revisions[0].habitId;
  const ids = new Set();
  for (let i = 0; i < revisions.length; i += 1) {
    const current = revisions[i];
    if (current.habitId !== habitId) throw new Error("All schedule revisions must belong to the same habit.");
    if (ids.has(current.id)) throw new Error("Duplicate schedule revision id: " + current.id);
    ids.add(current.id);
    const previous = revisions[i - 1];
    if (previous && previous.effectiveFrom === current.effectiveFrom) throw new Error("Only one schedule revision may begin on " + current.effectiveFrom + ".");
    if (previous?.rule.kind === "weekly-target" && getHabitWeekStart(current.effectiveFrom, previous.weekStartsOn) !== current.effectiveFrom) {
      throw new RangeError("A schedule change after a weekly-target revision must take effect at the next week boundary.");
    }
  }
  return revisions;
}
export function normalizeHabitExceptions(values, habitId) {
  if (!Array.isArray(values)) throw new TypeError("exceptions must be an array.");
  const rows = values.map(normalizeHabitException).filter((row) => !habitId || row.habitId === habitId)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));
  const ids = new Set();
  for (let i = 0; i < rows.length; i += 1) {
    if (ids.has(rows[i].id)) throw new Error("Duplicate habit exception id: " + rows[i].id);
    ids.add(rows[i].id);
    if (i > 0 && rows[i].startDate <= rows[i - 1].endDate) throw new Error("Habit exceptions overlap.");
  }
  return rows;
}
export function matchesDailyHabitSchedule(ruleValue, dateKey) {
  const rule = normalizeHabitScheduleRule(ruleValue);
  assertDate(dateKey, "dateKey");
  return rule.kind !== "weekly-target" && matchesDailyRule(rule, dateKey);
}
export function projectHabitSchedule({ habitId, revisions, startDate, endDate, exceptions = [] }) {
  const id = nonEmpty(habitId, "habitId");
  assertDate(startDate, "startDate");
  assertDate(endDate, "endDate");
  if (endDate < startDate) throw new RangeError("endDate must not be before startDate.");
  if (daysBetween(startDate, endDate) + 1 > HABIT_MAX_PROJECTION_DAYS) throw new RangeError("Projection range cannot exceed " + HABIT_MAX_PROJECTION_DAYS + " days.");
  const safeRevisions = normalizeHabitScheduleRevisions(revisions);
  if (safeRevisions[0].habitId !== id) throw new Error("The schedule revisions do not belong to habitId.");
  const safeExceptions = normalizeHabitExceptions(exceptions, id);
  const dailyOccurrences = [];
  const targetPeriods = new Map();
  for (let date = startDate; date <= endDate; date = addHabitDateDays(date, 1)) {
    const revision = revisionForDate(safeRevisions, date);
    if (!revision || revision.state === "paused") continue;
    const exception = safeExceptions.find((row) => row.startDate <= date && row.endDate >= date);
    if (revision.rule.kind === "weekly-target") {
      const periodStart = getHabitWeekStart(date, revision.weekStartsOn);
      const periodEnd = addHabitDateDays(periodStart, 6);
      const key = revision.id + ":" + periodStart;
      if (!targetPeriods.has(key)) {
        const eligibleDates = [];
        for (let day = periodStart; day <= periodEnd; day = addHabitDateDays(day, 1)) {
          if (revision.rule.eligibleWeekdays.includes(getHabitIsoWeekday(day))) eligibleDates.push(day);
        }
        const covering = safeExceptions.find((row) => row.startDate <= periodStart && row.endDate >= periodEnd && (row.kind === "rest" || row.kind === "excused"));
        targetPeriods.set(key, {
          id: id + ":" + periodStart, habitId: id, scheduleRevisionId: revision.id,
          periodStart, periodEnd, targetCount: revision.rule.timesPerWeek,
          eligibleWeekdays: [...revision.rule.eligibleWeekdays], eligibleDates,
          state: covering ? covering.kind : "active"
        });
      }
      continue;
    }
    if (!matchesDailyRule(revision.rule, date)) continue;
    const state = exception ? exception.kind : "scheduled";
    dailyOccurrences.push({
      id: id + ":" + date, habitId: id, localDate: date,
      scheduleRevisionId: revision.id, ruleKind: revision.rule.kind,
      state, eligible: state === "scheduled" || state === "skipped"
    });
  }
  return {
    habitId: id, range: { startDate, endDate }, dailyOccurrences,
    weeklyTargets: [...targetPeriods.values()].sort((a, b) => a.periodStart.localeCompare(b.periodStart))
  };
}

function matchesDailyRule(rule, dateKey) {
  const date = parseDate(dateKey);
  if (rule.kind === "daily") return true;
  if (rule.kind === "weekly-days") return rule.weekdays.includes(getHabitIsoWeekday(dateKey));
  if (rule.kind === "interval") {
    const delta = daysBetween(rule.anchorDate, dateKey);
    return delta >= 0 && delta % (rule.unit === "weeks" ? rule.every * 7 : rule.every) === 0;
  }
  if (rule.kind === "monthly-days") {
    const day = date.getUTCDate();
    if (rule.daysOfMonth.includes(day)) return true;
    if (rule.missingDayPolicy !== "last-day") return false;
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    return day === last && rule.daysOfMonth.some((candidate) => candidate > last);
  }
  return false;
}
function revisionForDate(rows, date) {
  let current;
  for (const row of rows) { if (row.effectiveFrom > date) break; current = row; }
  return current;
}
function normalizeWeekdays(values, name) {
  if (!Array.isArray(values) || !values.length) throw new RangeError(name + " must contain at least one ISO weekday.");
  return [...new Set(values.map((value) => integer(value, 1, 7, name + "[]")))].sort((a, b) => a - b);
}
function integer(value, min, max, name) {
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError(name + " must be an integer from " + min + " to " + max + ".");
  return value;
}
function assertWeekday(value, name) { integer(value, 1, 7, name); }
function nonEmpty(value, name) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(name + " must be a non-empty string.");
  return value.trim();
}
function assertDate(value, name) {
  if (!isValidHabitDateKey(value)) throw new RangeError(name + " must be a valid YYYY-MM-DD date.");
  return value;
}
function utcDate(year, month, day) { const date = new Date(0); date.setUTCFullYear(year, month, day); date.setUTCHours(0, 0, 0, 0); return date; }
function parseDate(value) { const [year, month, day] = value.split("-").map(Number); return utcDate(year, month - 1, day); }
function formatDate(date) { return [String(date.getUTCFullYear()).padStart(4, "0"), String(date.getUTCMonth() + 1).padStart(2, "0"), String(date.getUTCDate()).padStart(2, "0")].join("-"); }
function daysBetween(start, end) { return Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / 86400000); }
