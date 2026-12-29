import React, { useEffect, useRef, useState, type FormEvent } from "react";
import type { WorkspaceLockService, WorkspaceLockSnapshot } from "../domain/security/workspace-lock.mjs";

interface BoundaryProps {
  lockService: WorkspaceLockService;
  children: React.ReactNode;
}

export function WorkspaceLockBoundary({ lockService, children }: BoundaryProps) {
  const [snapshot, setSnapshot] = useState<WorkspaceLockSnapshot>(() => lockService.getSnapshot());
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lastActivityRef = useRef(0);

  useEffect(() => lockService.subscribe(setSnapshot), [lockService]);

  useEffect(() => {
    if (snapshot.locked || snapshot.idleTimeoutMinutes <= 0) return;
    let timer = 0;
    const timeoutMs = snapshot.idleTimeoutMinutes * 60_000;
    const reset = () => {
      const now = Date.now();
      if (now - lastActivityRef.current < 500) return;
      lastActivityRef.current = now;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => lockService.lock(), timeoutMs);
    };
    const events: Array<keyof DocumentEventMap> = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "input"];
    events.forEach((eventName) => document.addEventListener(eventName, reset, { passive: true, capture: true }));
    reset();
    return () => {
      window.clearTimeout(timer);
      events.forEach((eventName) => document.removeEventListener(eventName, reset, { capture: true }));
    };
  }, [lockService, snapshot.locked, snapshot.idleTimeoutMinutes]);

  const submitUnlock = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      const unlocked = await lockService.unlock(password);
      if (!unlocked) setError("Incorrect password. Try again.");
      else setPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not verify the password.");
    } finally {
      setBusy(false);
    }
  };

  return snapshot.locked ? (
    <div className="tw-root tw-lock-screen" role="dialog" aria-modal="true" aria-labelledby="tw-lock-title">
      <div className="tw-lock-card">
        <div className="tw-lock-emblem" aria-hidden="true">◈</div>
        <div className="tw-lock-brand">ACHERNUS</div>
        <div className="tw-lock-brand-subtitle">PERSONAL OPERATIONS</div>
        <div className="tw-lock-divider" />
        <div className="tw-lock-eyebrow">WORKSPACE ACCESS CONTROL</div>
        <h1 id="tw-lock-title">Workspace Locked</h1>
        <p>Enter your password to return to your workspace.</p>
        <form onSubmit={(event) => void submitUnlock(event)} className="tw-lock-form">
          <label className="tw-lock-label" htmlFor="tw-lock-password">PASSWORD</label>
          <input id="tw-lock-password" className="tw-field-input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" autoFocus placeholder="Enter your password" />
          {error && <div className="tw-lock-error" role="alert">{error}</div>}
          <button type="submit" className="tw-primary-button" disabled={!password || busy}>{busy ? "Verifying…" : "UNLOCK WORKSPACE"}</button>
        </form>
        <div className="tw-lock-footer">LOCAL ACCESS CONTROL · OBSIDIAN REMAINS AVAILABLE</div>
      </div>
    </div>
  ) : <>{children}</>;
}

interface SecurityProps {
  lockService: WorkspaceLockService;
}

export function WorkspaceSecurityView({ lockService }: SecurityProps) {
  const [snapshot, setSnapshot] = useState<WorkspaceLockSnapshot>(() => lockService.getSnapshot());
  const [setupPassword, setSetupPassword] = useState("");
  const [setupConfirmation, setSetupConfirmation] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [nextConfirmation, setNextConfirmation] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => lockService.subscribe(setSnapshot), [lockService]);

  const run = async (action: () => Promise<void>, successMessage: string) => {
    setBusy(true); setError(""); setMessage("");
    try { await action(); setMessage(successMessage); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The security setting could not be saved."); }
    finally { setBusy(false); }
  };

  const createPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await lockService.setupPassword(setupPassword, setupConfirmation);
      setSetupPassword(""); setSetupConfirmation("");
    }, "Workspace Lock is enabled. You can lock Achernus at any time.");
  };

  const changePassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await lockService.changePassword(currentPassword, nextPassword, nextConfirmation);
      setCurrentPassword(""); setNextPassword(""); setNextConfirmation("");
    }, "Your Workspace Lock password has been changed.");
  };

  const disableLock = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await lockService.disable(disablePassword);
      setDisablePassword("");
    }, "Workspace Lock has been disabled.");
  };

  return (
    <div className="tw-page tw-security-page">
      <div className="tw-page-heading">
        <div><div className="tw-eyebrow">SYSTEM / SECURITY</div><h1>Security &amp; Access</h1><p>Control access to your Achernus workspace.</p></div>
        {snapshot.configured && <button type="button" className="tw-secondary-button" onClick={() => lockService.lock()}>⌑ Lock now</button>}
      </div>
      {error && <div className="tw-error" role="alert">{error}</div>}
      {message && <div className="tw-success" role="status">{message}</div>}

      {!snapshot.configured ? (
        <section className="tw-panel tw-security-card">
          <div className="tw-security-card-heading"><span className="tw-security-icon">◈</span><div><h2>Enable Workspace Lock</h2><p>Create a password to protect access to Achernus.</p></div></div>
          <form className="tw-security-form" onSubmit={createPassword}>
            <label className="tw-field-label">NEW PASSWORD<input className="tw-field-input" type="password" value={setupPassword} onChange={(event) => setSetupPassword(event.target.value)} autoComplete="new-password" minLength={8} placeholder="At least 8 characters" /></label>
            <label className="tw-field-label">CONFIRM PASSWORD<input className="tw-field-input" type="password" value={setupConfirmation} onChange={(event) => setSetupConfirmation(event.target.value)} autoComplete="new-password" minLength={8} placeholder="Enter the password again" /></label>
            <button type="submit" className="tw-primary-button" disabled={busy || setupPassword.length < 8 || !setupConfirmation}>Enable Workspace Lock</button>
          </form>
          <div className="tw-security-notice"><strong>Important</strong><p>Workspace Lock is an access barrier for the Achernus interface. It does not encrypt your vault files or local database; those remain accessible to someone with direct file or database access.</p></div>
        </section>
      ) : (
        <>
          <section className="tw-panel tw-security-card">
            <div className="tw-security-card-heading"><span className="tw-security-icon is-active">✓</span><div><h2>Workspace Lock is enabled</h2><p>Your Achernus interface requires your password when the selected lock conditions are met. The default startup lock takes effect after the next plugin reload.</p></div><span className="tw-security-status">ACTIVE</span></div>
            <div className="tw-security-preferences">
              <label className="tw-security-toggle"><span><strong>Lock on startup</strong><small>Require your password when Achernus loads.</small></span><input type="checkbox" checked={snapshot.lockOnStartup} onChange={(event) => void run(() => lockService.updatePreferences({ lockOnStartup: event.target.checked }), "Startup lock preference saved.")} /></label>
              <label className="tw-security-idle"><span><strong>Auto-lock after inactivity</strong><small>Lock Achernus when there is no interaction.</small></span><select className="tw-field-input" value={String(snapshot.idleTimeoutMinutes)} onChange={(event) => void run(() => lockService.updatePreferences({ idleTimeoutMinutes: Number(event.target.value) }), "Auto-lock preference saved.")}><option value="0">Off</option><option value="1">1 minute</option><option value="5">5 minutes</option><option value="10">10 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option></select></label>
            </div>
            <button type="button" className="tw-primary-button tw-security-lock-now" onClick={() => lockService.lock()}>⌑ Lock Achernus now</button>
          </section>

          <section className="tw-panel tw-security-card">
            <div className="tw-security-card-heading"><span className="tw-security-icon">↻</span><div><h2>Change password</h2><p>Set a new password for future unlocks.</p></div></div>
            <form className="tw-security-form" onSubmit={changePassword}>
              <label className="tw-field-label">CURRENT PASSWORD<input className="tw-field-input" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" /></label>
              <label className="tw-field-label">NEW PASSWORD<input className="tw-field-input" type="password" value={nextPassword} onChange={(event) => setNextPassword(event.target.value)} autoComplete="new-password" minLength={8} /></label>
              <label className="tw-field-label">CONFIRM NEW PASSWORD<input className="tw-field-input" type="password" value={nextConfirmation} onChange={(event) => setNextConfirmation(event.target.value)} autoComplete="new-password" minLength={8} /></label>
              <button type="submit" className="tw-secondary-button" disabled={busy || !currentPassword || nextPassword.length < 8 || !nextConfirmation}>Change password</button>
            </form>
          </section>

          <section className="tw-panel tw-security-card tw-security-disable-card">
            <div className="tw-security-card-heading"><span className="tw-security-icon">!</span><div><h2>Disable Workspace Lock</h2><p>Remove the password requirement. Your workspace data will remain unchanged.</p></div></div>
            <form className="tw-security-inline-form" onSubmit={disableLock}>
              <input className="tw-field-input" type="password" value={disablePassword} onChange={(event) => setDisablePassword(event.target.value)} autoComplete="current-password" placeholder="Confirm your current password" />
              <button type="submit" className="tw-danger-button" disabled={busy || !disablePassword}>Disable lock</button>
            </form>
          </section>
          <div className="tw-security-notice"><strong>Privacy note</strong><p>This feature protects the Achernus interface only. It is not encryption: files in your Obsidian vault, IndexedDB records and plugin data are not encrypted. If you forget your password, remove workspaceLockSettings from Achernus plugin data to reset the access gate; your workspace records are not deleted.</p></div>
        </>
      )}
    </div>
  );
}
