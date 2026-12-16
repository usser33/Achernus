# Achernus 1.8.2

## Changes

- Changed the Obsidian ribbon and workspace-view icon from the generic checkmark to Lucide `castle`.
- Fixed standard-skin sidebar layout stability by keeping the lower status footer anchored while the navigation area handles scrolling. Emerald Citadel layout remains separately styled.
- Made Emerald Citadel the default for genuinely new installations. Existing installations without a saved skin preference retain the former silver-black Achernus default, and explicit user selections are preserved.
- Updated the appearance selector to identify Emerald Citadel as the default skin rather than an experimental skin.

## Compatibility and data

- No task, project, note, CRM, scheduling, or time-tracking data migrations are introduced.
- Existing saved skin preferences are preserved.
- The default skin choice is persisted on first launch so it remains stable on subsequent reloads.
