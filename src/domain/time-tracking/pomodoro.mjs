const POMODORO_MARKER = /^\[\[ACHERNUS_POMODORO:v1;minutes=(\d{1,3});status=(running|completed|abandoned)\]\](?:\s)?/;

/** Adds machine-readable Pomodoro metadata to the existing TimeEntry.note field. */
export function createPomodoroEntryNote(durationMinutes, status = "running", userNote = "") {
  const duration = Number(durationMinutes);
  if (!Number.isInteger(duration) || duration < 1 || duration > 180) {
    throw new Error("Pomodoro duration must be between 1 and 180 minutes.");
  }
  if (!["running", "completed", "abandoned"].includes(status)) {
    throw new Error("Pomodoro status is invalid.");
  }
  const note = String(userNote ?? "").trim();
  return `[[ACHERNUS_POMODORO:v1;minutes=${duration};status=${status}]]${note ? ` ${note}` : ""}`;
}

export function parsePomodoroEntryNote(note) {
  const match = String(note ?? "").match(POMODORO_MARKER);
  if (!match) return null;
  return { durationMinutes: Number(match[1]), status: match[2], userNote: String(note).slice(match[0].length).trim() };
}

export function updatePomodoroEntryStatus(note, status) {
  const metadata = parsePomodoroEntryNote(note);
  if (!metadata) throw new Error("This time entry is not a Pomodoro session.");
  return createPomodoroEntryNote(metadata.durationMinutes, status, metadata.userNote);
}

export function getPomodoroUserNote(note) {
  return parsePomodoroEntryNote(note)?.userNote ?? String(note ?? "");
}

export function getPomodoroEntryLabel(note) {
  const metadata = parsePomodoroEntryNote(note);
  if (!metadata) return "";
  const state = metadata.status === "completed" ? "completed" : metadata.status === "abandoned" ? "interrupted" : "in progress";
  return `Pomodoro · ${metadata.durationMinutes} min · ${state}`;
}

/** Summarize all Pomodoro focus time in a range. Interrupted and running focus time still counts as worked time. */
export function summarizePomodoroEntries(entries = [], rangeStart = -Infinity, rangeEnd = Infinity, now = Date.now()) {
  const pomodoros = (Array.isArray(entries) ? entries : []).filter((entry) => parsePomodoroEntryNote(entry?.note));
  const overlapping = pomodoros.filter((entry) => {
    const end = entry.endedAt ?? now;
    return Number.isFinite(entry.startedAt) && end > rangeStart && entry.startedAt < rangeEnd;
  });
  const focusMinutes = overlapping.reduce((sum, entry) => {
    const end = entry.endedAt ?? now;
    const start = Math.max(entry.startedAt, rangeStart);
    const clippedEnd = Math.min(end, rangeEnd, now);
    return sum + (clippedEnd > start ? (clippedEnd - start) / 60000 : 0);
  }, 0);
  const completed = pomodoros.filter((entry) => parsePomodoroEntryNote(entry.note)?.status === "completed");
  const completedInRange = completed.filter((entry) => entry.endedAt !== null && entry.endedAt > rangeStart && entry.endedAt <= rangeEnd);
  const lifetimeFocusMinutes = pomodoros.reduce((sum, entry) => {
    const end = entry.endedAt ?? now;
    return sum + (end > entry.startedAt ? (end - entry.startedAt) / 60000 : 0);
  }, 0);
  return {
    sessionsInRange: overlapping.length,
    completedSessionsInRange: completedInRange.length,
    focusMinutes,
    treesGrown: completed.length,
    lifetimeFocusMinutes
  };
}

/** Split any non-negative remaining duration into a four-part fullscreen clock. */
export function splitPomodoroCountdown(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(Number(totalSeconds)) ? Number(totalSeconds) : 0));
  return {
    days: Math.floor(safeSeconds / 86400),
    hours: Math.floor((safeSeconds % 86400) / 3600),
    minutes: Math.floor((safeSeconds % 3600) / 60),
    seconds: safeSeconds % 60
  };
}
