# Workspace Telemetry — Container-based responsive layout

## Fixed

- Removed self-observation of the telemetry dock. The previous `ResizeObserver`
  measured an element whose own responsive classes changed its internal layout.
- Responsive breakpoints now use CSS container queries against the stable
  `.tw-telemetry-stack` width, which follows the active Obsidian view pane.
- The telemetry dock now has explicit `width: 100%`, `max-width: 100%` and
  `box-sizing: border-box` sizing.
- Mission Gauge panels use the same container-based breakpoints.
- Responsive behavior now follows the actual center-pane width when Obsidian's
  left and right native sidebars are independently opened or collapsed.

## Validation

- Complete test suite: **472 passed, 0 failed**.
- Standalone `styles.css` regenerated successfully.
- `main.js` must be rebuilt in the user's development environment with
  `npm.cmd run build` before publishing.
