export interface AnkiTemplateRenderOptions {
  fields?: Record<string, string>;
  cardOrdinal?: number;
  reveal?: boolean;
  tags?: string[] | string;
  deckName?: string;
  cardName?: string;
  noteTypeName?: string;
  cardFlag?: number;
  frontSide?: string;
}
export function escapeAnkiHtml(value: unknown): string;
export function stripAnkiHtml(value: unknown): string;
export function renderClozeField(value: unknown, cardOrdinal?: number, reveal?: boolean): string;
export function renderAnkiTemplate(template: string, options?: AnkiTemplateRenderOptions): string;
export function collectAnkiMediaReferences(value: unknown): string[];
export function extractAnkiPlainText(value: unknown): string;
export function sanitizeAnkiCss(css: unknown): string;
