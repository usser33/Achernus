export const DEFAULT_WORKSPACE_LOCK_SETTINGS = Object.freeze({
  enabled: false,
  salt: null,
  verifier: null,
  iterations: 310000,
  lockOnStartup: true,
  idleTimeoutMinutes: 0
});

export function normalizeWorkspaceLockSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const salt = typeof source.salt === "string" && source.salt.length >= 16 ? source.salt : null;
  const verifier = typeof source.verifier === "string" && source.verifier.length >= 32 ? source.verifier : null;
  const configured = Boolean(salt && verifier);
  const iterations = Number.isInteger(source.iterations) ? Math.min(1_000_000, Math.max(100_000, source.iterations)) : DEFAULT_WORKSPACE_LOCK_SETTINGS.iterations;
  const allowedIdleTimeouts = new Set([0, 1, 5, 10, 15, 30]);
  const idleTimeoutMinutes = allowedIdleTimeouts.has(Number(source.idleTimeoutMinutes)) ? Number(source.idleTimeoutMinutes) : 0;
  return {
    enabled: configured && source.enabled !== false,
    salt,
    verifier,
    iterations,
    lockOnStartup: source.lockOnStartup !== false,
    idleTimeoutMinutes
  };
}

export class WorkspaceLockService {
  constructor(settings, saveSettings, cryptoProvider = globalThis.crypto) {
    this.settings = normalizeWorkspaceLockSettings(settings);
    this.saveSettings = saveSettings ?? (async () => undefined);
    this.cryptoProvider = cryptoProvider;
    this.listeners = new Set();
    this.unlocked = !(this.settings.enabled && this.settings.lockOnStartup);
    this.disposed = false;
  }

  hasPassword() {
    return Boolean(this.settings.enabled && this.settings.salt && this.settings.verifier);
  }

  isLocked() {
    return this.hasPassword() && !this.unlocked;
  }

  getSnapshot() {
    return { ...this.settings, configured: this.hasPassword(), locked: this.isLocked() };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  notify() {
    if (this.disposed) return;
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) listener(snapshot);
  }

  async setupPassword(password, confirmation) {
    this.validatePasswordPair(password, confirmation);
    if (this.hasPassword()) throw new Error("Workspace Lock is already configured. Change the existing password instead.");
    const salt = this.randomBytes(16);
    const verifier = await this.deriveVerifier(password, salt, this.settings.iterations);
    await this.persist({ ...this.settings, enabled: true, salt: bytesToBase64(salt), verifier, lockOnStartup: true });
    this.unlocked = true;
    this.notify();
  }

  async unlock(password) {
    if (!this.hasPassword()) return true;
    if (typeof password !== "string" || password.length === 0) return false;
    const expected = base64ToBytes(this.settings.verifier);
    const actual = base64ToBytes(await this.deriveVerifier(password, base64ToBytes(this.settings.salt), this.settings.iterations));
    if (!constantTimeEqual(expected, actual)) return false;
    this.unlocked = true;
    this.notify();
    return true;
  }

  lock() {
    if (!this.hasPassword() || this.isLocked()) return;
    this.unlocked = false;
    this.notify();
  }

  async changePassword(currentPassword, nextPassword, confirmation) {
    this.validatePasswordPair(nextPassword, confirmation);
    const valid = await this.verifyPassword(currentPassword);
    if (!valid) throw new Error("The current password is incorrect.");
    const salt = this.randomBytes(16);
    const verifier = await this.deriveVerifier(nextPassword, salt, this.settings.iterations);
    await this.persist({ ...this.settings, salt: bytesToBase64(salt), verifier });
    this.notify();
  }

  async disable(password) {
    const valid = await this.verifyPassword(password);
    if (!valid) throw new Error("The password is incorrect.");
    await this.persist({ ...DEFAULT_WORKSPACE_LOCK_SETTINGS, iterations: this.settings.iterations });
    this.unlocked = true;
    this.notify();
  }

  async updatePreferences(patch) {
    const next = normalizeWorkspaceLockSettings({ ...this.settings, ...patch });
    await this.persist(next);
    this.notify();
  }

  dispose() {
    this.disposed = true;
    this.listeners.clear();
  }

  async verifyPassword(password) {
    if (!this.hasPassword() || typeof password !== "string") return false;
    const expected = base64ToBytes(this.settings.verifier);
    const actual = base64ToBytes(await this.deriveVerifier(password, base64ToBytes(this.settings.salt), this.settings.iterations));
    return constantTimeEqual(expected, actual);
  }

  validatePasswordPair(password, confirmation) {
    if (typeof password !== "string" || password.length < 8) throw new Error("Use at least 8 characters for your password.");
    if (password !== confirmation) throw new Error("The password confirmation does not match.");
    if (!this.cryptoProvider?.subtle || !this.cryptoProvider?.getRandomValues) throw new Error("Web Crypto is unavailable in this Obsidian environment. Workspace Lock cannot be enabled safely.");
  }

  randomBytes(length) {
    if (!this.cryptoProvider?.getRandomValues) throw new Error("Secure random generation is unavailable.");
    return this.cryptoProvider.getRandomValues(new Uint8Array(length));
  }

  async deriveVerifier(password, salt, iterations) {
    if (!this.cryptoProvider?.subtle) throw new Error("Web Crypto is unavailable in this Obsidian environment.");
    const material = await this.cryptoProvider.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await this.cryptoProvider.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, material, 256);
    return bytesToBase64(new Uint8Array(bits));
  }

  async persist(settings) {
    const normalized = normalizeWorkspaceLockSettings(settings);
    await this.saveSettings(normalized);
    this.settings = normalized;
  }
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}
