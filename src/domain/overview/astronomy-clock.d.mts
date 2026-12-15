export interface AstronomyLocation {
  name: string;
  latitude: number;
  longitude: number;
}

export interface MoonPhaseSnapshot {
  phase: number;
  illumination: number;
  illuminationPercent: number;
  waxing: boolean;
  phaseName: string;
}

export interface AstronomySnapshot {
  solarAltitude: number;
  solarState: "night" | "twilight" | "daylight" | "polar-day" | "polar-night";
  sunriseMinutes: number | null;
  sunsetMinutes: number | null;
  solarNoonMinutes: number;
  dayLengthMinutes: number | null;
  solarProgress: number | null;
  moon: MoonPhaseSnapshot;
}

export function normalizeAstronomyLocation(value: unknown): AstronomyLocation | null;
export function calculateMoonPhase(date?: Date | number | string): MoonPhaseSnapshot;
export function calculateAstronomySnapshot(date: Date | number | string | undefined, location: AstronomyLocation | null): AstronomySnapshot | null;
