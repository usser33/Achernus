export interface WorkspaceLockSettings {
  enabled: boolean;
  salt: string | null;
  verifier: string | null;
  iterations: number;
  lockOnStartup: boolean;
  idleTimeoutMinutes: number;
}

export interface WorkspaceLockSnapshot extends WorkspaceLockSettings {
  configured: boolean;
  locked: boolean;
}

export const DEFAULT_WORKSPACE_LOCK_SETTINGS: Readonly<WorkspaceLockSettings>;
export function normalizeWorkspaceLockSettings(value: unknown): WorkspaceLockSettings;

export class WorkspaceLockService {
  constructor(settings: unknown, saveSettings: (settings: WorkspaceLockSettings) => Promise<void>, cryptoProvider?: Crypto);
  hasPassword(): boolean;
  isLocked(): boolean;
  getSnapshot(): WorkspaceLockSnapshot;
  subscribe(listener: (snapshot: WorkspaceLockSnapshot) => void): () => void;
  setupPassword(password: string, confirmation: string): Promise<void>;
  unlock(password: string): Promise<boolean>;
  lock(): void;
  changePassword(currentPassword: string, nextPassword: string, confirmation: string): Promise<void>;
  disable(password: string): Promise<void>;
  updatePreferences(patch: Partial<Pick<WorkspaceLockSettings, "lockOnStartup" | "idleTimeoutMinutes">>): Promise<void>;
  dispose(): void;
}
