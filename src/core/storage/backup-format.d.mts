import type { WorkspaceSnapshot } from '../models/entities';

export const BACKUP_FORMAT: 'task-workspace-backup';
export const BACKUP_FORMAT_VERSION: 1;
export function parseBackup(
  raw: string,
  defaults?: { statuses?: WorkspaceSnapshot['statuses']; priorities?: WorkspaceSnapshot['priorities'] }
): WorkspaceSnapshot;
