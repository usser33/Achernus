const MODES = new Set(["auto", "expanded", "compact", "minimized"]);
export function normalizeWorkspaceTelemetrySettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const mode = MODES.has(source.mode) ? source.mode : "auto";
  // Backward compatibility: the former shared switch initializes both independent gauges.
  const legacyMinimized = source.gaugesMinimized === true;
  const weeklyGaugeMinimized = typeof source.weeklyGaugeMinimized === "boolean" ? source.weeklyGaugeMinimized : legacyMinimized;
  const milestoneGaugeMinimized = typeof source.milestoneGaugeMinimized === "boolean" ? source.milestoneGaugeMinimized : legacyMinimized;
  return { mode, gaugesMinimized: weeklyGaugeMinimized && milestoneGaugeMinimized, weeklyGaugeMinimized, milestoneGaugeMinimized };
}
