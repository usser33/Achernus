import type { DailyTimelineWindow, TimelineItemProjection } from "./timeline-projection.mjs";

export const TIMELINE_ZOOM_PIXELS_PER_HOUR: readonly number[];
export const DEFAULT_TIMELINE_ZOOM_LEVEL: 4;
export const DEFAULT_COLLAPSED_CURTAIN_WIDTH: 112;

export interface TimelineLayoutSegment {
  id: "previousNight" | "day" | "nextNight";
  kind: "night" | "day";
  startAt: number;
  endAt: number;
  startX: number;
  endX: number;
  width: number;
  actualHours: number;
  isCollapsed: boolean;
}

export interface TimelineLayout {
  selectedDateKey?: string;
  startAt: number;
  endAt: number;
  zoomLevel: number;
  pixelsPerHour: number;
  collapsedCurtainWidth: number;
  segments: TimelineLayoutSegment[];
  totalWidth: number;
  collapsed: { previousNight: boolean; nextNight: boolean };
}

export interface TimelineLayoutOptions {
  zoomLevel?: number;
  previousNightCollapsed?: boolean;
  nextNightCollapsed?: boolean;
  collapsedCurtainWidth?: number;
}

export interface AnchoredScrollOptions {
  previousLayout: TimelineLayout;
  nextLayout: TimelineLayout;
  anchorTimestamp: number;
  currentScrollLeft: number;
  viewportWidth: number;
}

export interface TimelineLaneAssignment<TItem = unknown> {
  item: TItem;
  sourceTaskId: string | null;
  laneIndex: number;
  laneCount: number;
  startAt: number;
  endAt: number;
  isPoint: boolean;
}

export interface TimelineLaneLayout<TItem = unknown> extends TimelineLaneAssignment<TItem> {
  x: number;
  endX: number;
  width: number;
  durationSource: string;
}

export interface AllDayRowAssignment<TItem = unknown> {
  item: TItem;
  sourceTaskId: string | null;
  rowIndex: number;
  rowCount: number;
  startDate: string;
  endDateExclusive: string;
}

export interface CollapsedCurtainActivity {
  segmentId: "previousNight" | "nextNight";
  count: number;
  sourceTaskIds: string[];
}

export interface TimelineFragment {
  sourceTaskId: string | null;
  segmentId: "previousNight" | "day" | "nextNight";
  kind: string;
  startAt: number;
  endAt: number;
  x: number;
  width: number;
  isPoint: boolean;
  isCollapsed: boolean;
  hiddenByCurtain: boolean;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export function createTimelineLayout(window: DailyTimelineWindow, options?: TimelineLayoutOptions): TimelineLayout;
export function timeToX(timestamp: number, layout: TimelineLayout): number;
export function xToTime(x: number, layout: TimelineLayout): number;
export function getTimelineSegmentAtTime(timestamp: number, layout: TimelineLayout): TimelineLayoutSegment | null;
export function calculateAnchoredScrollLeft(options: AnchoredScrollOptions): number;
export function assignTimelineLanes<TItem>(items: TItem[], options?: { pointCollisionMs?: number }): TimelineLaneAssignment<TItem>[];
export function assignAllDayRows<TItem extends { startDate?: string; endDateExclusive?: string; visibleStartDate?: string; visibleEndDateExclusive?: string }>(items: TItem[]): AllDayRowAssignment<TItem>[];
export function layoutTimedTimelineItems<TItem extends Partial<TimelineItemProjection>>(items: TItem[], layout: TimelineLayout, options?: { pointCollisionMs?: number }): TimelineLaneLayout<TItem>[];
export function layoutAllDayTimelineItems<TItem extends Partial<TimelineItemProjection> & { visibleStartAt: number; visibleEndAt: number }>(items: TItem[], layout: TimelineLayout): Array<AllDayRowAssignment<TItem> & { x: number; endX: number; width: number }>;
export function getCollapsedCurtainActivity(items: Array<Partial<TimelineItemProjection> & { sourceTaskId?: string }>, layout: TimelineLayout): CollapsedCurtainActivity[];
export function splitTimedProjectionIntoSegments(item: Partial<TimelineItemProjection> & { sourceTaskId?: string }, layout: TimelineLayout): TimelineFragment[];
