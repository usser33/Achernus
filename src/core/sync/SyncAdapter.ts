import type { SyncChange } from "../models/entities";

export interface SyncPullResult {
  changes: unknown[];
  cursor: string | null;
}

/** Future contract only. No network or cloud synchronization is implemented in this release. */
export interface SyncAdapter {
  readonly providerId: string;
  connect(): Promise<void>;
  push(changes: SyncChange[]): Promise<void>;
  pull(cursor: string | null): Promise<SyncPullResult>;
  disconnect(): Promise<void>;
}
