export interface AppearanceSettings {
  accent: string;
  background: string;
  sidebar: string;
  surface: string;
  surfaceRaised: string;
  text: string;
  textMuted: string;
  border: string;
  customBackgroundPath: string | null;
  backgroundImageOpacity: number;
}

export interface AppearancePreset {
  id: string;
  name: string;
  description: string;
  settings: Readonly<AppearanceSettings>;
}

export const DEFAULT_APPEARANCE_SETTINGS: Readonly<AppearanceSettings>;
export const APPEARANCE_PRESETS: ReadonlyArray<AppearancePreset>;
export function normalizeAppearanceSettings(input: unknown): AppearanceSettings;
export function appearanceSettingsEqual(left: unknown, right: unknown): boolean;
export function appearanceToCssVariables(input: unknown): Record<string, string>;
