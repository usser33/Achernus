# Achernus v1.8.0 — Centered Application Toolbar

## Overview

The application toolbar is now a three-zone layout: workspace status and timer on the left, a centered global search field, and quick capture / shortcut / appearance / overflow actions on the right.

## Included interactions

- The centered search surfaces matching tasks, projects and indexed note titles/categories/tags. It supports Ctrl/Cmd+K and Enter to open the first match.
- Quick Note creates a general Markdown note in the Achernus vault notes library, labels it `Quick Capture`, and opens it in Obsidian.
- The cube launcher groups quick-create actions (task, project, board, note) and navigation shortcuts (Gantt, CRM, Global Goals, General Notes).
- The appearance icon opens Global Appearance.
- The overflow menu links to Workspace Studio, Activity History and Data Health, and can collapse/expand the sidebar.
- The timer chip displays the elapsed time of the currently running time entry and opens Time Tracking.
- The separate New Task button was removed from the Tasks header; task creation remains available from the cube launcher and the empty-state action.

## Performance and compatibility

- Search results are derived with `useMemo` from the already loaded workspace collections. The note index is refreshed through the existing VaultNotesService subscription.
- The running timer updates once per second only while a timer is active.
- No database schema or backup changes are required.
- Existing saved task views, filters, sorting, grouping, column settings and pagination remain unchanged.
- The toolbar adapts to compact widths; the quick-note field remains available on mobile layouts.

## Validation

- Full automated suite: 314/314 passed.
- Dedicated topbar/task-header suite: 16/16 passed.
- Timezone matrix: 146/146 passed in America/Argentina/Buenos_Aires, America/New_York and Europe/Berlin.
- TypeScript/TSX syntax parse: 37 files, 0 syntax errors.
- CSS bundle regenerated.
- Full TypeScript semantic check and production esbuild remain to be verified in the Windows development environment where project dependencies are installed.
