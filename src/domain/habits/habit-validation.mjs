import { isValidHabitDateKey } from "./habit-scheduling.mjs";

const METRICS = new Set(["duration", "quantity", "numeric"]);
const AGGREGATIONS = new Set(["sum", "latest", "max"]);
const TARGET_OPERATORS = new Set(["at-least", "at-most", "exact"]);
const ENTRY_SOURCES = new Set(["manual", "timer", "task"]);

export function normalizeHabitTrackingConfig(value) {
  if (!isRecord(value)) throw new TypeError("A habit tracking configuration is required.");
  if (value.mode === "binary") return { mode: "binary" };
  if (value.mode !== "measurable") throw new TypeError("Unsupported habit tracking mode.");
  if (!METRICS.has(value.metric)) throw new TypeError("Unsupported measurable metric.");
  if (!AGGREGATIONS.has(value.aggregation)) throw new TypeError("Unsupported aggregation.");
  if (!TARGET_OPERATORS.has(value.targetOperator)) throw new TypeError("Unsupported target operator.");
  if (typeof value.unit !== "string") throw new TypeError("A measurable habit requires a short unit.");
  const unit = value.unit.trim();
  if (!unit || unit.length > 24) throw new TypeError("A measurable habit requires a unit of 1–24 characters.");
  if (value.targetValue !== null && (typeof value.targetValue !== "number" || !Number.isFinite(value.targetValue) || value.targetValue < 0)) {
    throw new RangeError("Target must be null or a non-negative finite number.");
  }
  return {
    mode: "measurable",
    metric: value.metric,
    unit,
    targetValue: value.targetValue,
    targetOperator: value.targetOperator,
    aggregation: value.aggregation
  };
}

export function normalizeHabitTrackingRevisions(values, habitId) {
  if (!Array.isArray(values) || values.length === 0) throw new RangeError("At least one tracking revision is required.");
  const rows = values.map((row) => {
    if (!isRecord(row) || typeof row.id !== "string" || !row.id.trim() ||
        typeof row.habitId !== "string" || !row.habitId.trim() ||
        !isValidHabitDateKey(row.effectiveFrom) || !Number.isFinite(row.createdAt)) {
      throw new TypeError("A tracking revision contains invalid identity, date or timestamp fields.");
    }
    if (habitId && row.habitId !== habitId) throw new Error("All tracking revisions must belong to the same habit.");
    return { ...row, config: normalizeHabitTrackingConfig(row.config) };
  }).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const ids = new Set();
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (ids.has(row.id)) throw new Error("Duplicate tracking revision id: " + row.id);
    ids.add(row.id);
    if (index > 0 && rows[index - 1].effectiveFrom === row.effectiveFrom) {
      throw new Error("Only one tracking revision may begin on " + row.effectiveFrom + ".");
    }
  }
  return rows;
}

export function resolveHabitTrackingRevision(revisions, habitId, localDate) {
  if (!isValidHabitDateKey(localDate)) throw new RangeError("localDate must be a valid YYYY-MM-DD date.");
  const rows = normalizeHabitTrackingRevisions(revisions, habitId);
  let selected;
  for (const row of rows) {
    if (row.effectiveFrom > localDate) break;
    selected = row;
  }
  if (!selected) throw new Error("No tracking revision is effective for the selected date.");
  return selected;
}

export function validateHabitEntryAgainstTracking(entry, revisions) {
  if (!isRecord(entry)) throw new TypeError("A habit entry is required.");
  if (typeof entry.habitId !== "string" || !entry.habitId.trim()) throw new TypeError("habitId is required.");
  if (!isValidHabitDateKey(entry.localDate)) throw new RangeError("localDate must be a valid YYYY-MM-DD date.");
  if (!Number.isFinite(entry.recordedAt) || entry.recordedAt < 0) throw new RangeError("recordedAt must be a non-negative finite timestamp.");
  if (typeof entry.source !== "string" || !ENTRY_SOURCES.has(entry.source)) throw new TypeError("Unsupported habit entry source.");
  if (entry.sourceId !== null && entry.sourceId !== undefined && typeof entry.sourceId !== "string") throw new TypeError("sourceId must be a string or null.");
  const revision = resolveHabitTrackingRevision(revisions, entry.habitId, entry.localDate);
  if (revision.id !== entry.trackingRevisionId) throw new Error("The entry must use the tracking revision effective on its local date.");
  if (revision.config.mode === "binary") {
    if (entry.value !== null) throw new TypeError("Binary habit entries cannot contain a numeric value.");
  } else if (typeof entry.value !== "number" || !Number.isFinite(entry.value) || entry.value < 0) {
    throw new RangeError("Measured entries require a finite non-negative value.");
  }
  return revision;
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
