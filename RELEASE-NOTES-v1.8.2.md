# Achernus 1.8.2

## Changes

- Changed the Obsidian ribbon and workspace-view icon from the generic checkmark to Lucide `castle`.
- Fixed standard-skin sidebar layout stability by keeping the lower status footer anchored while the navigation area handles scrolling. Emerald Citadel layout remains separately styled.
- Made Emerald Citadel the default for genuinely new installations. Existing installations without a saved skin preference retain the former silver-black Achernus default, and explicit user selections are preserved.
- Reworked skin selection into explicit **Apply skin** actions instead of making the entire preview card the action target. The active skin is marked **Currently active**; applying feedback, disabled states and keyboard focus are provided.
- Added **Amethyst** to the skin selector as a locked future-skin preview, with a violet palette preview, lock indicator and **COMING SOON** label. It is excluded from the selectable and persisted skin registry and cannot be activated in this release.
- Prevented overlapping skin-apply operations and kept error feedback visible when a preference cannot be saved.
- Relaxed the README metadata regression test to verify semantic structure rather than exact whitespace.
- Removed a duplicated first-run persistence write for the default skin.

## Compatibility and data

- No task, project, note, CRM, scheduling, or time-tracking data migrations are introduced.
- Existing saved skin preferences are preserved.
- The default skin choice is persisted on first launch so it remains stable on subsequent reloads.
- The full source test suite passes **472 tests** (0 failures).
- `styles.css` was regenerated. `main.js` still requires a local production build before publishing.


## Follow-up visual update
- Black AMOLED is now the default visual skin for first-time installs. Existing installations retain their saved skin selection.
- Black AMOLED styling now extends into the Pomodoro fullscreen focus portal.
