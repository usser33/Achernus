# Workspace Lock

Workspace Lock is an access gate for the Achernus interface. It keeps the Achernus UI unmounted until the user enters the configured password, while the rest of Obsidian remains accessible.

## Included behavior

- Password setup and confirmation (minimum 8 characters).
- Salted PBKDF2-HMAC-SHA-256 password verifier (310,000 iterations); the plaintext password is never stored.
- Lock on plugin startup (enabled by default when a password is created).
- Optional auto-lock after 1, 5, 10, 15 or 30 minutes of inactivity.
- Manual lock from the Achernus top bar, Security & Access page, or Obsidian command palette (`Lock Achernus workspace`).
- Password change and password-confirmed disable.
- Backup export/restore and Quick Launcher commands are blocked while locked.
- Existing time-tracking entries continue accumulating. A background monitor completes a due Pomodoro while the Achernus UI is locked so its tree is still recorded.

## Important security boundary

Workspace Lock is **not encryption**. It protects against casual access through the Achernus interface, but does not encrypt the Obsidian vault, Markdown notes, IndexedDB database, or plugin data. Someone with direct access to those files or browser developer tools can still inspect the stored workspace data. The salted password verifier is also stored in plugin data and can be subjected to offline guessing; use a long, unique passphrase.

## Forgotten password recovery

If the password is forgotten, disable the gate by editing the Achernus plugin data file and removing the `workspaceLockSettings` property, then reload the plugin. This does not delete tasks, projects, time entries, or notes. Keep a backup of the plugin data file before editing it.

## Data compatibility

Workspace Lock does not change the Dexie schema, task/project records, note paths, or backup format. It only adds the `workspaceLockSettings` preference object to Obsidian plugin data.
