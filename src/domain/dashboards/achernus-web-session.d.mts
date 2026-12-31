export type AchernusWebMetadataStatus = "pending" | "ready" | "unavailable";
export type AchernusWebFrameStatus = "blocked" | "restricted" | "allowed" | "unknown" | "http-error" | "non-html";
export interface AchernusWebDiagnostics {
  frameStatus: AchernusWebFrameStatus;
  statusCode: number;
  contentType: string;
  detail: string;
  checkedAt: number;
}
export interface AchernusWebTabRecord {
  id: string;
  url: string;
  title: string;
  faviconUrl: string;
  metadataStatus: AchernusWebMetadataStatus;
  diagnostics?: AchernusWebDiagnostics;
}
export interface AchernusWebHistoryRecord {
  id: string;
  url: string;
  title: string;
  faviconUrl: string;
  visitedAt: number;
}
export const ACHERNUS_WEB_TABS_STORAGE_KEY: string;
export const ACHERNUS_WEB_SELECTED_TAB_STORAGE_KEY: string;
export const ACHERNUS_WEB_HISTORY_STORAGE_KEY: string;
export const ACHERNUS_WEB_MAX_TABS: number;
export const ACHERNUS_WEB_MAX_HISTORY: number;
export function getAchernusFallbackFaviconUrl(pageUrl: string): string;
export function parseAchernusWebMetadata(html: string, pageUrl: string): { title: string; faviconUrl: string };
export function diagnoseAchernusWebResponse(headers: Record<string, string | string[]>, statusCode: number, html: string, pageUrl: string, checkedAt?: number): AchernusWebDiagnostics;
export function restoreAchernusWebTabs(value: unknown): AchernusWebTabRecord[];
export function restoreAchernusWebHistory(value: unknown): AchernusWebHistoryRecord[];
export function addAchernusWebHistory(history: unknown, tab: Partial<AchernusWebHistoryRecord>, visitedAt?: number): AchernusWebHistoryRecord[];
