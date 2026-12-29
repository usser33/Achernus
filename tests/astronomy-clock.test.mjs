import test from "node:test";
import assert from "node:assert/strict";
import { calculateAstronomySnapshot, calculateMoonPhase, normalizeAstronomyLocation } from "../src/domain/overview/astronomy-clock.mjs";

test("normalizes valid astronomy coordinates and rejects invalid coordinates", () => {
  assert.deepEqual(normalizeAstronomyLocation({ name: "  Buenos Aires  ", latitude: "-34.6", longitude: "-58.4" }), {
    name: "Buenos Aires", latitude: -34.6, longitude: -58.4
  });
  assert.equal(normalizeAstronomyLocation({ latitude: "", longitude: 12 }), null);
  assert.equal(normalizeAstronomyLocation({ latitude: 91, longitude: 12 }), null);
  assert.equal(normalizeAstronomyLocation({ latitude: 45, longitude: -181 }), null);
});

test("calculates an approximately 12-hour day at the equator near the March equinox", () => {
  const date = new Date("2024-03-20T12:00:00Z");
  const snapshot = calculateAstronomySnapshot(date, { name: "Equator", latitude: 0, longitude: 0 });
  assert.ok(snapshot);

  // Sunrise and sunset are returned in the machine's local clock time.
  // Shift the expected UTC solar times by the runtime's timezone offset so
  // the same physical instant is tested consistently in every timezone.
  const localTimeShift = date.getTimezoneOffset();
  const expectedSunrise = 360 - localTimeShift;
  const expectedSunset = 1080 - localTimeShift;
  assert.ok(Math.abs(snapshot.sunriseMinutes - expectedSunrise) < 30, `sunrise was ${snapshot.sunriseMinutes}; expected near ${expectedSunrise}`);
  assert.ok(Math.abs(snapshot.sunsetMinutes - expectedSunset) < 30, `sunset was ${snapshot.sunsetMinutes}; expected near ${expectedSunset}`);
  assert.ok(snapshot.dayLengthMinutes > 710 && snapshot.dayLengthMinutes < 730);
  assert.equal(snapshot.solarState, "daylight");
  assert.ok(snapshot.solarAltitude > 85);
});

test("calculates lunar phase and illumination around new and full moon references", () => {
  const newMoon = calculateMoonPhase(new Date("2000-01-06T18:14:00Z"));
  const fullMoon = calculateMoonPhase(new Date("2000-01-21T06:00:00Z"));
  assert.equal(newMoon.phaseName, "New Moon");
  assert.equal(newMoon.illuminationPercent, 0);
  assert.equal(fullMoon.phaseName, "Full Moon");
  assert.ok(fullMoon.illuminationPercent >= 98);
});

test("handles polar day and polar night without invalid sunrise values", () => {
  const polarDay = calculateAstronomySnapshot(new Date("2024-06-21T12:00:00Z"), { name: "North", latitude: 89, longitude: 0 });
  const polarNight = calculateAstronomySnapshot(new Date("2024-12-21T12:00:00Z"), { name: "North", latitude: 89, longitude: 0 });
  assert.equal(polarDay.solarState, "polar-day");
  assert.equal(polarDay.dayLengthMinutes, 1440);
  assert.equal(polarNight.solarState, "polar-night");
  assert.equal(polarNight.dayLengthMinutes, null);
});

test("does not calculate solar data when the observation location is missing", () => {
  assert.equal(calculateAstronomySnapshot(new Date(), null), null);
});
