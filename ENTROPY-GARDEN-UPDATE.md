# Entropy Garden update

Added a standalone Entropy Garden workspace tab with a 4 × 8 arrangement of lava-lamp illustrations. The animation runs while the view is open, pauses when the document is hidden and respects reduced-motion preferences. The feature is a visual simulation, not a cryptographic entropy source.

## Entropy Garden fluid-motion refinement

- Reworked the wax layer so the four blobs in each lamp share a blurred/thresholded field and visually merge when they meet.
- Increased the vertical travel and scale changes substantially; blobs now rise, sink, stretch, compress and change contour over staggered cycles.
- Kept per-lamp timing and phase offsets so the 32 lamps do not move in unison.
- Preserved the mount-on-tab behavior and pause-on-hidden behavior. Reduced-motion systems receive a slower cycle rather than a fully frozen wax field.
- Updated the standalone stylesheet and added regression assertions for the merged wax layer and larger movement range.
