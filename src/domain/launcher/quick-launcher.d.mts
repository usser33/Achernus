export type QuickLauncherMode = "all" | "commands" | "create" | "content" | "headings" | "tags" | "folders" | "editors";
export type QuickLauncherCreateType = "task" | "project" | "note" | "capture" | null;
export interface ParsedQuickLauncherInput {
  mode: QuickLauncherMode;
  query: string;
  createType: QuickLauncherCreateType;
  hasPrefix: boolean;
}
export function parseQuickLauncherInput(rawInput: string): ParsedQuickLauncherInput;
export function fuzzyMatchScore(query: string, candidate: string): number;
export function extractProjectMention(title: string, projects?: Array<{ id: string; name: string }>): { title: string; projectId: string | null; projectFound: boolean };
