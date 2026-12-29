export type GeneralNotesScope = "all" | "favorites" | "unassigned";
export type GeneralNotesSort = "updated-desc" | "updated-asc" | "title-asc" | "created-desc";
export interface GeneralNotesRecord {
  id: string;
  projectId: string | null;
  projectName?: string;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}
export interface GeneralNotesFilterOptions {
  query?: string;
  projectFilter?: string;
  categoryFilter?: string;
  scope?: GeneralNotesScope;
  sort?: GeneralNotesSort;
}
export function filterGeneralNotes<T extends GeneralNotesRecord>(notes: T[], options?: GeneralNotesFilterOptions): T[];
export function getGeneralNotesStats(notes: GeneralNotesRecord[], now?: number): { total: number; favorites: number; projects: number; recentlyUpdated: number };
