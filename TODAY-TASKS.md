# Today Tasks — Overview Sidebar

The previous overdue-task marker panel in the right-hand Overview sidebar is replaced with **TODAY TASKS**.

## Inclusion rules
- A task is included when its `dueAt` timestamp is inside the current local calendar day (`[local midnight, next local midnight)`).
- Include pending and completed tasks so completion state can be represented.
- Exclude archived tasks, cancelled tasks, tasks without a due date, and tasks due on any other local day.
- A task whose start date overlaps today but whose due date is on another date is not treated as due today.

## Markers and interaction
- `▱` — pending task due today.
- `▰` — completed task due today.
- Each marker is a button with a task-specific accessible label and tooltip; clicking it opens the task.
- The panel reports total tasks, pending tasks, and completed tasks. At most 60 markers render; any remaining tasks are represented by a `+N` overflow indicator.

All date boundaries use local calendar time, not fixed 24-hour arithmetic or UTC date slicing.
