# Workspace task completion widget

Achernus now displays a compact task-completion tile directly below the brand mark in the primary sidebar.

## Calculation

- Numerator: non-archived tasks whose current status is marked `isCompleted`.
- Denominator: all non-archived tasks in the workspace, including subtasks and tasks without a project.
- Cancelled tasks remain in the denominator but are not counted as completed.
- Archived tasks are excluded.
- Empty workspace: `0%`, zero completed, zero total, and no filled progress track.

The percentage is rounded to the nearest whole number.

## Performance and interaction

The panel uses the task array already loaded by `TaskWorkspaceApp`; it does not issue another database query or start a polling timer. A memoized one-pass reducer recalculates only when the task list or completed-status definitions change. TaskService subscriptions already refresh that state after task operations.

Clicking the panel opens Task Manager. In the expanded sidebar it fills the available navigation width, makes the percentage the main visual focus, and places the progress track and completion metadata across the panel. The compact sidebar retains its narrower layout while preserving the percentage and progress indicator.

## Validation

See `tests/sidebar-task-progress.test.mjs` for denominator, archived/cancelled, zero-task, rounding, accessibility, and sidebar integration coverage.
