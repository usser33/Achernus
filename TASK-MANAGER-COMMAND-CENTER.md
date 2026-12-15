# Task Manager — Integrated Command Center

The Task Manager header and Calendar & Scheduler heatmap now render as a single continuous command-center frame. The shared frame owns the angular metallic border, background geometry and outer radius; the header and heatmap are integrated sections rather than separate cards.

## Preserved interactions

- New Task invokes the existing `onCreate` action.
- Table, card, compact and grouped views continue to use the existing task-view configuration.
- Filter, sort, grouping, quick filters, saved views, column selection and page size remain available.
- Calendar ranges remain Last 12 Months, Last 6 Months, Last 3 Months and Custom.
- The heatmap continues to use the filtered, non-archived task set and the existing task schedule aggregation; its task count remains unique tasks in the selected period.
- The green activity scale and date hover labels remain data-driven.

## Responsive behavior

Heatmap cells scale with the Obsidian window width, with horizontal scrolling retained when the full 12-month grid cannot fit. The activity summary moves below the grid on narrow layouts. The header controls wrap instead of being removed.

## Build

```powershell
npm.cmd install
npm.cmd run build
```

The package includes source files and the regenerated standalone `styles.css`. `main.js` is produced by the local esbuild step.
