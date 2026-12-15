# Sanctuary

Sanctuary is a weekly, low-distraction summary view available from the Achernus workspace sidebar and Quick Launcher. Its visual canvas uses the exact user-supplied sanctuary artwork as a full-bleed background; live workspace values are layered into the original score, three metric capsules, weekly usage panel, streak capsule (including a live flame glyph and count) and bottom status pill. The background asset is a clean version with the dynamic labels and streak glyph removed. The lower-right ChatGPT usage card is covered and replaced with the next milestone (or next dated open task).

## Weekly data

- **Tasks completed:** uses the existing workspace completion aggregation, including status-change history and the `completedAt` fallback for older tasks without retained audit events.
- **Tasks remaining:** counts non-archived tasks that are not in a completed or cancelled/closed status. Inbox, To Do, In Progress and backlog work remain part of the total.
- **Trees grown:** counts Pomodoro sessions marked `completed` whose completion timestamp falls in the current local week.
- **Time of use:** sums all `TimeEntry` overlaps in the current local week, including manual tracking and Pomodoro entries. Pomodoro time is not added a second time.
- **Focus streak:** consecutive local calendar days with any recorded time entry, allowing the streak to continue from yesterday if today has not yet had activity.

## Weekly score

The central score is intentionally transparent and derived on demand. It is not separately persisted:

- 1 point for each task completion counted this week.
- 2 points for each Pomodoro tree grown this week.
- 5 points for each project milestone completed this week.

## Lower-right checkpoint

The former app-usage card is replaced by the next active milestone. If there is no scheduled milestone, Sanctuary falls back to the next dated open task. Selecting the card opens the related project milestone or task.

## Persistence and performance

Sanctuary does not introduce a new database table or alter the workspace schema. It consumes the existing task, project, milestone, activity-history and time-entry snapshots. The time display refreshes on a 30-second cadence and when Obsidian becomes visible again.
