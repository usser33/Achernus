# Workspace Telemetry

Workspace Telemetry is a persistent bottom dock for the Achernus workspace. It is mounted once in the root application layout, after the scrollable module content, so it remains available while navigating between Overview, Tasks, Projects, Global Goals, Time Tracking, Analytics, CRM, and the other Achernus modules. It reserves layout space rather than covering page controls.

## Display modes

- `auto`: Expanded on Overview; Compact on other modules.
- `expanded`: Three-column mission-console layout with task telemetry, the weekly trajectory and clock, and project telemetry.
- `compact`: A single-row summary with local time, elapsed week, average completed tasks/day, active projects, and milestone completion.
- `minimized`: A narrow strip with the workspace name, clock, week progress, and restore controls.

The selected mode is stored in the plugin's existing Obsidian plugin data under `workspaceTelemetrySettings`. No Dexie schema change or workspace-data migration is required.

## Data sources and metric definitions

### Task Telemetry

- **Average Tasks / Day**: task transitions into a completed status during the selected week, divided by elapsed local calendar days. A task reopened and completed again creates a new completion event and is counted as another completion.
- **Completed Today / This Week**: completion transitions from Activity History. Older imported tasks without a retained transition can fall back to `completedAt` when still in a completed status.
- **Weekly Delivery**: among non-archived, non-cancelled tasks whose `dueAt` falls in the selected week, the proportion with a completion transition before the end of their local due date. If no transition is available, `completedAt` is used; legacy completed tasks with no timestamp are treated as completed because their exact completion time is unknowable.
- Tasks without a due date do not enter the weekly-delivery denominator.

The root app requests only task status-change records for this calculation. Dexie first narrows the query through the existing `action` index and then sorts the matching records by timestamp, returning the newest 5,000. Activity History itself remains unchanged. For older periods beyond retained history, completion totals may be incomplete; the completedAt fallback can still recover current completed legacy tasks.

### Project Telemetry

- **Active Projects**: projects with `status === "active"` and no `archivedAt` value.
- **Milestones Complete**: completed milestones divided by all non-cancelled milestones belonging to non-archived projects.
- **Next Milestone**: earliest-due pending or in-progress milestone with a due date, belonging to a non-archived project.
- **Milestone markers**: milestones with a due date inside the selected local Monday–Sunday week, grouped by local day. Each marker opens its project's Milestones tab. Multiple milestones on a day share one diamond with a count.
- **Goals Progress**: average of measurable global goals and independent project goals. Project goals rolled into a global goal are counted through the parent roll-up rather than twice. Active goals with no measurable source are omitted; completed manual goals count as 100%.

Milestones and project goals are loaded directly from their Dexie collections through dedicated adapter methods. The telemetry does not hydrate every project workspace bundle just to count these records.

### Focus Telemetry

Pomodoro values reuse the existing TimeEntry Pomodoro metadata and summary logic:

- Weekly focus minutes include worked time from completed, interrupted, and currently running Pomodoro entries.
- Completed sessions count sessions whose completed state and end timestamp fall in the selected week.
- Forest Trees is the lifetime count of completed Pomodoro sessions.

These values are a breakdown of existing time entries. They are not added to Time Tracking a second time.

## Timeline and clock

The trajectory uses local calendar boundaries and Monday-first weekdays. The week-progress value is elapsed calendar time, not task completion. A separate live marker moves along the curve as the local week advances. Milestone markers use local date ordinals, ensuring the Sunday marker lands on the seventh point even around daylight-saving changes.

The clock ticks in the telemetry component only. Workspace-wide aggregates are memoized when task, project, milestone, goal, history, time-entry, status, or selected-day/week inputs change. Each one-second tick updates only lightweight live values (clock, week position, day-state flags, next-milestone countdown, and elapsed time for active Pomodoro entries), avoiding a full scan of all tasks every second.

## Navigation and accessibility

Metric buttons navigate to the relevant Achernus module. Milestone diamonds and the Next Milestone control open the associated project's Milestones tab. The dock is responsive and includes keyboard focus outlines. Reduced-motion preferences suppress the animated transitions.

## Limitations

- Historic task completion reports are bounded by the latest 5,000 task status-change records. The dock does not invent historic completion timestamps when neither an activity transition nor a usable `completedAt` value exists.
- The average-goal figure is an average of measurable goal entities, not a weighted roll-up of every objective by effort or monetary value.
- The compact/minimized views intentionally omit some metrics to preserve workspace space.
