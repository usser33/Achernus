# Task Activity Heatmap — Calendar & Scheduler

The Tasks workspace now includes a calendar heatmap directly below the Tasks header.

## Date ranges

- Last 12 Months (default)
- Last 6 Months
- Last 3 Months
- Custom start and end dates

All date calculations use local calendar days. The week starts on Monday and the current date is refreshed while the workspace remains open.

## What a cell measures

A cell represents the number of non-archived tasks from the current Tasks view that are scheduled on that local calendar day:

- With both `startAt` and `dueAt`, a task contributes to every day in the inclusive interval.
- With only one of those fields, a task contributes to that single date.
- Tasks without either date are not included.
- Archived tasks are not included.

The large **Tasks this period** value counts unique tasks whose schedule intersects the selected date range. It does not add daily cell counts together, so a multi-day task is counted once in the period total.

The heatmap uses the current Task Manager filters. Changing status, project, priority, tags, assignee, type, or quick filters updates the heatmap to match the visible task set.

Zero-activity days remain neutral grey. Green intensity increases with the number of scheduled tasks (1, 2, 3–4, 5+). No sample or synthetic activity is seeded.

## Implementation notes

- No database migration or additional persisted data is introduced.
- Dates are aggregated with a difference array so cost scales with task count plus displayed calendar days, not task-duration days.
- Local `Date#setDate` iteration preserves calendar-day behavior across daylight-saving transitions.
- Custom ranges are validated before rendering; invalid ranges do not display fabricated counts.
