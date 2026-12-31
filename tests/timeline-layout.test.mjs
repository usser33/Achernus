import test from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'America/New_York';

import { createDailyTimelineWindow } from '../src/domain/tasks/timeline-projection.mjs';
import {
  DEFAULT_COLLAPSED_CURTAIN_WIDTH,
  DEFAULT_TIMELINE_ZOOM_LEVEL,
  TIMELINE_ZOOM_PIXELS_PER_HOUR,
  assignAllDayRows,
  assignTimelineLanes,
  calculateAnchoredScrollLeft,
  createTimelineLayout,
  getCollapsedCurtainActivity,
  getTimelineSegmentAtTime,
  layoutAllDayTimelineItems,
  layoutTimedTimelineItems,
  splitTimedProjectionIntoSegments,
  timeToX,
  xToTime
} from '../src/domain/tasks/timeline-layout.mjs';

const localDate = (year, monthIndex, day, hour = 0, minute = 0) =>
  new Date(year, monthIndex, day, hour, minute, 0, 0);
const createWindow = (date = localDate(2027, 0, 4), options) => createDailyTimelineWindow(date, options);
const createLayout = (date, options) => createTimelineLayout(createWindow(date), options);
const at = (date, hour, minute = 0) => localDate(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute).getTime();

function item(id, startAt, endAt, extra = {}) {
  return { sourceTaskId: id, kind: 'timed', startAt, endAt, visibleStartAt: startAt, visibleEndAt: endAt, visualEndAt: endAt, ...extra };
}

test('default layout has two fixed-width collapsed curtains and a zoom-scaled daytime segment', () => {
  const layout = createLayout();
  assert.equal(layout.zoomLevel, DEFAULT_TIMELINE_ZOOM_LEVEL);
  assert.equal(layout.pixelsPerHour, TIMELINE_ZOOM_PIXELS_PER_HOUR[3]);
  assert.equal(layout.segments[0].width, DEFAULT_COLLAPSED_CURTAIN_WIDTH);
  assert.equal(layout.segments[2].width, DEFAULT_COLLAPSED_CURTAIN_WIDTH);
  assert.equal(layout.segments[1].width, 16 * layout.pixelsPerHour);
  assert.equal(layout.totalWidth, (2 * DEFAULT_COLLAPSED_CURTAIN_WIDTH) + (16 * layout.pixelsPerHour));
});

test('expanded night curtains use the same pixels-per-hour scale as daytime', () => {
  const layout = createLayout(localDate(2027, 0, 4), { previousNightCollapsed: false, nextNightCollapsed: false });
  for (const segment of layout.segments) {
    assert.equal(segment.isCollapsed, false);
    assert.equal(segment.width, segment.actualHours * layout.pixelsPerHour);
  }
  assert.equal(layout.totalWidth, 32 * layout.pixelsPerHour);
});

test('collapsed curtain widths do not change when zoom changes', () => {
  const low = createLayout(localDate(2027, 0, 4), { zoomLevel: 1, collapsedCurtainWidth: 123 });
  const high = createLayout(localDate(2027, 0, 4), { zoomLevel: 7, collapsedCurtainWidth: 123 });
  assert.equal(low.segments[0].width, 123);
  assert.equal(high.segments[0].width, 123);
  assert.equal(low.segments[2].width, 123);
  assert.equal(high.segments[2].width, 123);
  assert.notEqual(low.segments[1].width, high.segments[1].width);
});

test('one curtain may be expanded independently of the other', () => {
  const layout = createLayout(localDate(2027, 0, 4), { previousNightCollapsed: false, nextNightCollapsed: true });
  assert.equal(layout.segments[0].isCollapsed, false);
  assert.equal(layout.segments[1].isCollapsed, false);
  assert.equal(layout.segments[2].isCollapsed, true);
});

test('time-to-x and x-to-time round-trip through compressed and expanded night segments', () => {
  const collapsed = createLayout();
  const expanded = createLayout(localDate(2027, 0, 4), { previousNightCollapsed: false, nextNightCollapsed: false });
  for (const layout of [collapsed, expanded]) {
    const span = layout.endAt - layout.startAt;
    for (const ratio of [0, 0.01, 0.125, 0.25, 0.5, 0.75, 0.99, 1]) {
      const timestamp = layout.startAt + span * ratio;
      const x = timeToX(timestamp, layout);
      const restored = xToTime(x, layout);
      assert.ok(Math.abs(restored - timestamp) < 0.001, `round trip error ${restored - timestamp}ms`);
    }
  }
});

test('segment boundaries map to one continuous coordinate with no visual gap', () => {
  const layout = createLayout();
  for (let index = 0; index < layout.segments.length - 1; index += 1) {
    const left = layout.segments[index];
    const right = layout.segments[index + 1];
    assert.equal(left.endAt, right.startAt);
    assert.equal(left.endX, right.startX);
    assert.equal(timeToX(left.endAt, layout), left.endX);
    assert.equal(xToTime(right.startX, layout), right.startAt);
  }
});

test('the final endpoint is included while timestamps outside the window are rejected', () => {
  const layout = createLayout();
  assert.equal(timeToX(layout.endAt, layout), layout.totalWidth);
  assert.equal(xToTime(layout.totalWidth, layout), layout.endAt);
  assert.throws(() => timeToX(layout.startAt - 1, layout), /outside/);
  assert.throws(() => timeToX(layout.endAt + 1, layout), /outside/);
  assert.throws(() => xToTime(-0.1, layout), /outside/);
  assert.throws(() => xToTime(layout.totalWidth + 0.1, layout), /outside/);
});

test('segment lookup assigns a boundary to the following segment', () => {
  const layout = createLayout();
  assert.equal(getTimelineSegmentAtTime(layout.segments[0].endAt, layout).id, 'day');
  assert.equal(getTimelineSegmentAtTime(layout.segments[1].endAt, layout).id, 'nextNight');
  assert.equal(getTimelineSegmentAtTime(layout.endAt, layout), null);
});

test('anchored zoom preserves the timestamp viewport position when clamping is not needed', () => {
  const date = localDate(2027, 0, 4);
  const previousLayout = createLayout(date, { zoomLevel: 3 });
  const nextLayout = createLayout(date, { zoomLevel: 6 });
  const anchorTimestamp = at(date, 14, 30);
  const currentScrollLeft = 420;
  const viewportWidth = 900;
  const oldViewportX = timeToX(anchorTimestamp, previousLayout) - currentScrollLeft;
  const nextScrollLeft = calculateAnchoredScrollLeft({
    previousLayout, nextLayout, anchorTimestamp, currentScrollLeft, viewportWidth
  });
  const newViewportX = timeToX(anchorTimestamp, nextLayout) - nextScrollLeft;
  assert.ok(Math.abs(oldViewportX - newViewportX) < 0.001);
});

test('anchored zoom clamps scroll position to the new content bounds', () => {
  const date = localDate(2027, 0, 4);
  const previousLayout = createLayout(date, { zoomLevel: 4 });
  const nextLayout = createLayout(date, { zoomLevel: 1 });
  const scrollLeft = calculateAnchoredScrollLeft({
    previousLayout,
    nextLayout,
    anchorTimestamp: previousLayout.startAt,
    currentScrollLeft: 0,
    viewportWidth: nextLayout.totalWidth + 50
  });
  assert.equal(scrollLeft, 0);
});

test('overlapping timed intervals use the minimum number of parallel lanes', () => {
  const date = localDate(2027, 0, 4);
  const assignments = assignTimelineLanes([
    item('A', at(date, 9), at(date, 10)),
    item('B', at(date, 9, 30), at(date, 11)),
    item('C', at(date, 10), at(date, 12)),
    item('D', at(date, 11), at(date, 12))
  ]);
  assert.equal(new Set(assignments.map((entry) => entry.laneCount)).size, 1);
  assert.equal(assignments[0].laneCount, 2);
  const byId = Object.fromEntries(assignments.map((entry) => [entry.sourceTaskId, entry.laneIndex]));
  assert.equal(byId.A, byId.C, 'A and C are adjacent, not overlapping');
  assert.equal(byId.B, byId.D, 'B and D are adjacent, not overlapping');
});

test('same-time point markers occupy distinct lanes and do not mutate their source items', () => {
  const date = localDate(2027, 0, 4);
  const pointA = item('point-A', at(date, 9), at(date, 9));
  const pointB = item('point-B', at(date, 9), at(date, 9));
  const assignments = assignTimelineLanes([pointA, pointB]);
  assert.equal(assignments[0].laneCount, 2);
  assert.notEqual(assignments[0].laneIndex, assignments[1].laneIndex);
  assert.equal(pointA.endAt, pointA.startAt);
  assert.equal(pointB.endAt, pointB.startAt);
});

test('a point exactly at the end of an event can reuse that event lane', () => {
  const date = localDate(2027, 0, 4);
  const assignments = assignTimelineLanes([
    item('block', at(date, 9), at(date, 10)),
    item('marker', at(date, 10), at(date, 10))
  ]);
  assert.equal(assignments[0].laneCount, 1);
  assert.equal(assignments[0].laneIndex, assignments[1].laneIndex);
});

test('lane allocation is deterministic for equal timestamps and respects half-open intervals', () => {
  const date = localDate(2027, 0, 4);
  const entries = [
    item('first', at(date, 9), at(date, 10)),
    item('second', at(date, 10), at(date, 11))
  ];
  const once = assignTimelineLanes(entries);
  const twice = assignTimelineLanes(entries);
  assert.deepEqual(once.map((entry) => entry.laneIndex), twice.map((entry) => entry.laneIndex));
  assert.equal(once[0].laneIndex, once[1].laneIndex);
});

test('all-day bars are stacked in independent minimum rows with exclusive end dates', () => {
  const assignments = assignAllDayRows([
    { sourceTaskId: 'A', startDate: '2027-01-01', endDateExclusive: '2027-01-03' },
    { sourceTaskId: 'B', startDate: '2027-01-02', endDateExclusive: '2027-01-04' },
    { sourceTaskId: 'C', startDate: '2027-01-03', endDateExclusive: '2027-01-05' },
    { sourceTaskId: 'D', startDate: '2027-01-05', endDateExclusive: '2027-01-06' }
  ]);
  const byId = Object.fromEntries(assignments.map((entry) => [entry.sourceTaskId, entry.rowIndex]));
  assert.equal(assignments[0].rowCount, 2);
  assert.equal(byId.A, byId.C, 'A ends exactly when C begins');
  assert.equal(byId.D, byId.A, 'D can reuse a row after the previous range ends');
  assert.notEqual(byId.A, byId.B);
});

test('projected timed items gain x/width geometry and lane assignments', () => {
  const date = localDate(2027, 0, 4);
  const layout = createLayout(date);
  const projections = [
    item('meeting', at(date, 9), at(date, 10)),
    item('overlap', at(date, 9, 30), at(date, 10, 30)),
    { sourceTaskId: 'holiday', kind: 'all-day', startAt: null, endAt: null }
  ];
  const geometry = layoutTimedTimelineItems(projections, layout);
  assert.equal(geometry.length, 2);
  assert.ok(geometry.every((entry) => entry.width > 0));
  assert.equal(geometry[0].laneCount, 2);
  assert.notEqual(geometry[0].laneIndex, geometry[1].laneIndex);
});


test('all-day projections receive continuous x/width geometry and independent row positions', () => {
  const date = localDate(2027, 0, 4);
  const layout = createLayout(date);
  const projections = [
    {
      sourceTaskId: 'all-day-A', kind: 'all-day',
      startDate: '2027-01-04', endDateExclusive: '2027-01-06',
      visibleStartDate: '2027-01-04', visibleEndDateExclusive: '2027-01-05',
      visibleStartAt: layout.startAt, visibleEndAt: layout.endAt
    },
    {
      sourceTaskId: 'all-day-B', kind: 'all-day',
      startDate: '2027-01-04', endDateExclusive: '2027-01-05',
      visibleStartDate: '2027-01-04', visibleEndDateExclusive: '2027-01-05',
      visibleStartAt: layout.startAt, visibleEndAt: layout.endAt
    }
  ];
  const geometry = layoutAllDayTimelineItems(projections, layout);
  assert.equal(geometry.length, 2);
  assert.equal(geometry[0].rowCount, 2);
  assert.notEqual(geometry[0].rowIndex, geometry[1].rowIndex);
  assert.ok(geometry.every((entry) => entry.x === 0 && entry.endX === layout.totalWidth));
  assert.ok(geometry.every((entry) => entry.width === layout.totalWidth));
});

test('collapsed curtain activity counts unique task identities for each curtain', () => {
  const date = localDate(2027, 0, 4);
  const layout = createLayout(date);
  const [previous, , next] = layout.segments;
  const activity = getCollapsedCurtainActivity([
    item('overnight-A', previous.startAt + 60_000, layout.segments[1].startAt + 60_000),
    item('overnight-A', previous.startAt + 60_000, layout.segments[1].startAt + 60_000),
    item('overnight-B', previous.startAt + 2 * 60_000, previous.endAt - 60_000),
    item('late-C', next.startAt + 60_000, next.endAt - 60_000),
    item('day-only', layout.segments[1].startAt + 60_000, layout.segments[1].startAt + 5 * 60_000),
    { sourceTaskId: 'all-day', kind: 'all-day', visibleStartAt: layout.startAt, visibleEndAt: layout.endAt }
  ], layout);
  assert.deepEqual(activity.map((entry) => [entry.segmentId, entry.count]), [
    ['previousNight', 2], ['nextNight', 1]
  ]);
});

test('a cross-midnight task is split at day/night boundaries without losing identity', () => {
  const date = localDate(2027, 0, 4);
  const layout = createLayout(date, { previousNightCollapsed: false, nextNightCollapsed: false });
  const startAt = layout.segments[0].startAt + 60 * 60_000;
  const endAt = layout.segments[2].startAt + 2 * 60 * 60_000;
  const fragments = splitTimedProjectionIntoSegments({
    sourceTaskId: 'overnight-task', kind: 'timed', visibleStartAt: startAt, visibleEndAt: endAt
  }, layout);
  assert.equal(fragments.length, 3);
  assert.deepEqual(fragments.map((fragment) => fragment.segmentId), ['previousNight', 'day', 'nextNight']);
  assert.ok(fragments.every((fragment) => fragment.sourceTaskId === 'overnight-task'));
  assert.equal(fragments[0].continuesBefore, false);
  assert.equal(fragments[0].continuesAfter, true);
  assert.equal(fragments[1].continuesBefore, true);
  assert.equal(fragments[1].continuesAfter, true);
  assert.equal(fragments[2].continuesBefore, true);
  assert.equal(fragments[2].continuesAfter, false);
});

test('collapsed curtain fragments are marked hidden while expanded day fragments remain visible', () => {
  const date = localDate(2027, 0, 4);
  const layout = createLayout(date);
  const startAt = layout.segments[0].startAt + 60 * 60_000;
  const endAt = layout.segments[1].startAt + 60 * 60_000;
  const fragments = splitTimedProjectionIntoSegments({
    sourceTaskId: 'night-to-day', kind: 'timed', visibleStartAt: startAt, visibleEndAt: endAt
  }, layout);
  assert.equal(fragments.length, 2);
  assert.equal(fragments[0].hiddenByCurtain, true);
  assert.equal(fragments[1].hiddenByCurtain, false);
});


test('viewport clipping continuation flags survive segment fragmentation', () => {
  const layout = createLayout();
  const fragments = splitTimedProjectionIntoSegments({
    sourceTaskId: 'continues-through-viewport',
    kind: 'timed',
    visibleStartAt: layout.startAt,
    visibleEndAt: layout.endAt,
    continuesBefore: true,
    continuesAfter: true
  }, layout);
  assert.equal(fragments[0].continuesBefore, true);
  assert.equal(fragments.at(-1).continuesAfter, true);
});

test('point projections produce a zero-width marker in exactly one segment', () => {
  const layout = createLayout();
  const pointAt = layout.segments[1].startAt + 1234;
  const fragments = splitTimedProjectionIntoSegments({
    sourceTaskId: 'deadline', kind: 'deadline', visibleStartAt: pointAt, visibleEndAt: pointAt
  }, layout);
  assert.equal(fragments.length, 1);
  assert.equal(fragments[0].width, 0);
  assert.equal(fragments[0].segmentId, 'day');
});

test('spring DST night curtain uses the actual seven-hour elapsed duration when expanded', () => {
  const date = localDate(2027, 2, 14);
  const window = createWindow(date);
  assert.equal((window.previousNight.endAt - window.previousNight.startAt) / 3_600_000, 7);
  const collapsed = createTimelineLayout(window);
  const expanded = createTimelineLayout(window, { previousNightCollapsed: false });
  assert.equal(collapsed.segments[0].width, DEFAULT_COLLAPSED_CURTAIN_WIDTH);
  assert.equal(expanded.segments[0].width, 7 * expanded.pixelsPerHour);
});

test('autumn DST night curtain uses the actual nine-hour elapsed duration when expanded', () => {
  const date = localDate(2027, 10, 7);
  const window = createWindow(date);
  assert.equal((window.previousNight.endAt - window.previousNight.startAt) / 3_600_000, 9);
  const expanded = createTimelineLayout(window, { previousNightCollapsed: false });
  assert.equal(expanded.segments[0].width, 9 * expanded.pixelsPerHour);
});

test('invalid zoom levels, curtain widths and interval data are rejected', () => {
  const window = createWindow();
  assert.throws(() => createTimelineLayout(window, { zoomLevel: 0 }), /zoomLevel/);
  assert.throws(() => createTimelineLayout(window, { zoomLevel: 8 }), /zoomLevel/);
  assert.throws(() => createTimelineLayout(window, { collapsedCurtainWidth: 0 }), /collapsedCurtainWidth/);
  assert.throws(() => assignTimelineLanes([{ startAt: 10, endAt: 9 }]), /ends before/);
  assert.throws(() => assignAllDayRows([{ startDate: '2027-01-02', endDateExclusive: '2027-01-02' }]), /non-positive/);
});
