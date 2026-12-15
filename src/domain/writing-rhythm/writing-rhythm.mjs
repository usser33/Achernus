export const DEFAULT_WRITING_RHYTHM_SETTINGS = Object.freeze({
  dailyGoal: 300,
  unit: "words"
});

export const WRITING_RHYTHM_RETENTION_DAYS = 400;

export function normalizeWritingRhythmData(value) {
  const source = value && typeof value === "object" ? value : {};
  const rawSettings = source.settings && typeof source.settings === "object" ? source.settings : {};
  const settings = {
    dailyGoal: clampInteger(rawSettings.dailyGoal, 1, 100000, DEFAULT_WRITING_RHYTHM_SETTINGS.dailyGoal),
    unit: rawSettings.unit === "characters" ? "characters" : "words"
  };
  const rawDays = Array.isArray(source.days) ? source.days : [];
  const daysByDate = new Map();
  for (const rawDay of rawDays) {
    if (!rawDay || !/^\d{4}-\d{2}-\d{2}$/.test(String(rawDay.date ?? ""))) continue;
    const files = Array.isArray(rawDay.files) ? rawDay.files : [];
    const filesByPath = new Map();
    for (const rawFile of files) {
      if (!rawFile || typeof rawFile.path !== "string" || !rawFile.path.trim()) continue;
      const entry = {
        path: rawFile.path,
        name: typeof rawFile.name === "string" && rawFile.name ? rawFile.name : rawFile.path.split("/").pop() ?? rawFile.path,
        words: clampInteger(rawFile.words, 0, 10_000_000, 0),
        characters: clampInteger(rawFile.characters, 0, 100_000_000, 0),
        edits: clampInteger(rawFile.edits, 0, 1_000_000, 0),
        lastEditedAt: Number.isFinite(rawFile.lastEditedAt) ? Number(rawFile.lastEditedAt) : 0
      };
      filesByPath.set(entry.path, entry);
    }
    const day = { date: String(rawDay.date), files: [...filesByPath.values()] };
    daysByDate.set(day.date, day);
  }
  const days = [...daysByDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-WRITING_RHYTHM_RETENTION_DAYS);
  return { settings, days };
}

export function countMarkdownWords(content) {
  const body = stripFrontmatter(String(content ?? ""));
  const words = body.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu);
  return words?.length ?? 0;
}

export function countMarkdownCharacters(content) {
  return Array.from(stripFrontmatter(String(content ?? ""))).length;
}

export function stripFrontmatter(content) {
  return content.replace(/^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/, "");
}

export function localDateKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function recordWritingDelta(data, input) {
  const normalized = normalizeWritingRhythmData(data);
  const path = typeof input?.path === "string" ? input.path.trim() : "";
  if (!path) return normalized;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date ?? "")) ? String(input.date) : localDateKey(input.timestamp ?? new Date());
  const timestamp = Number.isFinite(input.timestamp) ? Number(input.timestamp) : Date.now();
  const deltaWords = Number.isFinite(input.deltaWords) ? Math.trunc(input.deltaWords) : 0;
  const deltaCharacters = Number.isFinite(input.deltaCharacters) ? Math.trunc(input.deltaCharacters) : 0;
  const dayIndex = normalized.days.findIndex((day) => day.date === date);
  const day = dayIndex >= 0 ? { ...normalized.days[dayIndex], files: [...normalized.days[dayIndex].files] } : { date, files: [] };
  const fileIndex = day.files.findIndex((file) => file.path === path);
  const current = fileIndex >= 0 ? day.files[fileIndex] : {
    path,
    name: typeof input.name === "string" && input.name ? input.name : path.split("/").pop() ?? path,
    words: 0,
    characters: 0,
    edits: 0,
    lastEditedAt: timestamp
  };
  const next = {
    ...current,
    name: typeof input.name === "string" && input.name ? input.name : current.name,
    // Net growth is tracked per file/day so deleting text from one note cannot erase another note's contribution.
    words: Math.max(0, current.words + deltaWords),
    characters: Math.max(0, current.characters + deltaCharacters),
    edits: current.edits + 1,
    lastEditedAt: timestamp
  };
  if (fileIndex >= 0) day.files[fileIndex] = next;
  else day.files.push(next);
  // Keep the 50 most recently touched files per day to bound plugin-data growth.
  day.files.sort((a, b) => b.lastEditedAt - a.lastEditedAt);
  day.files = day.files.slice(0, 50);
  if (dayIndex >= 0) normalized.days[dayIndex] = day;
  else normalized.days.push(day);
  normalized.days.sort((a, b) => a.date.localeCompare(b.date));
  normalized.days = normalized.days.slice(-WRITING_RHYTHM_RETENTION_DAYS);
  return normalized;
}

export function renameWritingFile(data, oldPath, newPath, newName) {
  if (!oldPath || !newPath || oldPath === newPath) return normalizeWritingRhythmData(data);
  const normalized = normalizeWritingRhythmData(data);
  for (const day of normalized.days) {
    const entry = day.files.find((file) => file.path === oldPath);
    if (entry) {
      entry.path = newPath;
      entry.name = newName || newPath.split("/").pop() || newPath;
    }
  }
  return normalized;
}

export function getDailyWritingTotals(day) {
  const files = Array.isArray(day?.files) ? day.files : [];
  return files.reduce((totals, file) => ({
    words: totals.words + Math.max(0, Number(file.words) || 0),
    characters: totals.characters + Math.max(0, Number(file.characters) || 0),
    edits: totals.edits + Math.max(0, Number(file.edits) || 0),
    files: totals.files + (file.edits > 0 ? 1 : 0)
  }), { words: 0, characters: 0, edits: 0, files: 0 });
}

export function getWritingRhythmSummary(data, now = new Date()) {
  const normalized = normalizeWritingRhythmData(data);
  const todayKey = localDateKey(now);
  const today = normalized.days.find((day) => day.date === todayKey) ?? { date: todayKey, files: [] };
  const todayTotals = getDailyWritingTotals(today);
  const unit = normalized.settings.unit;
  const goal = normalized.settings.dailyGoal;
  const todayValue = unit === "characters" ? todayTotals.characters : todayTotals.words;
  const percent = goal > 0 ? Math.min(100, Math.round(todayValue / goal * 100)) : 0;
  const weekStart = startOfLocalWeek(now);
  const weekKey = localDateKey(weekStart);
  const weekWords = normalized.days.filter((day) => day.date >= weekKey && day.date <= todayKey).reduce((sum, day) => sum + getDailyWritingTotals(day).words, 0);
  const streak = calculateCurrentStreak(normalized.days, goal, unit, now);
  const todayFiles = [...today.files].sort((a, b) => b.lastEditedAt - a.lastEditedAt);
  return { date: todayKey, todayWords: todayTotals.words, todayCharacters: todayTotals.characters, todayEdits: todayTotals.edits, todayFiles, goal, unit, todayValue, percent, streak, weekWords };
}

export function calculateCurrentStreak(days, goal, unit = "words", now = new Date()) {
  const dayMap = new Map((Array.isArray(days) ? days : []).map((day) => [day.date, getDailyWritingTotals(day)]));
  const todayKey = localDateKey(now);
  const todayTotals = dayMap.get(todayKey) ?? { words: 0, characters: 0 };
  const todayValue = unit === "characters" ? todayTotals.characters : todayTotals.words;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // A streak remains alive during today until the day is over, matching the usual daily-goal behaviour.
  if (todayValue < goal) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const value = dayMap.get(localDateKey(cursor));
    const count = unit === "characters" ? value?.characters ?? 0 : value?.words ?? 0;
    if (count < goal) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function buildWritingHeatmap(data, now = new Date(), weeks = 12) {
  const normalized = normalizeWritingRhythmData(data);
  const safeWeeks = clampInteger(weeks, 4, 52, 12);
  const currentWeekStart = startOfLocalWeek(now);
  const start = new Date(currentWeekStart);
  start.setDate(start.getDate() - (safeWeeks - 1) * 7);
  const values = new Map(normalized.days.map((day) => [day.date, getDailyWritingTotals(day)]));
  const cells = [];
  for (let week = 0; week < safeWeeks; week++) {
    for (let weekday = 0; weekday < 7; weekday++) {
      const date = new Date(start);
      date.setDate(start.getDate() + week * 7 + weekday);
      const key = localDateKey(date);
      const totals = values.get(key) ?? { words: 0, characters: 0, edits: 0, files: 0 };
      const value = normalized.settings.unit === "characters" ? totals.characters : totals.words;
      const ratio = normalized.settings.dailyGoal > 0 ? value / normalized.settings.dailyGoal : 0;
      const level = value <= 0 ? 0 : ratio >= 1 ? 4 : ratio >= 0.75 ? 3 : ratio >= 0.4 ? 2 : 1;
      cells.push({ date: key, week, weekday, words: totals.words, characters: totals.characters, edits: totals.edits, files: totals.files, value, level, isToday: key === localDateKey(now), isFuture: date.getTime() > endOfLocalDay(now).getTime() });
    }
  }
  const monthFormatter = new Intl.DateTimeFormat(undefined, { month: "short" });
  const monthLabels = [];
  let previousMonth = -1;
  for (let week = 0; week < safeWeeks; week++) {
    const firstDay = cells[week * 7];
    const month = parseDateKey(firstDay.date).getMonth();
    if (month !== previousMonth) {
      monthLabels.push({ week, label: monthFormatter.format(parseDateKey(firstDay.date)) });
      previousMonth = month;
    }
  }
  return { cells, monthLabels, weeks: safeWeeks };
}

function startOfLocalWeek(value) {
  const date = new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const day = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - day);
  return date;
}

function endOfLocalDay(value) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 23, 59, 59, 999);
}

function parseDateKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function clampInteger(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}
