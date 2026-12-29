# Achernus v1.8.0 — Pomodoro Forest

## Added
- Added a Pomodoro focus panel inside Time Tracking with 15, 25, 45 and 60 minute presets, task association, focus intention, live countdown and progress ring.
- Completed focus sessions grow a persistent tree in the personal Forest. Tree history is reconstructed from completed Pomodoro TimeEntries, so the grove survives restarts and is covered by existing workspace backup/sync paths.
- Active sessions resume from their saved start timestamp; a completed session is closed at its planned end even if Achernus was not open at that moment.
- Interrupted focus sessions save the real time worked and appear in tracked-time analytics, but do not grow a tree.
- Time Tracking exposes Pomodoro focus minutes, completed sessions and lifetime focus alongside its existing tracked-time dashboard.
- Analytics exposes Pomodoro focus minutes, session counts, lifetime tree count and focus time by trend bucket; the main tracked-time totals continue to include Pomodoro entries without double-counting.
- Pomodoro metadata is stored in the existing TimeEntry.note field; no database schema migration is required. The UI hides the internal marker and preserves it when editing a session note.

## Validation
- Full Node test suite: 338 passing tests.
- Focus-session service tests cover exact-duration completion, interrupted sessions and premature completion rejection.
- Analytics and Time Tracking dashboard tests verify Pomodoro minutes flow through existing tracked-time calculations.
- CSS standalone bundle regenerated.
- Full TypeScript/esbuild build was not run in this environment because npm dependency installation timed out; run `npm.cmd install` followed by `npm.cmd run build` in Windows PowerShell.
