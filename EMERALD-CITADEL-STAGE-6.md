# Emerald Citadel — Stage 6: Specialist Craft & Visible Side Pilasters

## Scope
Stage 6 follows Stage 5 and refines CRM, Gantt and Time Tracking/Pomodoro with different visual motifs rather than repeating a generic panel border. It also corrects the low visibility of the Stage 4 side columns.

## Specialist module detailing
- CRM: forged pipeline bays, small stage crowns/medallions, ledger-style deal slips, company crest tiles and embellished tab rails.
- Gantt: chronicle-style toolbar and summary, engraved fixed task ledger, month/day ruler, jeweled current-day marker, more tactile draggable task bars and unscheduled-task plaques.
- Time Tracking: framed live chronometer, instrument-like timer face, engraved stat plates, metallic chart bars, Pomodoro dial, forest grid and fullscreen focus panels.
- Existing status colors, inline stage colors, chart widths, task scheduling, timer values and action handlers remain data-driven and unchanged.

## Side pilasters
- Stage 4 did include two side pilaster pseudo-elements, but their CSS width was only 18px and the artwork was low contrast at that display size. Stage 6 increases their width to 27px and replaces the SVG with a brighter, wider 72x1200 design.
- The brand, navigation content and footer receive matching inner gutters so buttons, badges and progress indicators do not sit beneath the ornament.
- Compact sidebars reduce the pilasters to 12px with 12px gutters; narrow layouts use an intermediate 17px version.
- Decoration remains non-interactive (`pointer-events: none`).

## Architecture
- Added `src/styles/skins/emerald-citadel-detailing.css`, imported after Stage 5 modules so it can refine those surfaces without altering the standard skin.
- All selectors remain scoped to `.tw-root[data-skin="emerald-citadel"]`.
- Updated `assets/skins/emerald-citadel/sidebar-pilaster.svg`; merge the full `assets` directory after building so the more visible side columns replace the previous SVG.

## Validation
- Added seven Stage 6 regression tests for build order, pilaster dimensions/gutters, CRM/Gantt/Time Tracking hooks, selector isolation, pointer behavior and reduced motion.
- Full test suite: **449/449 passed** (including 7 Stage 6-specific tests).
- Standalone `styles.css` regenerated; CSS structure and selector isolation checked.
- The package build/TypeScript check was not run here because this source-only environment has no installed project dependencies. Run `npm.cmd install` and `npm.cmd run build` on Windows. No React/TypeScript view or business-logic changes are part of this stage.

## Installation
After a successful local build, copy `main.js` and `styles.css`, and merge the full `assets` folder into the plugin folder. Preserve `data`, `data.json`, and user backups.
