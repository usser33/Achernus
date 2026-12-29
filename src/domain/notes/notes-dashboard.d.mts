export interface ProjectNotesDashboardNote {
  id: string;
  projectId: string | null;
  title: string;
  content?: string;
  category?: string;
  pinned?: boolean;
  tags?: string[];
  relatedTaskIds?: string[];
  createdAt?: number;
  updatedAt?: number;
  sizeBytes?: number;
  filePath?: string;
}
export interface ProjectNotesDashboardProject {
  id: string;
  name: string;
  color?: string | null;
  archivedAt?: number | null;
}
export function selectProjectNotes<T extends ProjectNotesDashboardNote>(notes?: T[]): T[];
export function buildProjectNotesDashboard<T extends ProjectNotesDashboardNote>(notes?: T[], projects?: ProjectNotesDashboardProject[], now?: number): {
  scope: "project-notes";
  stats: { totalNotes: number; totalSizeBytes: number; projectCount: number; representedProjectCount: number; averageSizeBytes: number; favorites: number; recentlyUpdated: number; recentlyCreated: number; unresolvedProjectNotes: number; duplicateNoteIds: number };
  projectBreakdown: Array<{ id: string; name: string; color: string; archived: boolean; unresolved: boolean; noteCount: number; sizeBytes: number; favorites: number; latestUpdate: number; notes: Array<T & { sizeBytes: number; createdAt: number; updatedAt: number }> }>;
  categoryBreakdown: Array<{ name: string; noteCount: number; sizeBytes: number }>;
  activityDays: Array<{ date: string; count: number; isFuture: boolean }>;
  growthMonths: Array<{ key: string; label: string; noteCount: number; createdBytes: number; cumulativeBytes: number; cumulativeNotes: number }>;
  largestNotes: Array<T & { sizeBytes: number; createdAt: number; updatedAt: number }>;
  recentNotes: Array<T & { sizeBytes: number; createdAt: number; updatedAt: number }>;
  topProject: { id: string; name: string; color: string; archived: boolean; unresolved: boolean; noteCount: number; sizeBytes: number; favorites: number; latestUpdate: number; notes: Array<T & { sizeBytes: number; createdAt: number; updatedAt: number }> } | null;
};
export function buildActivityDays(notes?: ProjectNotesDashboardNote[], now?: number, dayCount?: number): Array<{ date: string; count: number; isFuture: boolean }>;
export function buildGrowthMonths(notes?: ProjectNotesDashboardNote[], now?: number, monthCount?: number): Array<{ key: string; label: string; noteCount: number; createdBytes: number; cumulativeBytes: number; cumulativeNotes: number }>;
export function layoutNotesTreemap<T extends { id: string; sizeBytes?: number }>(items?: T[], width?: number, height?: number): Array<T & { weight: number; x: number; y: number; width: number; height: number }>;
export function formatNotesBytes(value: number): string;
