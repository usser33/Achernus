# Patch Notes — Floating Mission Gauges

- Replaced the shared contoured Mission Gauges band with two independent floating rounded panels.
- Anchored Weekly Delivery to the left and Milestone Progress to the right, immediately above Workspace Telemetry.
- Removed the opaque/filled central surface entirely. The center is transparent and passes pointer events through to the underlying Achernus view.
- Added independent minimize/restore controls and persistent settings for each gauge.
- Kept backward compatibility with the previous shared `gaugesMinimized` preference.
- Preserved Sanctuary, Workspace Lock, Pomodoro Forest, fullscreen Pomodoro, Quick Launcher, Today Tasks, Workspace Telemetry, and prior layout refinements.
- Preserved the transparent timeline day hit targets and the readable 25px Focus Strip.

## Sanctuary background refresh

- Replaced the Sanctuary background with the latest user-supplied clean artwork (1672×941), retaining the existing exact-canvas positioning.
- Added a live SVG flame overlay in the upper-right streak capsule because the clean background no longer contains a baked-in flame glyph.
- Kept the streak count dynamic and accessible; all other Sanctuary metrics remain data-driven overlays.
- No data migration is required.


- Added user-selectable global workspace background images in Global Appearance, with live preview, 0–100% opacity, safe PNG/JPEG/WebP validation, and local plugin-assets storage.

## Astronomy Clock

- Added a dedicated astronomical instrument to Overview, below the primary workspace metrics and above the project dashboard.
- Added a live 24-hour local clock, solar-trajectory dial, calculated solar altitude, sunrise, solar noon, sunset and daylight duration.
- Added a live lunar-phase visualization with phase name and illumination percentage.
- Solar calculations work offline using date, local UTC offset and observer coordinates; moon phase does not require a configured location.
- Added opt-in device-location detection and manual coordinate entry. Location is only requested after a user action and is saved in local Achernus plugin settings; no remote geocoding or location API is used.
- Handles polar day/night and missing location without displaying fabricated sunrise/sunset values.
- No database migration is required.


## Entropy Garden

- Added an independent Entropy Garden tab with 32 custom lava-lamp illustrations arranged in four shelves.
- Added varied liquid palettes and staggered wax morphing/vertical-flow animations.
- Motion runs only while Entropy Garden is the selected module, pauses when the Obsidian document is hidden, and respects reduced-motion preferences.
- Added Entropy Garden to the Quick Launcher.
- Clearly labels the display as decorative; it does not capture physical entropy or generate cryptographic randomness.
- No data migration is required.

## Astronomy Clock timezone test correction

- Corrected the March-equinox sunrise/sunset test to compare against expected local clock times derived from the runtime timezone offset.
- The snapshot intentionally returns sunrise, solar noon and sunset in the machine's local clock time; the underlying solar calculation was not changed.
- Verified the full test suite in `America/Argentina/Buenos_Aires` (415/415 passed), and the astronomy-specific tests in UTC and America/Los_Angeles.


## Overview Astronomy Clock placement
- Moved Astronomy Clock from directly below the top metric cards to the end of the Overview main column, after Project Overview, Quick Actions, Task Status Overview, Upcoming Focus, and Today panels.
- No changes to astronomical calculations, location persistence, or clock presentation.
- Updated UI regression test to enforce its final position.

## Navigation centering — Inbox and Projects
- Inbox and Projects now center their icon + label as a single visual group.
- Their count badges are independently positioned at the right edge and no longer influence the group alignment.
- Compact/responsive navigation keeps the glyph visible while hiding its label and count badge.
- Added focused regression coverage for expanded and compact navigation.

## Entropy Garden fluid-motion refinement
- Rebuilt the wax layer as a shared blurred/thresholded field so adjacent blobs visually merge and separate like heated wax.
- Increased blob travel to roughly 65 px across the cycle, with larger vertical stretching/compression and more pronounced contour changes.
- Retained unique per-lamp durations and staggered phases across all 32 lamps.
- Animation remains active only while the Entropy Garden tab is mounted; it pauses when Obsidian is hidden. Reduced-motion preference slows the wax cycle instead of removing it entirely.
- Updated generated `styles.css`; no data migration or settings change.
