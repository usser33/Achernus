export function normalizeDashboardWidgetConfiguration(
  type: string,
  value?: Record<string, unknown>
): Record<string, unknown> & { title: string; span: 4 | 6 | 8 | 12; height: "compact" | "regular" | "tall"; limit: number };
export interface NormalizedWorkspaceColumnBlock {
  id: string;
  type: string;
  title: string;
  body: string;
  tone: string;
  alignment: string;
  configuration?: Record<string, unknown>;
}
export function normalizeWorkspaceColumns(value: unknown): Array<{ id: string; blocks: NormalizedWorkspaceColumnBlock[] }>;
export function insertDashboardWidgetRow<T extends { id: string; order: number }>(currentRows: T[], newRow: T, afterId?: string | null): T[];
export function reorderDashboardWidgetRows<T extends { id: string; order: number }>(
  currentRows: T[],
  requestedIds: string[]
): T[];
