const DEFAULT_COVER_OPACITY = 100;
const DEFAULT_COVER_SCALE = 100;
const DEFAULT_COVER_HEIGHT = 142;

function normalizeInteger(value, fallback, min, max) {
  if (value === null || value === undefined || value === "") return fallback;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, Math.round(numeric)));
}

/** Normalize project cover image opacity to an integer percentage. */
export function normalizeProjectCoverOpacity(value) {
  return normalizeInteger(value, DEFAULT_COVER_OPACITY, 0, 100);
}

/** Normalize project cover zoom to an integer percentage. 100% is the natural cover fit. */
export function normalizeProjectCoverScale(value) {
  return normalizeInteger(value, DEFAULT_COVER_SCALE, 100, 200);
}

/** Normalize the visible project cover area height, in CSS pixels. */
export function normalizeProjectCoverHeight(value) {
  return normalizeInteger(value, DEFAULT_COVER_HEIGHT, 100, 360);
}
