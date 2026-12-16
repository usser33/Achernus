export type WorkspaceSkinId = "achernus" | "emerald-citadel";

export interface WorkspaceSkinDefinition {
  id: WorkspaceSkinId;
  name: string;
  edition: "DEFAULT" | "STANDARD" | "EXPERIMENTAL";
  description: string;
  preview: readonly [string, string, string, string];
  experimental: boolean;
}

export const DEFAULT_WORKSPACE_SKIN: WorkspaceSkinId;
export const LEGACY_DEFAULT_WORKSPACE_SKIN: WorkspaceSkinId;
export const WORKSPACE_SKINS: ReadonlyArray<Readonly<WorkspaceSkinDefinition>>;
export function normalizeWorkspaceSkin(value: unknown): WorkspaceSkinId;
export function getInitialWorkspaceSkin(value: unknown, isFirstInstall: boolean): WorkspaceSkinId;
export function getWorkspaceSkin(value: unknown): Readonly<WorkspaceSkinDefinition>;
