# Public release checklist

The public-facing README, manifest metadata, package metadata, and MIT license are prepared. The public source repository exists at https://github.com/usser33/Achernus. No GitHub Release has been published yet, and Achernus has not been submitted to the Obsidian Community Plugins directory.

## Required before submission

- [x] Choose and add the root MIT `LICENSE` for Achernus (copyright 2026 usser33).
- [x] Set the public name to `Achernus` and author to `usser33`.
- [x] Keep the existing plugin ID `task-workspace` for installation and local-data continuity.
- [x] Add the required `isDesktopOnly` manifest field and align `manifest.json` with `package.json`.
- [x] Document the implemented modules, features, storage model, backup behavior, and Workspace Lock security boundary in `README.md`.
- [x] Embed built-in logo, Sanctuary, and Emerald Citadel media into `main.js` with esbuild's `dataurl` loader; community installation must not depend on a separate `assets/` folder.
- [x] Keep user-uploaded workspace backgrounds as runtime-created files under the plugin assets namespace; create that folder on demand.
- [x] Create the public GitHub repository and push the initial source tree.
- [ ] Commit and push the built-in asset bundling changes from this preparation update.
- [ ] Run `npm.cmd install`, commit the generated `package-lock.json` for reproducible installs, then run `npm.cmd test` and `npm.cmd run build` on the release source. Confirm `main.js` embeds the built-in media and no extra static asset attachments are needed.
- [ ] Test the generated build inside Obsidian, including a fresh vault and an upgrade over the existing `task-workspace` installation.
- [x] Add README references for `docs/Screenshot1.png` and `docs/Screenshot2.png` directly below the opening paragraph. The screenshot files themselves are intentionally not included in this preparation ZIP; add them to `docs/` before pushing.
- [ ] Add the final `Screenshot1.png` and `Screenshot2.png` files to `docs/` and review their rendering on GitHub.
- [ ] Create a GitHub release tagged `1.8.0`, matching `manifest.json`, and attach `main.js`, `manifest.json`, and `styles.css` only.
- [ ] Submit the repository through the Obsidian Community directory and address review feedback.

## Identity decisions

- Display name: `Achernus`.
- Author: `usser33`.
- Plugin ID: `task-workspace` (retained to preserve continuity with existing installations and their local plugin-data namespace).
- Version: `1.8.0`.
- Minimum Obsidian version: `1.5.0`.
- Desktop-only: `false`.
- License: MIT.

Do not treat this preparation package as a published release. The production build and in-Obsidian compatibility checks remain outstanding.
