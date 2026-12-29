/** Pure time-tracking helpers. All timestamps are epoch milliseconds. */
export function calculateDurationMinutes(startedAt, endedAt) {
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt <= startedAt) {
    throw new Error("A time entry must end after it starts.");
  }
  return Math.max(0.01, Math.round(((endedAt - startedAt) / 60000) * 100) / 100);
}

export function validateTimeRange(startedAt, endedAt) {
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) {
    throw new Error("Start and end times must be valid dates.");
  }
  if (endedAt <= startedAt) throw new Error("End time must be later than start time.");
  return true;
}

export function findTimeEntryOverlap(entries, startedAt, endedAt, excludeId = null, now = Date.now()) {
  return entries.find((entry) => {
    if (entry.id === excludeId) return false;
    if (!Number.isFinite(entry.startedAt)) return false;
    const existingEnd = Number.isFinite(entry.endedAt) ? entry.endedAt : Math.max(now, entry.startedAt + 1);
    return startedAt < existingEnd && endedAt > entry.startedAt;
  }) ?? null;
}

export function getMinutesInRange(entry, rangeStart, rangeEnd, now = Date.now()) {
  if (!Number.isFinite(entry.startedAt) || !Number.isFinite(rangeStart) || !Number.isFinite(rangeEnd) || rangeEnd <= rangeStart) return 0;
  const end = Number.isFinite(entry.endedAt) ? entry.endedAt : now;
  const overlap = Math.max(0, Math.min(end, rangeEnd) - Math.max(entry.startedAt, rangeStart));
  return overlap / 60000;
}

export function getLocalDayBounds(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
  return { start, end };
}

export function getWeekStart(date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = (day.getDay() + 6) % 7;
  day.setDate(day.getDate() - weekday);
  return day;
}

export function formatDuration(totalMinutes) {
  const safe = Math.max(0, Number.isFinite(totalMinutes) ? totalMinutes : 0);
  const totalSeconds = Math.floor(safe * 60);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}

export function formatMinutes(totalMinutes) {
  const safe = Math.max(0, Number.isFinite(totalMinutes) ? totalMinutes : 0);
  const hours = Math.floor(safe / 60);
  const minutes = Math.round(safe % 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export function summarizeEntries(entries, rangeStart, rangeEnd, now = Date.now()) {
  return entries.reduce((total, entry) => total + getMinutesInRange(entry, rangeStart, rangeEnd, now), 0);
}
