export type WorkspaceSkinId = "achernus" | "emerald-citadel" | "black-amoled" | "white-amoled";

export interface WorkspaceSkinDefinition {
  id: WorkspaceSkinId;
  name: string;
  edition: "DEFAULT" | "STANDARD" | "EXPERIMENTAL";
  description: string;
  preview: readonly [string, string, string, string];
  experimental: boolean;
  locked?: false;
}

export interface LockedWorkspaceSkinDefinition {
  id: "amethyst";
  name: string;
  edition: "COMING SOON";
  description: string;
  preview: readonly [string, string, string, string];
  experimental: false;
  locked: true;
}

export type SkinSelectorEntry = WorkspaceSkinDefinition | LockedWorkspaceSkinDefinition;

export const DEFAULT_WORKSPACE_SKIN: WorkspaceSkinId;
export const LEGACY_DEFAULT_WORKSPACE_SKIN: WorkspaceSkinId;
export const WORKSPACE_SKINS: ReadonlyArray<Readonly<WorkspaceSkinDefinition>>;
export const SKIN_SELECTOR_ENTRIES: ReadonlyArray<Readonly<SkinSelectorEntry>>;
export function normalizeWorkspaceSkin(value: unknown): WorkspaceSkinId;
export function getInitialWorkspaceSkin(value: unknown, isFirstInstall: boolean): WorkspaceSkinId;
export function getWorkspaceSkin(value: unknown): Readonly<WorkspaceSkinDefinition>;
