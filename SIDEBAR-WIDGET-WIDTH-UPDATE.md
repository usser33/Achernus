# Achernus v1.8.0 — Sidebar Workspace Progress Width Update

## Visual changes

- The workspace completion panel now fills the available width inside the expanded sidebar navigation rail.
- The completion percentage is the visual focal point (`36px`, tabular numerals, high contrast).
- The progress indicator spans the full panel width and is taller for easier reading.
- Completed/total count and `TO DO` status share a horizontal metadata row.
- The panel uses Achernus' graphite and silver accent palette.
- The compact sidebar keeps its deliberately narrow 48px treatment.

## Behaviour preserved

- Clicking the panel still opens Task Manager.
- Percentage, completed count, remaining count, progress-bar width and accessible progress values use the existing memoized task summary.
- Archived tasks remain excluded and the existing completion calculation is unchanged.

## Validation

- `node scripts/build-css.mjs`: passed; standalone `styles.css` regenerated.
- `node --test tests/*.test.mjs`: 330 passed, 0 failed.
- The change is CSS-only; no task calculation or React event logic changed.
