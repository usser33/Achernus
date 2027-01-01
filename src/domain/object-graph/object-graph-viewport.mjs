export const OBJECT_GRAPH_VIEWBOX = Object.freeze({ width: 1000, height: 800 });
export const OBJECT_GRAPH_MIN_ZOOM = 0.25;
export const OBJECT_GRAPH_MAX_ZOOM = 3;

function finite(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function pointList(positions) {
  return Array.isArray(positions)
    ? positions.filter((item) => Number.isFinite(item?.x) && Number.isFinite(item?.y))
    : [];
}

export function clampGraphZoom(value) {
  return Math.max(OBJECT_GRAPH_MIN_ZOOM, Math.min(OBJECT_GRAPH_MAX_ZOOM, finite(value, 1)));
}

/** Center a graph around its bounds while preserving the requested zoom. */
export function centerGraphViewport(positions, scale = 1) {
  const points = pointList(positions);
  const zoom = clampGraphZoom(scale);
  if (points.length === 0) return { x: 0, y: 0, scale: zoom };

  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return {
    x: OBJECT_GRAPH_VIEWBOX.width / 2 - centerX * zoom,
    y: OBJECT_GRAPH_VIEWBOX.height / 2 - centerY * zoom,
    scale: zoom
  };
}

/** Fit every graph node into the SVG viewBox with a consistent safety margin. */
export function fitGraphViewport(positions, padding = 76) {
  const points = pointList(positions);
  if (points.length === 0) return { x: 0, y: 0, scale: 1 };

  const safePadding = Math.max(24, Math.min(180, finite(padding, 76)));
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const graphWidth = Math.max(1, maxX - minX);
  const graphHeight = Math.max(1, maxY - minY);
  const availableWidth = OBJECT_GRAPH_VIEWBOX.width - safePadding * 2;
  const availableHeight = OBJECT_GRAPH_VIEWBOX.height - safePadding * 2;
  const scale = clampGraphZoom(Math.min(
    availableWidth / graphWidth,
    availableHeight / graphHeight,
    1.35
  ));

  return centerGraphViewport(points, scale);
}

/** Zoom towards a canvas point so the content beneath the pointer stays anchored. */
export function zoomGraphViewportAtPoint(viewport, factor, anchor) {
  const currentScale = clampGraphZoom(viewport?.scale);
  const nextScale = clampGraphZoom(currentScale * finite(factor, 1));
  const anchorX = finite(anchor?.x, OBJECT_GRAPH_VIEWBOX.width / 2);
  const anchorY = finite(anchor?.y, OBJECT_GRAPH_VIEWBOX.height / 2);
  const worldX = (anchorX - finite(viewport?.x, 0)) / currentScale;
  const worldY = (anchorY - finite(viewport?.y, 0)) / currentScale;

  return {
    x: anchorX - worldX * nextScale,
    y: anchorY - worldY * nextScale,
    scale: nextScale
  };
}

/** Translate the graph without changing its scale. */
export function panGraphViewport(viewport, deltaX, deltaY) {
  return {
    x: finite(viewport?.x, 0) + finite(deltaX, 0),
    y: finite(viewport?.y, 0) + finite(deltaY, 0),
    scale: clampGraphZoom(viewport?.scale)
  };
}
