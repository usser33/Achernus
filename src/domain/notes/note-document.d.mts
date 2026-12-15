export const ACHERNUS_NOTES_ROOT: string;
export const ACHERNUS_NOTE_ID_KEY: string;
export function serializeNoteDocument(note: {
  id: string;
  projectId: string | null;
  category?: string;
  pinned?: boolean;
  tags?: string[];
  relatedTaskIds?: string[];
  createdAt?: number;
  content?: string;
}): string;
export function parseNoteDocumentFrontmatter(markdown: string): Record<string, unknown> | null;
export function extractNoteDocumentBody(markdown: string): string;
export function createNoteFileName(value: string, fallback?: string): string;
export function createProjectNotesFolder(projectName: string, projectId: string): string;
