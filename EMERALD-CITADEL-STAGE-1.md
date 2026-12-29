# Emerald Citadel — Stage 1

## Starting point

This experimental branch is based on `achernus-v1.8.0-entropy-garden-replacement-symbols.zip`. The backup archive is not modified.

## Delivered

- Added a separate workspace-skin registry with `achernus` as the default and `emerald-citadel` as an experimental skin.
- Added a **Visual skins** selector to Global Appearance.
- Persisted the selected skin in the plugin's existing settings payload under `workspaceSkin`; no database schema or task/project records are changed.
- Existing workspaces without this key normalize to the original Achernus identity.
- Added a root `data-skin` attribute and a non-interactive atmospheric background layer that only mounts for Emerald Citadel.
- Added a separate skin stylesheet, imported after the original styles, so the experimental rules cannot leak into the standard identity.
- Established the first visual language: near-black forest surfaces, aged-bronze outlines, emerald accent and glow, Gothic display headings, dark topbar/sidebar, navigation states, progress card, overview surfaces and telemetry treatment.
- Generated an original fortress panorama in WebP format and added an SVG bronze-frame asset for the detailed panel-frame pass.

## Palette behavior

Emerald Citadel supplies its own semantic color tokens while active. The user's existing custom appearance palette is not rewritten; it becomes active again when switching back to the standard Achernus skin. This avoids destructive palette replacement and keeps skin selection independent from saved customization.

## Asset paths

- `assets/skins/emerald-citadel/fortress-panorama.webp`
- `assets/skins/emerald-citadel/bronze-frame.svg`

The SVG frame asset is prepared but not yet applied as a nine-slice border to every panel. That will be calibrated during the Dashboard refinement so ornamental borders do not unexpectedly shrink content or break responsive layouts.

## Validation

- Full Node test suite: 425 passed, 0 failed.
- Standalone CSS generation: completed.
- Skin registry and build script syntax checks: completed.
- TypeScript production build: not completed in this container because the project dependencies (including `@types/node`) are not installed here. Run a fresh `npm.cmd install` before `npm.cmd run build` on Windows.
- Runtime appearance inside Obsidian has not yet been visually verified. This stage establishes the skin infrastructure and first-pass shell styling; it is not the final pixel-matched dashboard pass.

## Next stage

Refine the Dashboard against the supplied reference: panoramic Welcome panel, ornate nine-slice frames with calibrated insets, project hero treatment, four KPI instruments, Quick Actions, Task Status Overview, Aura rail and lower telemetry console. Then carry the same component language through the remaining modules.
