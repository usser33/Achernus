# Qubit Graph — Canvas Navigation

Canvas navigation is shared by Classic Graph and Cluster Graph. It changes only the SVG camera transform; it does not mutate the read-only graph projection or its source records.

## Controls

- **Wheel / trackpad:** zoom towards the pointer, keeping the world point beneath the cursor anchored.
- **Drag empty canvas:** pan the graph. Dragging a node continues to select it rather than starting a pan.
- **Zoom − / +:** zoom around the center of the canvas, within 25%–300%.
- **Fit:** calculate the visible node bounds and fit them inside the 1000 × 800 viewBox with a safety margin.
- **Center:** re-center the visible graph at 100% zoom.

Changing the type filter, search query, visible-node limit, or layout recomputes the visible positions and automatically fits that result. Manual pan and zoom are otherwise preserved.

## Implementation

Viewport geometry lives in `src/domain/object-graph/object-graph-viewport.mjs`; its pure helpers are tested independently. The view uses pointer capture for stable drag tracking and maps pointer positions through the SVG screen matrix, so letterboxing and responsive aspect ratios do not skew wheel zoom or pan distances. Pointer events on graph nodes are excluded from canvas panning.

The viewport is session-local. Only the Classic / Cluster layout choice is persisted; pan and zoom are reset to a fitted graph when the visible projection changes or the view is recreated.

## Verification

Automated coverage includes fit bounds, empty and single-node graphs, centering, pointer-anchored zoom, zoom limits, panning and invalid-coordinate handling. Manual Obsidian verification remains required for trackpad behavior, pointer capture in Obsidian's embedded webview, mixed Native/Vault data and touch interactions.
