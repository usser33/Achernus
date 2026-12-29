import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { WorkspaceLockService, normalizeWorkspaceLockSettings } from "../src/domain/security/workspace-lock.mjs";

const createService = (settings = null, saved = {}) => new WorkspaceLockService(settings, async (next) => { Object.assign(saved, next); }, webcrypto);

test("Workspace Lock stores a salted PBKDF2 verifier, never the plaintext password", async () => {
  const saved = {};
  const service = createService(null, saved);
  await service.setupPassword("correct horse battery", "correct horse battery");
  assert.equal(service.hasPassword(), true);
  assert.equal(service.isLocked(), false);
  assert.equal(saved.enabled, true);
  assert.equal(typeof saved.salt, "string");
  assert.equal(typeof saved.verifier, "string");
  assert.equal(saved.iterations, 310000);
  assert.equal(JSON.stringify(saved).includes("correct horse battery"), false);
  assert.equal(await service.verifyPassword("correct horse battery"), true);
  assert.equal(await service.verifyPassword("incorrect password"), false);
  service.dispose();
});

test("Workspace Lock requires a password on startup when configured", async () => {
  const saved = {};
  const setup = createService(null, saved);
  await setup.setupPassword("my secure password", "my secure password");
  const restarted = createService(saved, {});
  assert.equal(restarted.isLocked(), true);
  assert.equal(await restarted.unlock("wrong password"), false);
  assert.equal(restarted.isLocked(), true);
  assert.equal(await restarted.unlock("my secure password"), true);
  assert.equal(restarted.isLocked(), false);
  restarted.lock();
  assert.equal(restarted.isLocked(), true);
  setup.dispose();
  restarted.dispose();
});

test("Workspace Lock persists startup and inactivity preferences", async () => {
  const saved = {};
  const service = createService(null, saved);
  await service.setupPassword("another strong password", "another strong password");
  await service.updatePreferences({ lockOnStartup: false, idleTimeoutMinutes: 5 });
  assert.equal(saved.lockOnStartup, false);
  assert.equal(saved.idleTimeoutMinutes, 5);
  const restarted = createService(saved, {});
  assert.equal(restarted.isLocked(), false);
  assert.equal(restarted.getSnapshot().idleTimeoutMinutes, 5);
  service.dispose();
  restarted.dispose();
});

test("Workspace Lock supports password changes and disables only after confirmation", async () => {
  const saved = {};
  const service = createService(null, saved);
  await service.setupPassword("first secure password", "first secure password");
  await assert.rejects(() => service.changePassword("wrong", "second secure password", "second secure password"), /current password is incorrect/i);
  await service.changePassword("first secure password", "second secure password", "second secure password");
  assert.equal(await service.verifyPassword("first secure password"), false);
  assert.equal(await service.verifyPassword("second secure password"), true);
  await assert.rejects(() => service.disable("wrong"), /password is incorrect/i);
  await service.disable("second secure password");
  assert.equal(service.hasPassword(), false);
  assert.equal(service.isLocked(), false);
  assert.equal(saved.enabled, false);
  service.dispose();
});

test("Workspace Lock validates password length and confirmation", async () => {
  const service = createService();
  await assert.rejects(() => service.setupPassword("short", "short"), /at least 8 characters/i);
  await assert.rejects(() => service.setupPassword("long enough password", "does not match"), /confirmation does not match/i);
  service.dispose();
});

test("Workspace Lock ignores malformed persisted settings", () => {
  const normalized = normalizeWorkspaceLockSettings({ enabled: true, salt: "x", verifier: "y", lockOnStartup: true, idleTimeoutMinutes: 7 });
  assert.equal(normalized.enabled, false);
  assert.equal(normalized.salt, null);
  assert.equal(normalized.verifier, null);
  assert.equal(normalized.idleTimeoutMinutes, 0);
});
