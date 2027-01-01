export interface ParsedAnkiCard {
  sourceNoteId: number;
  sourceCardId: number;
  sourceNoteGuid: string;
  sourceModifiedAt: number;
  noteTypeId: string;
  noteTypeName: string;
  noteTypeKind: "standard" | "cloze" | "image-occlusion" | "unknown";
  cardOrdinal: number;
  templateName: string;
  frontTemplate: string;
  backTemplate: string;
  css: string;
  fields: Record<string, string>;
  tags: string[];
  deckId: string;
  deckName: string;
  cardFlag: number;
}
export interface ParsedAnkiMedia {
  originalName: string;
  mimeType: string;
  data: Uint8Array;
  sizeBytes: number;
}
export interface ParsedAnkiPackage {
  packageName: string;
  packageFormat: 1 | 2 | 3;
  rootDeckName: string;
  decks: Array<{ id: string; name: string; description: string }>;
  noteTypes: Array<{
    id: string;
    name: string;
    fields: string[];
    css: string;
    templates: Array<{ name: string; ord: number; front: string; back: string }>;
    kind: "standard" | "cloze" | "image-occlusion" | "unknown";
  }>;
  cards: ParsedAnkiCard[];
  media: ParsedAnkiMedia[];
  noteCount: number;
}
export function configureAnkiSqlJs(config: { locateFile: (filename: string, prefix: string) => string } | null): void;
export function readAnkiApkgData(bytes: Uint8Array, filename?: string): Promise<ParsedAnkiPackage>;
export function readAnkiApkgFile(file: File): Promise<ParsedAnkiPackage>;
