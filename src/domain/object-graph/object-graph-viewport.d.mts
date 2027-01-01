export interface ObjectGraphViewport {
  x: number;
  y: number;
  scale: number;
}
export interface ObjectGraphViewportPoint {
  x: number;
  y: number;
}
export const OBJECT_GRAPH_VIEWBOX: Readonly<{ width: 1000; height: 800 }>;
export const OBJECT_GRAPH_MIN_ZOOM: number;
export const OBJECT_GRAPH_MAX_ZOOM: number;
export function clampGraphZoom(value: number): number;
export function centerGraphViewport(positions: ObjectGraphViewportPoint[], scale?: number): ObjectGraphViewport;
export function fitGraphViewport(positions: ObjectGraphViewportPoint[], padding?: number): ObjectGraphViewport;
export function zoomGraphViewportAtPoint(viewport: ObjectGraphViewport, factor: number, anchor: ObjectGraphViewportPoint): ObjectGraphViewport;
export function panGraphViewport(viewport: ObjectGraphViewport, deltaX: number, deltaY: number): ObjectGraphViewport;
