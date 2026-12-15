import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import { calculateAstronomySnapshot, calculateMoonPhase, type AstronomyLocation } from "../domain/overview/astronomy-clock.mjs";

interface Props {
  location: AstronomyLocation | null;
  onSaveLocation: (location: AstronomyLocation | null) => Promise<void>;
}

export function AstronomyClock({ location, onSaveLocation }: Props) {
  const [now, setNow] = useState(() => new Date());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [name, setName] = useState(location?.name ?? "");
  const [latitude, setLatitude] = useState(location ? String(location.latitude) : "");
  const [longitude, setLongitude] = useState(location ? String(location.longitude) : "");
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setName(location?.name ?? "");
    setLatitude(location ? String(location.latitude) : "");
    setLongitude(location ? String(location.longitude) : "");
  }, [location]);

  const snapshot = useMemo(() => location ? calculateAstronomySnapshot(now, location) : null, [now, location]);
  const moon = useMemo(() => calculateMoonPhase(now), [now]);
  const timeLabel = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(now);
  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local timezone";
  const solarStatus = snapshot ? getSolarStatusLabel(snapshot.solarState) : "LOCATION REQUIRED";
  const solarPosition = snapshot ? getSolarPosition(snapshot.solarAltitude) : "Awaiting location";
  const progress = snapshot?.solarProgress ?? 0.5;
  const sunAngle = Math.PI + progress * Math.PI;
  const sunX = 180 + 145 * Math.cos(sunAngle);
  const sunY = 168 + 145 * Math.sin(sunAngle);

  const locateDevice = () => {
    setError("");
    if (!navigator.geolocation) {
      setError("Device location is not available here. Enter coordinates manually.");
      setSettingsOpen(true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      void (async () => {
        const timezoneName = Intl.DateTimeFormat().resolvedOptions().timeZone || "Device location";
        const cityGuess = timezoneName.split("/").pop()?.replace(/_/g, " ") ?? "Device location";
        const next = { name: cityGuess, latitude: position.coords.latitude, longitude: position.coords.longitude };
        try {
          await onSaveLocation(next);
          setName(next.name);
          setLatitude(next.latitude.toFixed(5));
          setLongitude(next.longitude.toFixed(5));
          setSettingsOpen(false);
        } catch {
          setError("Could not save the detected location. Try again.");
        } finally {
          setLocating(false);
        }
      })();
    }, (geoError) => {
      setLocating(false);
      setError(geoError.code === geoError.PERMISSION_DENIED
        ? "Location permission was denied. You can enter coordinates manually."
        : "Could not detect your location. You can enter coordinates manually.");
      setSettingsOpen(true);
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300_000 });
  };

  const saveManualLocation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!latitude.trim() || !longitude.trim()) { setError("Enter both latitude and longitude."); return; }
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) { setError("Latitude must be between −90 and 90."); return; }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) { setError("Longitude must be between −180 and 180."); return; }
    setSaving(true);
    setError("");
    try {
      await onSaveLocation({ name: name.trim() || "Saved location", latitude: lat, longitude: lon });
      setSettingsOpen(false);
    } catch {
      setError("Could not save the location. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const clearLocation = async () => {
    setSaving(true);
    setError("");
    try {
      await onSaveLocation(null);
      setSettingsOpen(false);
    } catch {
      setError("Could not clear the saved location.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="tw-panel tw-astronomy-clock" aria-label="Astronomy clock">
      <div className="tw-astronomy-header">
        <div className="tw-astronomy-heading-copy">
          <div className="tw-astronomy-eyebrow"><span className="tw-astronomy-live-dot"/> CELESTIAL OBSERVATORY / LOCAL SYSTEM</div>
          <h2>ASTRONOMY CLOCK</h2>
          <p>{location ? location.name : "Configure an observation point for live solar data"} <span>·</span> {timezone}</p>
        </div>
        <button type="button" className="tw-astronomy-settings-button" onClick={() => { setSettingsOpen((value) => !value); setError(""); }} aria-expanded={settingsOpen} title="Configure astronomy location">⌖ <span>{settingsOpen ? "Close" : "Location"}</span></button>
      </div>

      <div className="tw-astronomy-main">
        <div className="tw-astronomy-time-block">
          <div className="tw-astronomy-system-label">LOCAL TIME</div>
          <div className="tw-astronomy-time" aria-live="off">{timeLabel}</div>
          <div className="tw-astronomy-date">{dateLabel}</div>
          <div className="tw-astronomy-status"><i className={snapshot?.solarState === "daylight" || snapshot?.solarState === "polar-day" ? "is-day" : "is-night"}/>{solarStatus}</div>
        </div>

        <div className={`tw-astronomy-solar ${snapshot ? "has-location" : "is-unconfigured"}`}>
          <div className="tw-astronomy-system-label">SOLAR TRAJECTORY</div>
          <svg className="tw-astronomy-solar-dial" viewBox="0 0 360 190" role="img" aria-label={snapshot ? `Sun ${solarPosition.toLowerCase()}, altitude ${snapshot.solarAltitude} degrees` : "Solar trajectory awaits location configuration"}>
            <defs>
              <linearGradient id="achernus-solar-line" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#66727f"/><stop offset="50%" stopColor="#e2d8b7"/><stop offset="100%" stopColor="#66727f"/></linearGradient>
              <filter id="achernus-solar-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
            </defs>
            <path d="M 35 168 A 145 145 0 0 1 325 168" className="tw-astronomy-dial-track"/>
            <path d="M 35 168 A 145 145 0 0 1 325 168" className="tw-astronomy-dial-progress"/>
            <path d="M 35 168 A 145 145 0 0 1 325 168" className="tw-astronomy-dial-inner"/>
            <line x1="180" y1="168" x2="180" y2="30" className="tw-astronomy-dial-noon"/>
            <circle cx="35" cy="168" r="3" className="tw-astronomy-dial-endpoint"/>
            <circle cx="325" cy="168" r="3" className="tw-astronomy-dial-endpoint"/>
            <g className="tw-astronomy-dial-sun" transform={`translate(${sunX} ${sunY})`} style={{ opacity: snapshot ? 1 : 0.25 }}>
              <circle r="12" className="tw-astronomy-sun-halo" filter="url(#achernus-solar-glow)"/>
              <circle r="5.5" className="tw-astronomy-sun-core"/>
              <circle r="17" className="tw-astronomy-sun-orbit"/>
            </g>
            <text x="35" y="185" textAnchor="start" className="tw-astronomy-dial-caption">RISE</text>
            <text x="180" y="20" textAnchor="middle" className="tw-astronomy-dial-caption">SOLAR NOON</text>
            <text x="325" y="185" textAnchor="end" className="tw-astronomy-dial-caption">SET</text>
          </svg>
          <div className="tw-astronomy-solar-reading"><strong>{snapshot ? `${snapshot.solarAltitude.toFixed(1)}°` : "—"}</strong><span>{solarPosition}</span></div>
        </div>

        <div className="tw-astronomy-moon-block">
          <div className="tw-astronomy-system-label">LUNAR PHASE</div>
          <svg className="tw-astronomy-moon-art" viewBox="0 0 100 100" role="img" aria-label={`${moon.phaseName}, ${moon.illuminationPercent}% illuminated`}>
            <defs><clipPath id="achernus-moon-clip"><circle cx="50" cy="50" r="31"/></clipPath></defs>
            <circle cx="50" cy="50" r="31" className="tw-astronomy-moon-base"/>
            <g clipPath="url(#achernus-moon-clip)">
              <circle cx={50 + (moon.waxing ? -1 : 1) * 62 * moon.illumination} cy="50" r="31" className="tw-astronomy-moon-shadow"/>
              <circle cx="39" cy="38" r="3" className="tw-astronomy-moon-crater"/><circle cx="61" cy="58" r="4" className="tw-astronomy-moon-crater"/><circle cx="43" cy="65" r="2" className="tw-astronomy-moon-crater"/>
            </g>
          </svg>
          <strong className="tw-astronomy-moon-name">{moon.phaseName}</strong>
          <span className="tw-astronomy-moon-illumination">{moon.illuminationPercent}% illuminated</span>
        </div>
      </div>

      <div className="tw-astronomy-footer">
        <AstronomyMetric label="SUNRISE" value={snapshot?.sunriseMinutes !== null && snapshot?.sunriseMinutes !== undefined ? formatLocalMinutes(snapshot.sunriseMinutes, now) : snapshot?.solarState === "polar-day" ? "ALL DAY" : "—"}/>
        <AstronomyMetric label="SOLAR NOON" value={snapshot ? formatLocalMinutes(snapshot.solarNoonMinutes, now) : "—"}/>
        <AstronomyMetric label="SUNSET" value={snapshot?.sunsetMinutes !== null && snapshot?.sunsetMinutes !== undefined ? formatLocalMinutes(snapshot.sunsetMinutes, now) : snapshot?.solarState === "polar-night" ? "NO SUN" : "—"}/>
        <AstronomyMetric label="DAYLIGHT" value={!snapshot ? "—" : snapshot.dayLengthMinutes !== null ? formatDuration(snapshot.dayLengthMinutes) : "POLAR"}/>
      </div>

      {!location && <div className="tw-astronomy-location-prompt"><span>⌖</span><div><strong>Set your observation point</strong><small>Solar position, sunrise and sunset require latitude and longitude.</small></div><button type="button" onClick={locateDevice} disabled={locating}>{locating ? "Locating…" : "Detect device location"}</button></div>}

      {settingsOpen && <form className="tw-astronomy-location-settings" onSubmit={(event) => { void saveManualLocation(event); }}>
        <div className="tw-astronomy-location-settings-heading"><div><strong>OBSERVATION LOCATION</strong><small>Coordinates are stored locally in Achernus settings.</small></div><button type="button" onClick={locateDevice} disabled={locating}>{locating ? "Locating…" : "⌖ Detect"}</button></div>
        <div className="tw-astronomy-location-fields">
          <label>Location name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Buenos Aires" maxLength={64}/></label>
          <label>Latitude<input value={latitude} onChange={(event) => setLatitude(event.target.value)} placeholder="−34.6037" inputMode="decimal"/></label>
          <label>Longitude<input value={longitude} onChange={(event) => setLongitude(event.target.value)} placeholder="−58.3816" inputMode="decimal"/></label>
        </div>
        {error && <p className="tw-astronomy-error" role="alert">{error}</p>}
        <div className="tw-astronomy-location-actions"><button type="submit" disabled={saving}>{saving ? "Saving…" : "Save location"}</button>{location && <button type="button" className="is-muted" onClick={() => { void clearLocation(); }} disabled={saving}>Clear saved location</button>}</div>
      </form>}
    </section>
  );
}

function AstronomyMetric({ label, value }: { label: string; value: string }) {
  return <div className="tw-astronomy-metric"><span>{label}</span><strong>{value}</strong></div>;
}

function formatLocalMinutes(minutes: number, reference: Date): string {
  const date = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  date.setMinutes(Math.round(minutes));
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
}

function formatDuration(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  return `${Math.floor(whole / 60)}h ${String(whole % 60).padStart(2, "0")}m`;
}

function getSolarStatusLabel(state: string): string {
  if (state === "daylight" || state === "polar-day") return state === "polar-day" ? "POLAR DAY" : "SUN ABOVE HORIZON";
  if (state === "twilight") return "CIVIL TWILIGHT";
  if (state === "polar-night") return "POLAR NIGHT";
  return "SUN BELOW HORIZON";
}

function getSolarPosition(altitude: number): string {
  if (altitude > 45) return "High altitude";
  if (altitude > 15) return "Mid altitude";
  if (altitude > 0) return "Low altitude";
  if (altitude > -6) return "Civil twilight";
  return "Below horizon";
}
