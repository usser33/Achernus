const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidLocalDateInput(value) {
  const match = DATE_PATTERN.exec(String(value ?? ""));
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function projectFieldValueToInput(type, value) {
  if (value === null || value === undefined) return type === "checkbox" ? false : type === "multi-select" ? [] : "";
  if (type === "checkbox") return Boolean(value);
  if (type === "multi-select") return Array.isArray(value) ? value.map(String) : [];
  if (type === "date") {
    if (typeof value === "string" && isValidLocalDateInput(value)) return value;
    const timestamp = typeof value === "number" ? value : Date.parse(String(value));
    if (!Number.isFinite(timestamp)) return "";
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  return String(value);
}

export function parseProjectFieldInput(type, rawValue, options = []) {
  if (type === "checkbox") return { ok: true, value: Boolean(rawValue) };
  if (type === "multi-select") {
    const values = Array.from(new Set((Array.isArray(rawValue) ? rawValue : []).map(String)));
    const invalid = values.find((value) => options.length && !options.includes(value));
    return invalid ? { ok: false, error: `“${invalid}” is not an available option.` } : { ok: true, value: values };
  }
  const raw = String(rawValue ?? "");
  if (type === "date") {
    if (!raw) return { ok: true, value: null };
    if (!isValidLocalDateInput(raw)) return { ok: false, error: "Enter a valid calendar date." };
    const [year, month, day] = raw.split("-").map(Number);
    return { ok: true, value: new Date(year, month - 1, day, 12, 0, 0, 0).getTime() };
  }
  if (["number", "currency", "rating"].includes(type)) {
    if (!raw.trim()) return { ok: true, value: null };
    const value = Number(raw);
    if (!Number.isFinite(value)) return { ok: false, error: "Enter a finite number." };
    if (type === "rating" && (!Number.isInteger(value) || value < 0 || value > 5)) {
      return { ok: false, error: "Rating must be a whole number from 0 to 5." };
    }
    return { ok: true, value };
  }
  if (type === "select") {
    if (!raw) return { ok: true, value: null };
    return options.length && !options.includes(raw)
      ? { ok: false, error: "Choose one of the configured options." }
      : { ok: true, value: raw };
  }
  if (type === "email" && raw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (type === "url" && raw) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("unsupported protocol");
    } catch {
      return { ok: false, error: "Enter a valid http or https URL." };
    }
  }
  return { ok: true, value: raw };
}

export function isProjectFieldValueEmpty(type, value) {
  if (type === "checkbox") return value !== true;
  if (type === "multi-select") return !Array.isArray(value) || value.length === 0;
  if (value === null || value === undefined) return true;
  return typeof value === "string" && value.trim() === "";
}

export function convertProjectFieldValue(value, fromType, toType, options = []) {
  if (value === null || value === undefined || value === "") return { ok: true, value: toType === "checkbox" ? false : toType === "multi-select" ? [] : null };
  let source = value;
  if (fromType === "date") source = projectFieldValueToInput("date", value);
  if (toType === "checkbox") {
    if (typeof source === "boolean") return { ok: true, value: source };
    if (source === "true" || source === 1) return { ok: true, value: true };
    if (source === "false" || source === 0) return { ok: true, value: false };
    return { ok: false, error: "This value cannot be converted to a checkbox safely." };
  }
  if (toType === "multi-select") {
    const values = Array.isArray(source) ? source.map(String) : String(source).split(",").map((item) => item.trim()).filter(Boolean);
    const invalid = values.find((item) => options.length && !options.includes(item));
    return invalid ? { ok: false, error: `Existing value “${invalid}” is not in the new options.` } : { ok: true, value: Array.from(new Set(values)) };
  }
  if (toType === "date") return parseProjectFieldInput("date", String(source), options);
  if (["number", "currency", "rating"].includes(toType)) return parseProjectFieldInput(toType, String(source), options);
  if (toType === "select") return parseProjectFieldInput("select", String(source), options);
  return { ok: true, value: Array.isArray(source) ? source.join(", ") : typeof source === "boolean" ? String(source) : String(source) };
}

export function getCalendarDayDifference(targetTimestamp, referenceTimestamp = Date.now()) {
  if (!Number.isFinite(targetTimestamp) || !Number.isFinite(referenceTimestamp)) return null;
  const target = new Date(targetTimestamp);
  const reference = new Date(referenceTimestamp);
  const targetDay = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const referenceDay = Date.UTC(reference.getFullYear(), reference.getMonth(), reference.getDate());
  return Math.round((targetDay - referenceDay) / 86400000);
}

export function parseProjectDateRange(startInput, dueInput) {
  const start = parseProjectFieldInput("date", startInput);
  if (!start.ok) return { ok: false, field: "startAt", error: start.error };
  const due = parseProjectFieldInput("date", dueInput);
  if (!due.ok) return { ok: false, field: "dueAt", error: due.error };
  if (start.value !== null && due.value !== null && due.value < start.value) {
    return { ok: false, field: "dueAt", error: "The due date cannot be earlier than the start date." };
  }
  return { ok: true, startAt: start.value, dueAt: due.value };
}

export function parseManualProgress(rawValue) {
  const raw = String(rawValue ?? "").trim();
  if (!raw) return { ok: true, value: null };
  const value = Number(raw);
  if (!Number.isFinite(value)) return { ok: false, error: "Progress must be a finite number." };
  if (value < 0 || value > 100) return { ok: false, error: "Progress must be between 0 and 100." };
  return { ok: true, value };
}

export function parseOptionalNonNegativeNumber(rawValue, label = "Value") {
  const raw = String(rawValue ?? "").trim();
  if (!raw) return { ok: true, value: null };
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return { ok: false, error: `${label} must be a finite non-negative number.` };
  return { ok: true, value };
}

export function validateProjectTimestampRange(startAt, dueAt) {
  if (startAt !== null && startAt !== undefined && !Number.isFinite(startAt)) {
    return { ok: false, field: "startAt", error: "Project start date must be a valid date." };
  }
  if (dueAt !== null && dueAt !== undefined && !Number.isFinite(dueAt)) {
    return { ok: false, field: "dueAt", error: "Project due date must be a valid date." };
  }
  if (startAt !== null && startAt !== undefined && dueAt !== null && dueAt !== undefined) {
    const start = new Date(startAt);
    const due = new Date(dueAt);
    const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
    const dueDay = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
    if (dueDay < startDay) return { ok: false, field: "dueAt", error: "Project due date cannot be earlier than its start date." };
  }
  return { ok: true };
}
