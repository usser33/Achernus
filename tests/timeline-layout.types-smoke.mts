import type { TimelineItemProjection } from "../src/domain/tasks/timeline-projection.mjs";
import { createDailyTimelineWindow } from "../src/domain/tasks/timeline-projection.mjs";
import {
  assignAllDayRows,
  assignTimelineLanes,
  calculateAnchoredScrollLeft,
  createTimelineLayout,
  layoutAllDayTimelineItems,
  layoutTimedTimelineItems,
  timeToX,
  xToTime
} from "../src/domain/tasks/timeline-layout.mjs";

const date = new Date(2027, 0, 4);
const window = createDailyTimelineWindow(date);
const layout = createTimelineLayout(window, { zoomLevel: 4, previousNightCollapsed: true });
const base: TimelineItemProjection = {
  sourceTaskId: "UVO-1",
  kind: "timed",
  task: { id: "UVO-1", startAt: 1, dueAt: 2, estimatedMinutes: null },
  startAt: 1,
  endAt: 2,
  visualEndAt: 2,
  durationSource: "scheduled",
  continuesBefore: false,
  continuesAfter: false,
  visibleStartAt: 1,
  visibleEndAt: 2,
  warnings: []
};
const allDay: TimelineItemProjection = {
  ...base,
  kind: "all-day",
  startAt: null,
  endAt: null,
  visualEndAt: null,
  durationSource: "date-range",
  startDate: "2027-01-04",
  endDateExclusive: "2027-01-05",
  visibleStartDate: "2027-01-04",
  visibleEndDateExclusive: "2027-01-05",
  visibleStartAt: window.startAt,
  visibleEndAt: window.endAt
};
assignTimelineLanes([base]);
assignAllDayRows([allDay]);
layoutTimedTimelineItems([base], layout);
layoutAllDayTimelineItems([allDay], layout);
const x = timeToX(window.day.startAt, layout);
xToTime(x, layout);
calculateAnchoredScrollLeft({
  previousLayout: layout,
  nextLayout: createTimelineLayout(window, { zoomLevel: 5 }),
  anchorTimestamp: window.day.startAt,
  currentScrollLeft: 0,
  viewportWidth: 1200
});
