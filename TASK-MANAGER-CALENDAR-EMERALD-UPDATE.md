# Emerald Citadel — Task Manager Calendar & Scheduler skin fix

The embedded `Calendar & Scheduler` activity heatmap inside Task Manager was still using the original blue/gray appearance. It is now fully themed for Emerald Citadel.

- The Task Manager command center owns one continuous bronze 9-slice frame around the task header and activity calendar.
- The header no longer draws a second nested 9-slice frame.
- The heatmap receives obsidian/emerald surfaces, engraved period controls, green activity cells, bronze dividers, a luminous spectrum, and a matching summary compartment.
- The underlying task aggregation, date-range presets, custom dates, ResizeObserver sizing, and task filtering are unchanged.
- All selectors are scoped to `data-skin="emerald-citadel"`; the standard Achernus appearance is unaffected.
- Narrow layouts reduce the command-center frame width and retain the stacked heatmap summary.
