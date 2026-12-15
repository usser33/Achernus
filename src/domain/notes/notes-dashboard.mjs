const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_ACTIVITY_DAYS = 91;
const DEFAULT_MONTHS = 12;

/** Only notes with a stable Achernus project ID belong to this dashboard. */
export function selectProjectNotes(notes = []) {
  return notes.filter((note) => typeof note?.projectId === "string" && note.projectId.trim().length > 0);
}

/**
 * Aggregate the storage footprint of project-linked Markdown documents.
 * Files linked to a deleted/missing project remain in the dataset and are
 * reported as unresolved; general notes are deliberately excluded.
 */
export function buildProjectNotesDashboard(notes = [], projects = [], now = Date.now()) {
  const projectNotes = selectProjectNotes(notes);
  const projectMap = new Map(projects.map((project) => [project.id, project]));
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const dayStart = startOfLocalDay(safeNow);
  const sevenDaysAgo = dayStart - 6 * DAY_MS;

  const projectGroups = new Map();
  const categoryGroups = new Map();
  const duplicateGroups = new Map();
  let totalSizeBytes = 0;
  let favorites = 0;
  let recentlyUpdated = 0;
  let recentlyCreated = 0;

  for (const note of projectNotes) {
    const sizeBytes = safeSize(note.sizeBytes);
    const createdAt = safeTimestamp(note.createdAt, note.updatedAt, safeNow);
    const updatedAt = safeTimestamp(note.updatedAt, createdAt, safeNow);
    const project = projectMap.get(note.projectId);
    totalSizeBytes += sizeBytes;
    if (note.pinned === true) favorites += 1;
    if (updatedAt >= sevenDaysAgo && updatedAt <= safeNow + DAY_MS) recentlyUpdated += 1;
    if (createdAt >= sevenDaysAgo && createdAt <= safeNow + DAY_MS) recentlyCreated += 1;

    const group = projectGroups.get(note.projectId) ?? {
      id: note.projectId,
      name: project?.name ?? "Unavailable project",
      color: project?.color ?? "#827aff",
      archived: Boolean(project?.archivedAt),
      unresolved: !project,
      noteCount: 0,
      sizeBytes: 0,
      favorites: 0,
      latestUpdate: 0,
      notes: []
    };
    group.noteCount += 1;
    group.sizeBytes += sizeBytes;
    group.favorites += note.pinned === true ? 1 : 0;
    group.latestUpdate = Math.max(group.latestUpdate, updatedAt);
    group.notes.push({ ...note, sizeBytes, createdAt, updatedAt });
    projectGroups.set(note.projectId, group);

    const categoryName = typeof note.category === "string" && note.category.trim() ? note.category.trim() : "General";
    const category = categoryGroups.get(categoryName) ?? { name: categoryName, noteCount: 0, sizeBytes: 0 };
    category.noteCount += 1;
    category.sizeBytes += sizeBytes;
    categoryGroups.set(categoryName, category);

    const duplicateKey = String(note.id ?? "");
    if (duplicateKey) duplicateGroups.set(duplicateKey, (duplicateGroups.get(duplicateKey) ?? 0) + 1);
  }

  const projectBreakdown = [...projectGroups.values()]
    .map((group) => ({ ...group, notes: group.notes.sort((a, b) => b.sizeBytes - a.sizeBytes || a.title.localeCompare(b.title)) }))
    .sort((a, b) => b.sizeBytes - a.sizeBytes || b.noteCount - a.noteCount || a.name.localeCompare(b.name));
  const categoryBreakdown = [...categoryGroups.values()].sort((a, b) => b.sizeBytes - a.sizeBytes || b.noteCount - a.noteCount || a.name.localeCompare(b.name));
  const largestNotes = [...projectNotes]
    .map((note) => ({ ...note, sizeBytes: safeSize(note.sizeBytes), createdAt: safeTimestamp(note.createdAt, note.updatedAt, safeNow), updatedAt: safeTimestamp(note.updatedAt, note.createdAt, safeNow) }))
    .sort((a, b) => b.sizeBytes - a.sizeBytes || b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
  const recentNotes = [...projectNotes]
    .map((note) => ({ ...note, sizeBytes: safeSize(note.sizeBytes), createdAt: safeTimestamp(note.createdAt, note.updatedAt, safeNow), updatedAt: safeTimestamp(note.updatedAt, note.createdAt, safeNow) }))
    .sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));

  const missingProjectNotes = projectNotes.filter((note) => !projectMap.has(note.projectId)).length;
  const duplicateNoteIds = [...duplicateGroups.values()].filter((count) => count > 1).length;
  const activityDays = buildActivityDays(projectNotes, safeNow);
  const growthMonths = buildGrowthMonths(projectNotes, safeNow);
  const topProject = projectBreakdown[0] ?? null;
  const averageSizeBytes = projectNotes.length ? totalSizeBytes / projectNotes.length : 0;

  return {
    scope: "project-notes",
    stats: {
      totalNotes: projectNotes.length,
      totalSizeBytes,
      projectCount: projectBreakdown.filter((item) => !item.unresolved).length,
      representedProjectCount: projectBreakdown.length,
      averageSizeBytes,
      favorites,
      recentlyUpdated,
      recentlyCreated,
      unresolvedProjectNotes: missingProjectNotes,
      duplicateNoteIds
    },
    projectBreakdown,
    categoryBreakdown,
    activityDays,
    growthMonths,
    largestNotes,
    recentNotes,
    topProject
  };
}

export function buildActivityDays(notes = [], now = Date.now(), dayCount = DEFAULT_ACTIVITY_DAYS) {
  const projectNotes = selectProjectNotes(notes);
  const count = Number.isFinite(dayCount) ? Math.max(7, Math.min(371, Math.floor(dayCount))) : DEFAULT_ACTIVITY_DAYS;
  const today = new Date(startOfLocalDay(now));
  // End on Saturday so the heatmap always forms complete Sunday–Saturday weeks.
  const end = new Date(today);
  end.setDate(end.getDate() + (6 - end.getDay()));
  const totalDays = Math.ceil(count / 7) * 7;
  const start = new Date(end);
  start.setDate(start.getDate() - totalDays + 1);
  const buckets = new Map();
  for (const note of projectNotes) {
    const timestamp = safeTimestamp(note.updatedAt, note.createdAt, now);
    const key = localDateKey(timestamp);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const days = [];
  for (let index = 0; index < totalDays; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = localDateKey(date.getTime());
    const timestamp = startOfLocalDay(date.getTime());
    days.push({ date: key, count: buckets.get(key) ?? 0, isFuture: timestamp > startOfLocalDay(now) });
  }
  return days;
}

/** Current bytes of surviving documents grouped by their creation month. */
export function buildGrowthMonths(notes = [], now = Date.now(), monthCount = DEFAULT_MONTHS) {
  const projectNotes = selectProjectNotes(notes);
  const count = Number.isFinite(monthCount) ? Math.max(1, Math.min(36, Math.floor(monthCount))) : DEFAULT_MONTHS;
  const current = new Date(now);
  const first = new Date(current.getFullYear(), current.getMonth() - count + 1, 1);
  const buckets = new Map();
  for (let index = 0; index < count; index += 1) {
    const date = new Date(first.getFullYear(), first.getMonth() + index, 1);
    buckets.set(monthKey(date), { key: monthKey(date), label: date.toLocaleDateString(undefined, { month: "short" }), noteCount: 0, createdBytes: 0, cumulativeBytes: 0, cumulativeNotes: 0 });
  }
  for (const note of projectNotes) {
    const createdAt = safeTimestamp(note.createdAt, note.updatedAt, now);
    const key = monthKey(new Date(createdAt));
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.noteCount += 1;
    bucket.createdBytes += safeSize(note.sizeBytes);
  }
  let cumulativeBytes = 0;
  let cumulativeNotes = 0;
  return [...buckets.values()].map((bucket) => {
    cumulativeBytes += bucket.createdBytes;
    cumulativeNotes += bucket.noteCount;
    return { ...bucket, cumulativeBytes, cumulativeNotes };
  });
}

/** A deterministic slice-and-dice treemap layout with proportional area. */
export function layoutNotesTreemap(items = [], width = 100, height = 100) {
  const safeWidth = positive(width, 100);
  const safeHeight = positive(height, 100);
  const normalized = items.map((item) => ({ ...item, weight: Math.max(1, safeSize(item.sizeBytes)) }))
    .sort((a, b) => b.weight - a.weight || String(a.id).localeCompare(String(b.id)));
  if (!normalized.length) return [];
  const result = [];
  const split = (rows, rect) => {
    if (!rows.length) return;
    if (rows.length === 1) {
      result.push({ ...rows[0], x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      return;
    }
    const total = rows.reduce((sum, item) => sum + item.weight, 0);
    let running = 0;
    let pivot = 1;
    let best = Infinity;
    for (let index = 1; index < rows.length; index += 1) {
      running += rows[index - 1].weight;
      const difference = Math.abs(total / 2 - running);
      if (difference < best) { best = difference; pivot = index; }
    }
    const first = rows.slice(0, pivot);
    const second = rows.slice(pivot);
    const firstWeight = first.reduce((sum, item) => sum + item.weight, 0);
    const ratio = Math.max(0.001, Math.min(0.999, firstWeight / total));
    if (rect.width >= rect.height) {
      const firstWidth = rect.width * ratio;
      split(first, { ...rect, width: firstWidth });
      split(second, { ...rect, x: rect.x + firstWidth, width: rect.width - firstWidth });
    } else {
      const firstHeight = rect.height * ratio;
      split(first, { ...rect, height: firstHeight });
      split(second, { ...rect, y: rect.y + firstHeight, height: rect.height - firstHeight });
    }
  };
  split(normalized, { x: 0, y: 0, width: safeWidth, height: safeHeight });
  return result;
}

export function formatNotesBytes(value) {
  const bytes = safeSize(value);
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return `${size < 10 ? size.toFixed(1) : Math.round(size)} ${units[unit]}`;
}

function safeSize(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}
function safeTimestamp(primary, fallback, finalFallback) {
  const number = Number(primary);
  if (Number.isFinite(number) && number > 0) return number;
  const backup = Number(fallback);
  return Number.isFinite(backup) && backup > 0 ? backup : finalFallback;
}
function positive(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}
function startOfLocalDay(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}
function localDateKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
