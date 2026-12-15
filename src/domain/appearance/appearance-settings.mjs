export const DEFAULT_APPEARANCE_SETTINGS = Object.freeze({
  accent: "#bfc4cc",
  background: "#090b10",
  sidebar: "#0d1017",
  surface: "#111722",
  surfaceRaised: "#151d29",
  text: "#edf0f7",
  textMuted: "#9aa5ba",
  border: "#9dabca",
  customBackgroundPath: null,
  backgroundImageOpacity: 24
});

export const APPEARANCE_PRESETS = Object.freeze([
  Object.freeze({
    id: "achernus",
    name: "Achernus",
    description: "Silver monochrome accent inspired by the Black Flash emblem.",
    settings: DEFAULT_APPEARANCE_SETTINGS
  }),
  Object.freeze({
    id: "amethyst",
    name: "Amethyst",
    description: "A richer purple atmosphere with softer highlights.",
    settings: Object.freeze({ accent: "#a78bfa", background: "#0e0a17", sidebar: "#140f20", surface: "#1a1428", surfaceRaised: "#241c35", text: "#f1eaff", textMuted: "#b5a8cd", border: "#9c86c7", customBackgroundPath: null, backgroundImageOpacity: 24 })
  }),
  Object.freeze({
    id: "ocean",
    name: "Ocean",
    description: "Cool blue surfaces and a crisp cyan accent.",
    settings: Object.freeze({ accent: "#45b9e8", background: "#07121a", sidebar: "#0b1923", surface: "#10222e", surfaceRaised: "#17303e", text: "#e7f6fc", textMuted: "#a2bac6", border: "#6b9bad", customBackgroundPath: null, backgroundImageOpacity: 24 })
  }),
  Object.freeze({
    id: "emerald",
    name: "Emerald",
    description: "Deep green surfaces with a fresh mint accent.",
    settings: Object.freeze({ accent: "#59d49f", background: "#08140f", sidebar: "#0d1c15", surface: "#14271e", surfaceRaised: "#1c3529", text: "#eaf8ef", textMuted: "#a7c1b0", border: "#719b82", customBackgroundPath: null, backgroundImageOpacity: 24 })
  }),
  Object.freeze({
    id: "ember",
    name: "Ember",
    description: "Warm charcoal surfaces and a copper-orange accent.",
    settings: Object.freeze({ accent: "#f09a62", background: "#160d09", sidebar: "#20130e", surface: "#2a1b15", surfaceRaised: "#38251c", text: "#fff0e7", textMuted: "#c5aa9b", border: "#a98470", customBackgroundPath: null, backgroundImageOpacity: 24 })
  })
]);

const COLOR_KEYS = ["accent", "background", "sidebar", "surface", "surfaceRaised", "text", "textMuted", "border"];
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function normalizeAppearanceSettings(input) {
  const source = input && typeof input === "object" ? input : {};
  const normalized = {};
  for (const key of COLOR_KEYS) {
    const value = source[key];
    normalized[key] = typeof value === "string" && HEX_COLOR.test(value)
      ? value.toLowerCase()
      : DEFAULT_APPEARANCE_SETTINGS[key];
  }
  const backgroundPath = source.customBackgroundPath;
  normalized.customBackgroundPath = typeof backgroundPath === "string" && /^assets\/workspace-background-[a-z0-9-]+\.(?:png|jpe?g|webp)$/i.test(backgroundPath)
    ? backgroundPath
    : null;
  const opacity = Number(source.backgroundImageOpacity);
  normalized.backgroundImageOpacity = Number.isFinite(opacity)
    ? Math.min(100, Math.max(0, Math.round(opacity)))
    : DEFAULT_APPEARANCE_SETTINGS.backgroundImageOpacity;
  return normalized;
}

export function appearanceSettingsEqual(left, right) {
  const a = normalizeAppearanceSettings(left);
  const b = normalizeAppearanceSettings(right);
  return COLOR_KEYS.every((key) => a[key] === b[key])
    && a.customBackgroundPath === b.customBackgroundPath
    && a.backgroundImageOpacity === b.backgroundImageOpacity;
}

export function appearanceToCssVariables(input) {
  const settings = normalizeAppearanceSettings(input);
  const accent = hexToRgb(settings.accent);
  return {
    "--tw-bg": settings.background,
    "--tw-sidebar": settings.sidebar,
    "--tw-surface": settings.surface,
    "--tw-surface-raised": settings.surfaceRaised,
    "--tw-surface-hover": mix(settings.surfaceRaised, settings.text, 0.055),
    "--tw-surface-deep": mix(settings.background, settings.surface, 0.46),
    "--tw-border": rgba(settings.border, 0.14),
    "--tw-border-strong": rgba(settings.border, 0.24),
    "--tw-text": settings.text,
    "--tw-text-muted": settings.textMuted,
    "--tw-text-dim": mix(settings.textMuted, settings.background, 0.25),
    "--tw-accent": settings.accent,
    "--tw-accent-rgb": `${accent.r}, ${accent.g}, ${accent.b}`,
    "--tw-accent-soft": rgba(settings.accent, 0.14),
    "--tw-accent-light": mix(settings.accent, "#ffffff", 0.28),
    "--tw-accent-deep": mix(settings.accent, "#000000", 0.22),
    "--tw-accent-contrast": contrastForeground(settings.accent),
    "--tw-accent-border": rgba(settings.accent, 0.24),
    "--tw-shadow": "0 16px 50px rgba(0, 0, 0, 0.26)"
  };
}

function hexToRgb(hex) {
  const value = hex.replace("#", "");
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16)
  };
}

function rgbToHex({ r, g, b }) {
  return `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

function mix(first, second, amount) {
  const a = hexToRgb(first);
  const b = hexToRgb(second);
  return rgbToHex({
    r: a.r + (b.r - a.r) * amount,
    g: a.g + (b.g - a.g) * amount,
    b: a.b + (b.b - a.b) * amount
  });
}

function contrastForeground(hex) {
  const { r, g, b } = hexToRgb(hex);
  const linear = (channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.4 ? "#17121f" : "#ffffff";
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
