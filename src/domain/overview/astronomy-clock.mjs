const SYNODIC_MONTH_DAYS = 29.530588853;
const NEW_MOON_REFERENCE_UTC = Date.UTC(2000, 0, 6, 18, 14, 0);
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

export function normalizeAstronomyLocation(value) {
  if (!value || typeof value !== "object") return null;
  if (value.latitude === null || value.latitude === undefined || String(value.latitude).trim() === "") return null;
  if (value.longitude === null || value.longitude === undefined || String(value.longitude).trim() === "") return null;
  const latitude = Number(value.latitude);
  const longitude = Number(value.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  const rawName = typeof value.name === "string" ? value.name.trim() : "";
  return {
    name: rawName.slice(0, 64) || "Saved location",
    latitude,
    longitude
  };
}

export function calculateMoonPhase(date = new Date()) {
  const input = date instanceof Date ? date : new Date(date);
  const daysSinceReference = (input.getTime() - NEW_MOON_REFERENCE_UTC) / 86_400_000;
  const phase = ((daysSinceReference % SYNODIC_MONTH_DAYS) + SYNODIC_MONTH_DAYS) % SYNODIC_MONTH_DAYS / SYNODIC_MONTH_DAYS;
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const phaseName = getMoonPhaseName(phase);
  return {
    phase,
    illumination,
    illuminationPercent: Math.round(illumination * 100),
    waxing: phase < 0.5,
    phaseName
  };
}

export function calculateAstronomySnapshot(date = new Date(), location) {
  const input = date instanceof Date ? date : new Date(date);
  const normalizedLocation = normalizeAstronomyLocation(location);
  if (!Number.isFinite(input.getTime()) || !normalizedLocation) return null;

  const { latitude, longitude } = normalizedLocation;
  const dayOfYear = getLocalDayOfYear(input);
  const hour = input.getHours() + input.getMinutes() / 60 + input.getSeconds() / 3600;
  const gamma = 2 * Math.PI / 365 * (dayOfYear - 1 + (hour - 12) / 24);
  const equationOfTime = 229.18 * (
    0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)
  );
  const solarDeclination =
    0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const latitudeRadians = latitude * RAD;
  const timezoneOffsetMinutes = -input.getTimezoneOffset();
  const localMinutes = input.getHours() * 60 + input.getMinutes() + input.getSeconds() / 60;
  const trueSolarTime = modulo(localMinutes + equationOfTime + 4 * longitude - timezoneOffsetMinutes, 1440);
  const hourAngle = (trueSolarTime / 4 - 180) * RAD;
  const cosineZenith = clamp(
    Math.sin(latitudeRadians) * Math.sin(solarDeclination)
      + Math.cos(latitudeRadians) * Math.cos(solarDeclination) * Math.cos(hourAngle),
    -1,
    1
  );
  const solarAltitude = 90 - Math.acos(cosineZenith) * DEG;
  const solarNoonMinutes = 720 - 4 * longitude - equationOfTime + timezoneOffsetMinutes;
  const denominator = Math.cos(latitudeRadians) * Math.cos(solarDeclination);
  const sunriseCosine = denominator === 0
    ? Number.POSITIVE_INFINITY
    : (Math.cos(90.833 * RAD) - Math.sin(latitudeRadians) * Math.sin(solarDeclination)) / denominator;

  let sunriseMinutes = null;
  let sunsetMinutes = null;
  let dayLengthMinutes = null;
  let solarProgress = null;
  let solarState = "night";
  if (sunriseCosine > 1) {
    solarState = "polar-night";
  } else if (sunriseCosine < -1) {
    solarState = "polar-day";
    dayLengthMinutes = 1440;
    solarProgress = modulo(localMinutes - solarNoonMinutes + 720, 1440) / 1440;
  } else {
    const sunriseHourAngle = Math.acos(clamp(sunriseCosine, -1, 1)) * DEG;
    sunriseMinutes = solarNoonMinutes - sunriseHourAngle * 4;
    sunsetMinutes = solarNoonMinutes + sunriseHourAngle * 4;
    dayLengthMinutes = sunsetMinutes - sunriseMinutes;
    solarProgress = clamp((localMinutes - sunriseMinutes) / Math.max(dayLengthMinutes, 1), 0, 1);
    if (solarAltitude >= -0.833) solarState = "daylight";
    else if (solarAltitude >= -6) solarState = "twilight";
  }

  const moon = calculateMoonPhase(input);
  return {
    solarAltitude: Math.round(solarAltitude * 10) / 10,
    solarState,
    sunriseMinutes,
    sunsetMinutes,
    solarNoonMinutes,
    dayLengthMinutes,
    solarProgress,
    moon
  };
}

function getLocalDayOfYear(date) {
  const start = new Date(date.getFullYear(), 0, 0);
  const current = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.floor((current.getTime() - start.getTime()) / 86_400_000);
}

function getMoonPhaseName(phase) {
  if (phase < 0.035 || phase >= 0.965) return "New Moon";
  if (phase < 0.215) return "Waxing Crescent";
  if (phase < 0.285) return "First Quarter";
  if (phase < 0.465) return "Waxing Gibbous";
  if (phase < 0.535) return "Full Moon";
  if (phase < 0.715) return "Waning Gibbous";
  if (phase < 0.785) return "Last Quarter";
  return "Waning Crescent";
}

function modulo(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
