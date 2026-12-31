export interface ObjectGraphSettings {
  enabled: boolean;
  includeArchived: boolean;
  visibleNodeLimit: number;
}
export const DEFAULT_OBJECT_GRAPH_SETTINGS: Readonly<ObjectGraphSettings>;
export function normalizeObjectGraphSettings(value: unknown): ObjectGraphSettings;
