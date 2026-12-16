# Achernus 1.8.2

## Changes

- Changed the Obsidian ribbon and workspace-view icon from the generic checkmark to Lucide `castle`.
- Fixed standard-skin sidebar layout stability by keeping the lower status footer anchored while the navigation area handles scrolling. Emerald Citadel layout remains separately styled.
- Made Emerald Citadel the default for genuinely new installations. Existing installations without a saved skin preference retain the former silver-black Achernus default, and explicit user selections are preserved.
- Updated the appearance selector to identify Emerald Citadel as the default skin rather than an experimental skin.
- Reworked skin selection into explicit **Apply skin** actions instead of making the entire preview card the action target. The active skin is marked **Currently active**; applying feedback, disabled states and keyboard focus are provided.
- Prevented overlapping skin-apply operations and kept error feedback visible when a preference cannot be saved.
- Relaxed the README metadata regression test to verify semantic structure rather than exact whitespace.
- Removed a duplicated first-run persistence write for the default skin.

## Compatibility and data

- No task, project, note, CRM, scheduling, or time-tracking data migrations are introduced.
- Existing saved skin preferences are preserved.
- The default skin choice is persisted on first launch so it remains stable on subsequent reloads.
- The source test suite passes 471 tests. `styles.css` was regenerated; `main.js` still needs a local production build because dependency installation timed out in the packaging environment.
