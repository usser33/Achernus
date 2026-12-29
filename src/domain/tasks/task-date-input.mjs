/**
 * Convert an ISO date-input value to a local timestamp while preserving the
 * existing task clock time. New date-only values default to local noon so the
 * calendar day is stable when serialized and reloaded.
 */
export function dateInputToTimestamp(value, previous) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return previous;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const old = previous === null ? null : new Date(previous);
  const date = new Date(
    year, month - 1, day,
    old?.getHours() ?? 12, old?.getMinutes() ?? 0,
    old?.getSeconds() ?? 0, old?.getMilliseconds() ?? 0
  );
  if (!Number.isFinite(date.getTime()) || date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return previous;
  return date.getTime();
}
