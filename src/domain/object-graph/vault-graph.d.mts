import type { ObjectGraphSnapshot } from "./object-graph.mjs";

export interface VaultGraphRecord {
  path: string;
  title: string;
  folder: string;
  updatedAt: number;
  sizeBytes: number;
  links: string[];
  achernusNoteId: string | null;
  achernusProjectId: string | null;
  achernusRelatedTaskIds: string[];
}
export function buildVaultObjectGraph(records: VaultGraphRecord[]): ObjectGraphSnapshot;
export function mergeObjectGraphSnapshots(nativeSnapshot: ObjectGraphSnapshot, vaultSnapshot?: ObjectGraphSnapshot | null): ObjectGraphSnapshot;
