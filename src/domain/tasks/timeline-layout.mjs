const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const POINT_COLLISION_MS = 1;

/** Seven discrete zoom levels. Level 4 is the product default. */
export const TIMELINE_ZOOM_PIXELS_PER_HOUR = Object.freeze([42, 54, 66, 80, 96, 116, 140]);
export const DEFAULT_TIMELINE_ZOOM_LEVEL = 4;
export const DEFAULT_COLLAPSED_CURTAIN_WIDTH = 112;

function assertFinite(value, label) {
  if (!Number.isFinite(value)) throw new TypeError(`${label} must be a finite number.`);
}

function assertLayout(layout) {
  if (!layout || typeof layout !== "object" || !Array.isArray(layout.segments) || layout.segments.length !== 3) {
    throw new TypeError("A Daily Timeline layout created by createTimelineLayout() is required.");
  }
  if (!Number.isFinite(layout.totalWidth) || layout.totalWidth <= 0) {
    throw new RangeError("The timeline layout must have a positive total width.");
  }
}

function assertZoomLevel(level) {
  if (!Number.isInteger(level) || level < 1 || level > TIMELINE_ZOOM_PIXELS_PER_HOUR.length) {
    throw new RangeError(`zoomLevel must be an integer from 1 to ${TIMELINE_ZOOM_PIXELS_PER_HOUR.length}.`);
  }
}

function assertSegment(segment, previousEndAt, previousEndX) {
  if (!segment || !Number.isFinite(segment.startAt) || !Number.isFinite(segment.endAt)
    || segment.endAt <= segment.startAt || segment.startAt !== previousEndAt
    || !Number.isFinite(segment.startX) || !Number.isFinite(segment.endX)
    || segment.endX <= segment.startX || segment.startX !== previousEndX) {
    throw new RangeError("Timeline segments must be positive, chronological and coordinate-contiguous.");
  }
}

/**
 * Builds one shared, piecewise-linear coordinate system for the previous night,
 * selected daytime and following night. Collapsed curtains use fixed widths;
 * expanded curtains use the same pixels-per-hour scale as daytime.
 */
export function createTimelineLayout(window, options = {}) {
  if (!window || typeof window !== "object") throw new TypeError("A Daily Timeline window is required.");
  for (const field of ["startAt", "endAt"]) assertFinite(window[field], `window.${field}`);
  const segmentBoundaries = [
    window.previousNight?.startAt, window.previousNight?.endAt,
    window.day?.startAt, window.day?.endAt,
    window.nextNight?.startAt, window.nextNight?.endAt
  ];
  if (segmentBoundaries.some((value) => !Number.isFinite(value))
    || window.startAt !== window.previousNight.startAt
    || window.endAt !== window.nextNight.endAt
    || window.previousNight.endAt !== window.day.startAt
    || window.day.endAt !== window.nextNight.startAt
    || !(window.startAt < window.previousNight.endAt
      && window.previousNight.endAt < window.day.endAt
      && window.day.endAt < window.endAt)) {
    throw new RangeError("The supplied window must contain contiguous previousNight, day and nextNight segments.");
  }

  const zoomLevel = options.zoomLevel ?? DEFAULT_TIMELINE_ZOOM_LEVEL;
  assertZoomLevel(zoomLevel);
  const pixelsPerHour = TIMELINE_ZOOM_PIXELS_PER_HOUR[zoomLevel - 1];
  const collapsedCurtainWidth = options.collapsedCurtainWidth ?? DEFAULT_COLLAPSED_CURTAIN_WIDTH;
  if (!Number.isFinite(collapsedCurtainWidth) || collapsedCurtainWidth <= 0) {
    throw new RangeError("collapsedCurtainWidth must be a positive finite number.");
  }

  const collapsed = {
    previousNight: options.previousNightCollapsed ?? true,
    nextNight: options.nextNightCollapsed ?? true
  };
  const definitions = [
    { id: "previousNight", kind: "night", range: window.previousNight },
    { id: "day", kind: "day", range: window.day },
    { id: "nextNight", kind: "night", range: window.nextNight }
  ];

  let cursorX = 0;
  const segments = definitions.map(({ id, kind, range }) => {
    const isCollapsed = kind === "night" && collapsed[id];
    const actualHours = (range.endAt - range.startAt) / HOUR_MS;
    const width = isCollapsed ? collapsedCurtainWidth : actualHours * pixelsPerHour;
    const segment = {
      id,
      kind,
      startAt: range.startAt,
      endAt: range.endAt,
      startX: cursorX,
      endX: cursorX + width,
      width,
      actualHours,
      isCollapsed
    };
    cursorX += width;
    return segment;
  });

  let previousEndAt = segments[0].startAt;
  let previousEndX = segments[0].startX;
  for (const segment of segments) {
    assertSegment(segment, previousEndAt, previousEndX);
    previousEndAt = segment.endAt;
    previousEndX = segment.endX;
  }

  return {
    selectedDateKey: window.selectedDateKey,
    startAt: window.startAt,
    endAt: window.endAt,
    zoomLevel,
    pixelsPerHour,
    collapsedCurtainWidth,
    segments,
    totalWidth: cursorX,
    collapsed: { ...collapsed }
  };
}

/** Converts an epoch-millisecond instant into the unified horizontal coordinate space. */
export function timeToX(timestamp, layout) {
  assertFinite(timestamp, "timestamp");
  assertLayout(layout);
  if (timestamp < layout.startAt || timestamp > layout.endAt) {
    throw new RangeError("timestamp is outside the visible Daily Timeline window.");
  }
  if (timestamp === layout.endAt) return layout.totalWidth;

  const segment = layout.segments.find((item) => timestamp >= item.startAt && timestamp < item.endAt);
  if (!segment) throw new RangeError("timestamp does not belong to a timeline segment.");
  const ratio = (timestamp - segment.startAt) / (segment.endAt - segment.startAt);
  return segment.startX + (ratio * segment.width);
}

/** Converts a horizontal coordinate back into an epoch-millisecond instant. */
export function xToTime(x, layout) {
  assertFinite(x, "x");
  assertLayout(layout);
  if (x < 0 || x > layout.totalWidth) throw new RangeError("x is outside the timeline coordinate range.");
  if (x === layout.totalWidth) return layout.endAt;

  const segment = layout.segments.find((item) => x >= item.startX && x < item.endX);
  if (!segment) throw new RangeError("x does not belong to a timeline segment.");
  const ratio = (x - segment.startX) / segment.width;
  return segment.startAt + (ratio * (segment.endAt - segment.startAt));
}

/** Returns the segment containing an instant. Boundaries belong to the following segment. */
export function getTimelineSegmentAtTime(timestamp, layout) {
  assertFinite(timestamp, "timestamp");
  assertLayout(layout);
  if (timestamp < layout.startAt || timestamp >= layout.endAt) return null;
  return layout.segments.find((segment) => timestamp >= segment.startAt && timestamp < segment.endAt) ?? null;
}

/**
 * Calculates the new scrollLeft after a zoom/layout change so the selected timestamp
 * remains at the same viewport-relative x coordinate.
 */
export function calculateAnchoredScrollLeft({ previousLayout, nextLayout, anchorTimestamp, currentScrollLeft, viewportWidth }) {
  assertLayout(previousLayout);
  assertLayout(nextLayout);
  assertFinite(anchorTimestamp, "anchorTimestamp");
  assertFinite(currentScrollLeft, "currentScrollLeft");
  assertFinite(viewportWidth, "viewportWidth");
  if (viewportWidth < 0) throw new RangeError("viewportWidth cannot be negative.");

  const viewportX = timeToX(anchorTimestamp, previousLayout) - currentScrollLeft;
  const requestedScrollLeft = timeToX(anchorTimestamp, nextLayout) - viewportX;
  const maxScrollLeft = Math.max(0, nextLayout.totalWidth - viewportWidth);
  return Math.min(maxScrollLeft, Math.max(0, requestedScrollLeft));
}

class MinHeap {
  #items = [];
  #compare;

  constructor(compare) { this.#compare = compare; }
  get size() { return this.#items.length; }
  peek() { return this.#items[0] ?? null; }

  push(value) {
    const items = this.#items;
    items.push(value);
    let index = items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.#compare(items[parent], value) <= 0) break;
      items[index] = items[parent];
      index = parent;
    }
    items[index] = value;
  }

  pop() {
    const items = this.#items;
    if (!items.length) return null;
    const root = items[0];
    const tail = items.pop();
    if (items.length && tail !== undefined) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= items.length) break;
        let child = left;
        if (right < items.length && this.#compare(items[right], items[left]) < 0) child = right;
        if (this.#compare(tail, items[child]) <= 0) break;
        items[index] = items[child];
        index = child;
      }
      items[index] = tail;
    }
    return root;
  }
}

function compareTimedIntervals(left, right) {
  return left.startAt - right.startAt
    || right.effectiveEndAt - left.effectiveEndAt
    || left.originalIndex - right.originalIndex;
}

/**
 * Interval partitioning for timed items. Uses half-open intervals [start,end),
 * treats point markers as 1ms collision intervals, and assigns the minimum lane count.
 */
export function assignTimelineLanes(items, options = {}) {
  if (!Array.isArray(items)) throw new TypeError("items must be an array.");
  const pointCollisionMs = options.pointCollisionMs ?? POINT_COLLISION_MS;
  if (!Number.isFinite(pointCollisionMs) || pointCollisionMs <= 0) {
    throw new RangeError("pointCollisionMs must be a positive finite number.");
  }

  const intervals = items.map((item, originalIndex) => {
    if (!item || typeof item !== "object") throw new TypeError(`items[${originalIndex}] must be an object.`);
    const startAt = item.visibleStartAt ?? item.startAt;
    const endCandidate = item.visibleEndAt ?? item.visualEndAt ?? item.endAt ?? startAt;
    assertFinite(startAt, `items[${originalIndex}].startAt`);
    assertFinite(endCandidate, `items[${originalIndex}].endAt`);
    if (endCandidate < startAt) throw new RangeError(`items[${originalIndex}] ends before it starts.`);
    const isPoint = endCandidate === startAt;
    return {
      item,
      originalIndex,
      startAt,
      endAt: endCandidate,
      effectiveEndAt: isPoint ? startAt + pointCollisionMs : endCandidate,
      isPoint
    };
  }).sort(compareTimedIntervals);

  const active = new MinHeap((a, b) => a.endAt - b.endAt || a.laneIndex - b.laneIndex);
  const available = new MinHeap((a, b) => a - b);
  const assigned = new Array(intervals.length);
  let nextLaneIndex = 0;

  for (const interval of intervals) {
    while (active.size && active.peek().endAt <= interval.startAt) {
      available.push(active.pop().laneIndex);
    }
    const laneIndex = available.size ? available.pop() : nextLaneIndex++;
    active.push({ endAt: interval.effectiveEndAt, laneIndex });
    assigned[interval.originalIndex] = {
      item: interval.item,
      sourceTaskId: interval.item.sourceTaskId ?? interval.item.task?.id ?? null,
      laneIndex,
      startAt: interval.startAt,
      endAt: interval.endAt,
      isPoint: interval.isPoint
    };
  }

  const laneCount = nextLaneIndex;
  return assigned.map((entry) => ({ ...entry, laneCount }));
}

/** Assigns the minimum number of stacked rows to all-day date ranges. */
export function assignAllDayRows(items) {
  if (!Array.isArray(items)) throw new TypeError("items must be an array.");
  const normalized = items.map((item, originalIndex) => {
    if (!item || typeof item !== "object") throw new TypeError(`items[${originalIndex}] must be an object.`);
    const startDate = item.visibleStartDate ?? item.startDate;
    const endDateExclusive = item.visibleEndDateExclusive ?? item.endDateExclusive;
    if (typeof startDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)
      || typeof endDateExclusive !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(endDateExclusive)) {
      throw new TypeError(`items[${originalIndex}] requires YYYY-MM-DD start and exclusive end dates.`);
    }
    if (endDateExclusive <= startDate) throw new RangeError(`items[${originalIndex}] has a non-positive date range.`);
    return { item, originalIndex, startDate, endDateExclusive };
  }).sort((a, b) => a.startDate.localeCompare(b.startDate)
    || b.endDateExclusive.localeCompare(a.endDateExclusive)
    || a.originalIndex - b.originalIndex);

  const active = new MinHeap((a, b) => a.endDateExclusive.localeCompare(b.endDateExclusive) || a.rowIndex - b.rowIndex);
  const available = new MinHeap((a, b) => a - b);
  const assigned = new Array(items.length);
  let nextRowIndex = 0;

  for (const range of normalized) {
    while (active.size && active.peek().endDateExclusive <= range.startDate) {
      available.push(active.pop().rowIndex);
    }
    const rowIndex = available.size ? available.pop() : nextRowIndex++;
    active.push({ endDateExclusive: range.endDateExclusive, rowIndex });
    assigned[range.originalIndex] = {
      item: range.item,
      sourceTaskId: range.item.sourceTaskId ?? range.item.task?.id ?? null,
      rowIndex,
      startDate: range.startDate,
      endDateExclusive: range.endDateExclusive
    };
  }
  const rowCount = nextRowIndex;
  return assigned.map((entry) => ({ ...entry, rowCount }));
}

/**
 * Adds pixel geometry and minimum collision lanes to timed/deadline projections.
 * All-day items are intentionally laid out in their own independent row system.
 */
export function layoutTimedTimelineItems(items, layout, options = {}) {
  assertLayout(layout);
  if (!Array.isArray(items)) throw new TypeError("items must be an array.");
  const timed = items.filter((item) => item.kind !== "all-day");
  const laneAssignments = assignTimelineLanes(timed, options);
  return laneAssignments.map((entry) => {
    const startAt = entry.item.visibleStartAt ?? entry.item.startAt;
    const endAt = entry.item.visibleEndAt ?? entry.item.visualEndAt ?? entry.item.endAt ?? startAt;
    const x = timeToX(startAt, layout);
    const endX = timeToX(endAt, layout);
    return {
      ...entry,
      x,
      endX,
      width: Math.max(0, endX - x),
      durationSource: entry.item.durationSource ?? (entry.isPoint ? "point" : "scheduled")
    };
  });
}

/** Adds independent stacked-row geometry for all-day bars above the timed axis. */
export function layoutAllDayTimelineItems(items, layout) {
  assertLayout(layout);
  if (!Array.isArray(items)) throw new TypeError("items must be an array.");
  const allDay = items.filter((item) => item.kind === "all-day");
  const rows = assignAllDayRows(allDay);
  return rows.map((entry) => {
    const startAt = entry.item.visibleStartAt;
    const endAt = entry.item.visibleEndAt;
    assertFinite(startAt, `all-day ${entry.sourceTaskId ?? "item"} visibleStartAt`);
    assertFinite(endAt, `all-day ${entry.sourceTaskId ?? "item"} visibleEndAt`);
    const x = timeToX(startAt, layout);
    const endX = timeToX(endAt, layout);
    return { ...entry, x, endX, width: Math.max(0, endX - x) };
  });
}

/**
 * Counts unique tasks intersecting each compressed curtain. The returned IDs are
 * useful for a compact indicator/list; the canonical tasks remain untouched.
 */
export function getCollapsedCurtainActivity(items, layout) {
  assertLayout(layout);
  if (!Array.isArray(items)) throw new TypeError("items must be an array.");
  return layout.segments
    .filter((segment) => segment.kind === "night" && segment.isCollapsed)
    .map((segment) => {
      const ids = new Set();
      for (const item of items) {
        const startAt = item.visibleStartAt ?? item.startAt;
        const endAt = item.visibleEndAt ?? item.visualEndAt ?? item.endAt ?? startAt;
        if (!Number.isFinite(startAt) || !Number.isFinite(endAt)) continue;
        const intersects = endAt === startAt
          ? startAt >= segment.startAt && startAt < segment.endAt
          : startAt < segment.endAt && endAt > segment.startAt;
        if (item.kind === "all-day") continue;
        if (intersects) {
          const sourceId = item.sourceTaskId ?? item.task?.id;
          if (sourceId !== undefined && sourceId !== null) ids.add(sourceId);
        }
      }
      return { segmentId: segment.id, count: ids.size, sourceTaskIds: Array.from(ids) };
    });
}

/** Splits timed projections at night/day boundaries while retaining their source identity. */
export function splitTimedProjectionIntoSegments(item, layout) {
  assertLayout(layout);
  if (!item || item.kind === "all-day") throw new TypeError("A timed or deadline projection is required.");
  const startAt = item.visibleStartAt ?? item.startAt;
  const endAt = item.visibleEndAt ?? item.visualEndAt ?? item.endAt ?? startAt;
  assertFinite(startAt, "item.startAt");
  assertFinite(endAt, "item.endAt");
  if (endAt < startAt) throw new RangeError("A timeline item cannot end before it starts.");

  const sourceTaskId = item.sourceTaskId ?? item.task?.id ?? null;
  const isPoint = endAt === startAt;
  if (isPoint) {
    const segment = getTimelineSegmentAtTime(startAt, layout);
    if (!segment) return [];
    return [{
      sourceTaskId,
      segmentId: segment.id,
      kind: item.kind,
      startAt,
      endAt,
      x: timeToX(startAt, layout),
      width: 0,
      isPoint: true,
      isCollapsed: segment.isCollapsed,
      hiddenByCurtain: segment.isCollapsed,
      continuesBefore: false,
      continuesAfter: false
    }];
  }

  const fragments = [];
  for (const segment of layout.segments) {
    const fragmentStart = Math.max(startAt, segment.startAt);
    const fragmentEnd = Math.min(endAt, segment.endAt);
    if (fragmentEnd <= fragmentStart) continue;
    const x = timeToX(fragmentStart, layout);
    const endX = timeToX(fragmentEnd, layout);
    fragments.push({
      sourceTaskId,
      segmentId: segment.id,
      kind: item.kind,
      startAt: fragmentStart,
      endAt: fragmentEnd,
      x,
      width: Math.max(0, endX - x),
      isPoint: false,
      isCollapsed: segment.isCollapsed,
      hiddenByCurtain: segment.isCollapsed,
      continuesBefore: fragmentStart > startAt
        || (fragmentStart === layout.startAt && item.continuesBefore === true),
      continuesAfter: fragmentEnd < endAt
        || (fragmentEnd === layout.endAt && item.continuesAfter === true)
    });
  }
  return fragments;
}
