export type VaultGraphScopeMode = "none" | "folders" | "vault";
export interface ObjectGraphSettings {
  enabled: boolean;
  includeArchived: boolean;
  visibleNodeLimit: number;
  vaultEnabled: boolean;
  vaultScope: VaultGraphScopeMode;
  vaultFolders: string[];
}
export const DEFAULT_OBJECT_GRAPH_SETTINGS: Readonly<ObjectGraphSettings>;
export function normalizeObjectGraphSettings(value: unknown): ObjectGraphSettings;
