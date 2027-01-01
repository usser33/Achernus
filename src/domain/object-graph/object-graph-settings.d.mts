export type VaultGraphScopeMode = "none" | "folders" | "vault";
export type ObjectGraphLayoutMode = "classic" | "cluster";
export interface ObjectGraphSettings {
  enabled: boolean;
  includeArchived: boolean;
  visibleNodeLimit: number;
  layoutMode: ObjectGraphLayoutMode;
  vaultEnabled: boolean;
  vaultScope: VaultGraphScopeMode;
  vaultFolders: string[];
}
export const DEFAULT_OBJECT_GRAPH_SETTINGS: Readonly<ObjectGraphSettings>;
export function normalizeObjectGraphSettings(value: unknown): ObjectGraphSettings;
