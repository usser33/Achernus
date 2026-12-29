# Achernus v1.8.0 — Floating Mission Gauges

## Mission Gauges

Mission Gauges now consists of two independent floating instrument panels. Weekly Delivery is positioned at the left edge and Milestone Progress at the right edge, directly above the persistent Workspace Telemetry dock. The empty center is transparent and click-through, allowing the underlying workspace view to remain visible and interactive.

Each instrument can be minimized and restored independently. Those preferences are persisted, and existing installations using the previous shared minimize setting are migrated automatically by the settings normalizer.

No database migration is required.

## Sanctuary visual update

Sanctuary now uses the latest clean user-supplied 1672×941 background artwork. The upper-right focus-streak capsule receives a live SVG flame and the real streak count, while the weekly metrics continue to overlay the original canvas. No data migration is required.


## Custom workspace background

Global Appearance now lets users choose a PNG, JPG or WebP image (up to 12 MB), preview it live, adjust its opacity from 0–100%, replace it or remove it. The image is stored as a managed plugin asset; only its relative path and opacity are stored in local plugin settings.

## Astronomy Clock

Overview now includes an offline Astronomy Clock instrument below the primary metrics. It displays the live local time, calculated solar trajectory and altitude, sunrise, solar noon, sunset, daylight duration, and an animated lunar-phase disc with illumination percentage. Users can opt into device-location detection or enter coordinates manually; the location is saved in local plugin settings and is never sent to a remote service. Polar-day/night conditions and unconfigured locations are handled explicitly. No database migration is required.


## Entropy Garden

Entropy Garden adds a standalone ambient visualization to the Workspace navigation: 32 stylized lava lamps across four shelves, with independently timed fluid movement and varied palettes. Animation runs while the view is open, pauses when the Obsidian document is hidden, and respects reduced-motion settings. The display is decorative and is not an entropy source. No data migration is required.

## Astronomy Clock test portability fix

The equinox sunrise/sunset test now accounts for the machine's local timezone. Astronomy calculations continue to return local clock times; no runtime behavior or stored data changes were required.


### Overview layout refinement
- Astronomy Clock now appears at the bottom of Overview, after the existing project, task, quick-action, focus, and daily activity panels.

### Navigation alignment refinement
- Centered the Inbox and Projects icon-label groups independently of their count badges.
- Kept the compact sidebar behavior intact: glyphs remain centered while labels and counters are hidden.
