# Emerald Citadel — Stage 5: Workspace Modules

## Scope
Extended the isolated `emerald-citadel` skin to the inner Achernus modules without changing domain logic, persisted records, interaction callbacks, task states, or chart calculations.

## Modules covered
- Projects and project workspaces: cover/hero, tabs, KPI tiles, task tables, goal and milestone cards.
- Task Manager: task header, filters, card view, data table and grouping headers.
- Gantt: timeline housing, time headers, group rows and task bars.
- CRM: KPIs, pipeline columns, deal cards, company/report surfaces and tabs.
- Calendar & Scheduler: toolbar, month/day surfaces, today/drop targets, task chips and unscheduled list.
- General Notes and Notes Dashboard: note cards, toolbar, hero and insight/storage/activity panels.
- Analytics: KPI instruments, trend panels, bars and progress tracks.
- Time Tracking and Pomodoro: timer hero, time statistics, charts, entry list, console, forest and fullscreen scene.

## Design system
- Reuses Stage 1–4 Emerald Citadel tokens and Obsidian-resolved fortress/frame assets.
- Uses aged bronze borders, dark forest surfaces, emerald indicators, restrained serif headings and bevel-like inset highlights.
- Main surfaces use the existing scalable 9-slice frame; dense table rows and chart primitives use lighter engraved lines to preserve data density.
- Semantic danger/warning colors remain distinguishable.
- Focus-visible outlines, responsive frame scaling, and reduced-motion handling are retained.
- All selectors are scoped to `.tw-root[data-skin="emerald-citadel"]`; Standard Achernus is unaffected.

## Validation
- Full test suite: **442/442 passed**.
- Stage 5-specific tests: **5/5 passed**.
- Standalone `styles.css` regenerated with the Stage 5 layer last.
- TypeScript/production bundling was not run in this environment; run `npm.cmd install`, `npm.cmd test`, `npm.cmd run build` on Windows before installing.

## Installation notes
After a successful local build, replace `main.js` and `styles.css` in the plugin folder. This stage adds no new image assets, so the existing Stage 4 `assets/skins/emerald-citadel` folder is retained. Preserve `data` and `data.json`.
