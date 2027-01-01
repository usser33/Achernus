export type VaultGraphScopeMode = "none" | "folders" | "vault";
export type ObjectGraphAppearance = "cluster" | "classic";
export interface ObjectGraphSettings {
  enabled: boolean;
  includeArchived: boolean;
  appearance: ObjectGraphAppearance;
  visibleNodeLimit: number;
  vaultEnabled: boolean;
  vaultScope: VaultGraphScopeMode;
  vaultFolders: string[];
}
export const DEFAULT_OBJECT_GRAPH_SETTINGS: Readonly<ObjectGraphSettings>;
export function normalizeObjectGraphSettings(value: unknown): ObjectGraphSettings;
