# Tasks view header update

The Tasks / Inbox view header now follows the supplied modular-futuristic reference: a pale metallic control panel, chamfer-inspired geometry, a narrow left emblem rail, diagonal technical linework, and a two-row control layout.

The top row groups:
- Workspace / Tasks eyebrow, page title and subtitle.
- Table, Card, Compact and Grouped view switch.
- New Task action.

The second row groups:
- Filter, Sort, Group and Quick Filters.
- Task result count.
- Saved Views selector, save/delete actions, column configuration and page-size selector.

The expanded filter panel, saved-view editor and column picker remain inside the header. All controls are wired to the existing task-view configuration and TaskService methods. No task data model, database schema, task IDs, saved-view schema, or manifest identity was changed.

The panel keeps the reference's silver/charcoal visual language while using the configured Achernus accent for its small brand highlight. Tablet and mobile breakpoints reflow the rail, toolbar and saved-view controls without changing the underlying task table.

Validation: `npm test` 283/283; focused task-header tests 9/9; timezone matrix 131/131 in Buenos Aires, New York and Berlin; CSS regenerated. The full production TypeScript/esbuild bundle still requires the Windows development dependencies installed locally.
