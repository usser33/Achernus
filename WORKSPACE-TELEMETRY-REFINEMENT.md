# Workspace Telemetry · Interactive Refinement

This update refines the existing persistent Workspace Telemetry dock while preserving its asymmetric/fractal three-sector composition and existing day/milestone marker geometry.

## Included

- Subtle LIVE indicator pulse and a low-frequency sweep along the weekly trajectory.
- Gentle current-day halo animation and imminent-milestone alert pulse.
- Animated gauge transitions and restrained dock/inspector entrance motion.
- `prefers-reduced-motion` support disables the decorative animations.
- Day markers are keyboard-accessible hit targets. Selecting one opens an inline inspector for that local date, including due tasks and completion totals; each due task opens through Achernus' existing task selection flow.
- Existing milestone diamonds remain visually unchanged, retain their project navigation, and sit above day hit targets so both remain usable.
- Historical week navigation now labels historical data explicitly, provides a CURRENT action, and does not advance into future weeks.
- Reactive states indicate active Pomodoro focus, approaching milestones, weekly delivery completion, global goal completion, and an empty active-project list.
- A ResizeObserver measures the dock's actual content width, accounting for Obsidian sidebars rather than relying only on viewport width.
- Slight side-sector breathing room while preserving the center-led fractal layout.
- The corrected `WorkspaceTelemetrySettings` type import is retained in `src/main.ts`.

## Data behavior

All displayed figures continue to use existing Achernus tasks, activity records, projects, milestones, goals, and TimeEntry records. The one-second clock/live update remains separate from expensive workspace aggregation.

## Build

The package contains source code and regenerated `styles.css`. Run `npm.cmd install` and `npm.cmd run build` on Windows to create the final production `main.js` and verify the complete TypeScript build.
