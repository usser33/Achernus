# Achernus 2.0.0 — Release Checklist

## Source and metadata

- [x] Integrate the Custom Pages/Workspace Studio/Review feature line with the Qubit Graph/Community Feedback feature line.
- [x] Preserve the `task-workspace` plugin ID for installation and data continuity.
- [x] Set `manifest.json`, `package.json`, and `package-lock.json` to `2.0.0`.
- [x] Update the in-app version indicator to `v2.0.0`.
- [x] Document the 2.0 modules and release status in `README.md`.
- [x] Add `RELEASE-NOTES-v2.0.0.md`.
- [ ] Review the final integrated GitHub Actions run for this exact commit.
- [ ] Add the final screenshots to `docs/` and verify their rendering on GitHub.

## Build and manual validation

- [ ] Run `npm ci` from the release source.
- [ ] Run `npm test` and `npm run test:timezones`.
- [ ] Run `npm run build` and verify `main.js` and `styles.css` are regenerated.
- [ ] Test a fresh installation in Obsidian.
- [ ] Test an upgrade over an existing `task-workspace` installation and verify existing workspace data remains available.
- [ ] Test key 2.0 areas: Custom Pages, Workspace Navigator, Browser, Habits, Daily Timeline, Qubit Graph Classic/Cluster, Review/FSRS, Workspace Studio widgets, and appearance skins.

## GitHub publication

- [ ] Confirm the final integration branch and exact commit SHA.
- [ ] Create the GitHub Release tagged `2.0.0` only after the manual Obsidian validation is complete.
- [ ] Attach the production `main.js`, `manifest.json`, and `styles.css` to the release.
- [ ] Review README screenshots and release notes on GitHub.

Do not publish this candidate as a stable release until all unchecked validation and publication items are complete.
