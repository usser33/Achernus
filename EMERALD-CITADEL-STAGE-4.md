# Emerald Citadel — Stage 4: Gothic Architecture & Heraldic Detail

## Scope

This stage extends the Stage 3 panorama/frame build with the architectural details visible in the user's dark-fantasy fortress reference. All new CSS remains scoped to `data-skin="emerald-citadel"`.

## Visual additions

- A full-height, stretch-safe Gothic pilaster SVG on both edges of the left navigation rail, with pointed capitals, fluted shafts, bronze grooves, carved diamond details, and emerald inlays.
- Two emerald lantern decorations around the workspace entrance, using a purpose-built brass-and-glass SVG with a green flame and glow.
- A redesigned navigation rail: stone/bronze background, engraved section dividers, jewel-like active indicators, inset metal button faces, and a framed workspace progress instrument.
- A more elaborate 9-slice bronze frame asset with heavier bevels, Gothic stepped arch corners, heraldic emerald escutcheons, acanthus/ivy engraving, and rivets.
- Stronger relief and inset shadows for Dashboard plates, KPI instruments, and the persistent telemetry console.
- Compact/mobile adjustments and non-interactive decorative layers (`pointer-events: none`).

## Runtime resource handling

The new pilaster and lantern images are resolved through `vault.adapter.getResourcePath()` and propagated into React as CSS custom properties. This avoids relying on relative CSS asset URLs inside Obsidian's webview.

## Preserved behavior

- No task, project, CRM, time-tracking, Pomodoro, goal, note, analytics, or telemetry data model changes.
- No interaction handlers or navigation logic changed.
- Standard skin styles are unaffected.
- Emerald Citadel remains selected through the existing persisted skin selector.

## Validation

Run `npm.cmd install`, `npm.cmd test`, and `npm.cmd run build` from a fresh Windows PowerShell folder. The Stage 4 source adds tests for asset resolution, prop propagation, scoped selectors, SVG contents, reduced-motion behavior, and responsive handling. Then copy the build outputs and merge the complete `assets` directory into the Obsidian plugin folder, preserving `data` and `data.json`.
