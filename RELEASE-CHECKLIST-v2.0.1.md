# Achernus 2.0.1 - Release Checklist

## Source and metadata
- [ ] Confirm the source checkout is synchronized with `origin/main` (including commit `9aed900510ccc08a1402d513503f6057828a7979`).
- [ ] Verify `manifest.json` and `package.json` both report `2.0.1`.
- [ ] Synchronize `package-lock.json` with `npm.cmd install --package-lock-only --ignore-scripts`.
- [ ] Review `README.md` and `RELEASE-NOTES-v2.0.1.md`.

## Validation
- [ ] Run `npm.cmd run build`.
- [ ] Run `npm.cmd test`.
- [ ] Run `npm.cmd run test:timezones`.
- [ ] Install the generated build in a fresh Obsidian vault.
- [ ] Test upgrading an existing Achernus installation and verify workspace data remains available.
- [ ] Re-run the Obsidian Community Plugins review.
- [ ] Confirm no new TypeScript or lint errors were introduced.

## GitHub publication
- [ ] Commit the release metadata and test updates.
- [ ] Create tag `2.0.1` on the validated commit.
- [ ] Publish GitHub Release `Achernus 2.0.1 - Compatibility & Quality Update`.
- [ ] Attach `main.js`, `manifest.json`, and `styles.css`.
- [ ] Verify the release assets and tag match the manifest version.

Do not publish until the build, tests, and manual Obsidian checks are complete.
