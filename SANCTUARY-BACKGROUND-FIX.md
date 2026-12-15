# Sanctuary background fix

- Resolve `assets/sanctuary-background.png` with Obsidian's `vault.adapter.getResourcePath()` in `main.ts`.
- Pass the resolved resource URL through `TaskWorkspaceView` and `TaskWorkspaceApp` to `SanctuaryView`.
- Apply the resolved URL inline to the art layer so the background is not resolved relative to the injected stylesheet.
- Move the art and vignette layers to z-index 0 and 1 within Sanctuary's isolated stacking context, above the host background.

# Mission Gauges layout refinement

- Keep the existing two-gauge model and shared live metrics.
- Anchor Weekly Delivery on the far left and Milestone Progress on the far right.
- Increase gauge dimensions modestly and preserve the SVG's native 176:104 aspect ratio.
- Add a low-contrast U-shaped bridge curve between the gauges to fill and soften the central negative space.
- Preserve the independent minimize control and responsive widths.
- Preserve the agreed 25px Focus Strip midpoint and transparent day hit targets.
