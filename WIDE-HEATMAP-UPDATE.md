# Wide Heatmap Fit — Task Manager Command Center

## Change
The Task Manager heatmap now measures the actual width available to its chart column with `ResizeObserver` and fits the week cells to that measured width. This removes the prior reliance on viewport width alone, which could leave unused horizontal space or force unnecessary horizontal scrolling on different Obsidian pane widths.

## Layout
- The 12-month grid stretches across the full chart column beside the Activity summary.
- Cell width and height remain synchronized to preserve square day cells and even spacing.
- Month labels and weekday labels use the same measured cell geometry.
- The activity summary remains a distinct right-side column at desktop widths and stacks on narrow layouts.
- The header and heatmap remain siblings inside the same `.tw-task-command-center` frame; they are not separate cards.

## Functionality
Existing range presets, custom date ranges, task aggregation, green intensity levels, active-day count, and task totals are unchanged. The heatmap still receives the current filtered task list from Task Manager.

## Validation
- Full Node test suite: 330/330 passed.
- Focused heatmap and command-center tests: 20/20 passed.
- `scripts/build-css.mjs` regenerated `styles.css` successfully.
- A full TypeScript/esbuild build should be run in the user's Windows environment after `npm.cmd install`, as in the previous build workflow.
