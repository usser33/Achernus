import assert from "node:assert/strict";
import test from "node:test";
import {
  OBJECT_GRAPH_MAX_ZOOM,
  OBJECT_GRAPH_MIN_ZOOM,
  centerGraphViewport,
  clampGraphZoom,
  fitGraphViewport,
  panGraphViewport,
  zoomGraphViewportAtPoint
} from "../src/domain/object-graph/object-graph-viewport.mjs";

function bounds(points, viewport) {
  const projected = points.map((point) => ({
    x: viewport.x + point.x * viewport.scale,
    y: viewport.y + point.y * viewport.scale
  }));
  return {
    minX: Math.min(...projected.map((point) => point.x)),
    maxX: Math.max(...projected.map((point) => point.x)),
    minY: Math.min(...projected.map((point) => point.y)),
    maxY: Math.max(...projected.map((point) => point.y))
  };
}

test("fitGraphViewport fits all visible nodes inside the viewBox with margin", () => {
  const points = [{ x: 100, y: 100 }, { x: 900, y: 700 }, { x: 450, y: 420 }];
  const viewport = fitGraphViewport(points, 80);
  const fitted = bounds(points, viewport);

  assert.ok(fitted.minX >= 79.99);
  assert.ok(fitted.maxX <= 920.01);
  assert.ok(fitted.minY >= 79.99);
  assert.ok(fitted.maxY <= 720.01);
  assert.equal(viewport.scale, 1.05);
});

test("fitGraphViewport handles empty and single-node graphs", () => {
  assert.deepEqual(fitGraphViewport([]), { x: 0, y: 0, scale: 1 });
  const single = fitGraphViewport([{ x: 250, y: 125 }]);
  assert.ok(Number.isFinite(single.x));
  assert.ok(Number.isFinite(single.y));
  assert.equal(single.x + 250 * single.scale, 500);
  assert.equal(single.y + 125 * single.scale, 400);
});

test("centerGraphViewport centers the graph at the requested zoom", () => {
  const viewport = centerGraphViewport([{ x: 100, y: 200 }, { x: 500, y: 600 }], 1.5);
  assert.equal(viewport.scale, 1.5);
  assert.equal(viewport.x + 300 * 1.5, 500);
  assert.equal(viewport.y + 400 * 1.5, 400);
});

test("zoomGraphViewportAtPoint keeps the world point beneath the cursor anchored", () => {
  const current = { x: -50, y: 20, scale: 1.5 };
  const anchor = { x: 260, y: 340 };
  const beforeWorld = {
    x: (anchor.x - current.x) / current.scale,
    y: (anchor.y - current.y) / current.scale
  };
  const next = zoomGraphViewportAtPoint(current, 1.4, anchor);

  assert.ok(Math.abs(next.x + beforeWorld.x * next.scale - anchor.x) < 1e-9);
  assert.ok(Math.abs(next.y + beforeWorld.y * next.scale - anchor.y) < 1e-9);
  assert.ok(Math.abs(next.scale - 2.1) < 1e-9);
});

test("zoomGraphViewportAtPoint clamps zoom without moving the anchor", () => {
  const anchor = { x: 175, y: 625 };
  const zoomedIn = zoomGraphViewportAtPoint({ x: 0, y: 0, scale: 2.9 }, 4, anchor);
  const zoomedOut = zoomGraphViewportAtPoint({ x: 0, y: 0, scale: 0.3 }, 0.1, anchor);

  assert.equal(zoomedIn.scale, OBJECT_GRAPH_MAX_ZOOM);
  assert.equal(zoomedOut.scale, OBJECT_GRAPH_MIN_ZOOM);
  assert.equal(clampGraphZoom(Number.NaN), 1);
});

test("panGraphViewport translates the camera without changing its scale", () => {
  assert.deepEqual(
    panGraphViewport({ x: -20, y: 35, scale: 1.75 }, 48, -16),
    { x: 28, y: 19, scale: 1.75 }
  );
});

test("viewport helpers safely reject invalid graph coordinates", () => {
  assert.deepEqual(fitGraphViewport([{ x: Number.NaN, y: 10 }, { x: 12, y: Number.POSITIVE_INFINITY }]), {
    x: 0, y: 0, scale: 1
  });
});
