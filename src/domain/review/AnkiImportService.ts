import { App, TFile, TFolder } from "obsidian";
import type {
  ReviewCard, ReviewDeck, ReviewMediaFile, ReviewAnkiCardSource, ReviewAnkiNoteType
} from "../../core/models/entities";
import type { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { configureAnkiSqlJs, readAnkiApkgFile } from "./anki-apkg-reader.mjs";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm";
import { extractAnkiPlainText } from "./anki-template-renderer.mjs";

const MEDIA_ROOT = "Achernus/Review Media";
const MAX_BACKUP_MEDIA_BYTES = 150 * 1024 * 1024;
const MAX_SINGLE_MEDIA_BYTES = 100 * 1024 * 1024;

export interface AnkiImportSummary {
  deck: ReviewDeck;
  created: number;
  updated: number;
  unchanged: number;
  mediaImported: number;
  mediaBytes: number;
  sourceCards: number;
}

export interface ReviewMediaBackupDocument {
  deckId: string;
  path: string;
  sizeBytes: number;
  dataBase64: string;
}

interface ParsedAnkiCard {
  sourceNoteId: number;
  sourceCardId: number;
  sourceNoteGuid: string;
  sourceModifiedAt: number;
  noteTypeId: string;
  noteTypeName: string;
  noteTypeKind: "standard" | "cloze" | "image-occlusion" | "unknown";
  cardOrdinal: number;
  templateName: string;
  cardFlag: number;
  frontTemplate: string;
  backTemplate: string;
  css: string;
  fields: Record<string, string>;
  tags: string[];
  deckId: string;
  deckName: string;
}

interface ParsedAnkiPackage {
  packageName: string;
  packageFormat: 1 | 2 | 3;
  rootDeckName: string;
  decks: Array<{ id: string; name: string; description: string }>;
  noteTypes: ReviewAnkiNoteType[];
  cards: ParsedAnkiCard[];
  media: Array<{ originalName: string; mimeType: string; data: Uint8Array; sizeBytes: number }>;
  noteCount: number;
}

export class AnkiImportService {
  constructor(
    private readonly app: App,
    private readonly persistence: PersistenceAdapter,
    private readonly events: EventBus
  ) {
    // esbuild embeds the WASM binary as a data URL for Obsidian browser and mobile runtimes.
    configureAnkiSqlJs({ locateFile: () => sqlWasmUrl });
  }

  async preview(file: File): Promise<{
    packageName: string; packageFormat: number; rootDeckName: string;
    cards: number; notes: number; mediaFiles: number; mediaBytes: number; noteTypes: number; deckNames: string[];
  }> {
    const parsed = await readAnkiApkgFile(file) as ParsedAnkiPackage;
    return {
      packageName: parsed.packageName,
      packageFormat: parsed.packageFormat,
      rootDeckName: parsed.rootDeckName,
      cards: parsed.cards.length,
      notes: parsed.noteCount,
      mediaFiles: parsed.media.length,
      mediaBytes: parsed.media.reduce((sum, file) => sum + file.sizeBytes, 0),
      noteTypes: parsed.noteTypes.length,
      deckNames: parsed.decks.map((deck) => deck.name)
    };
  }

  async importFile(file: File): Promise<AnkiImportSummary> {
    const parsed = await readAnkiApkgFile(file) as ParsedAnkiPackage;
    const fingerprint = await fingerprintFile(file);
    const deckId = stableDeckId(parsed.rootDeckName, parsed.noteTypes);
    const now = Date.now();
    const existingDeck = await this.persistence.getReviewDeck(deckId);
    const deck: ReviewDeck = {
      id: deckId,
      name: parsed.rootDeckName,
      description: "Imported from Anki package " + parsed.packageName,
      sourcePackageName: parsed.packageName,
      sourceFingerprint: fingerprint,
      packageFormat: parsed.packageFormat,
      importedAt: existingDeck?.importedAt ?? now,
      updatedAt: now,
      noteCount: parsed.noteCount,
      cardCount: parsed.cards.length,
      mediaCount: parsed.media.length,
      deckNames: [...new Set(parsed.decks.map((item) => item.name))].sort((a, b) => a.localeCompare(b)),
      noteTypes: parsed.noteTypes
    };

    const mediaFiles: ReviewMediaFile[] = [];
    const newlyWrittenPaths: string[] = [];
    let mediaBytes = 0;
    try {
      await this.ensureFolder(MEDIA_ROOT);
      const deckFolder = MEDIA_ROOT + "/" + deckId;
      await this.ensureFolder(deckFolder);
      for (let index = 0; index < parsed.media.length; index += 1) {
        const media = parsed.media[index];
        if (!(media.data instanceof Uint8Array) || media.data.length > MAX_SINGLE_MEDIA_BYTES) {
          throw new Error("An imported Anki media file exceeded the allowed size.");
        }
        const safeName = safeFilename(media.originalName, index);
        const vaultPath = deckFolder + "/" + safeName;
        const existing = this.app.vault.getAbstractFileByPath(vaultPath);
        if (existing instanceof TFile) {
          await this.app.vault.modifyBinary(existing, copyToArrayBuffer(media.data));
        } else {
          await this.app.vault.createBinary(vaultPath, copyToArrayBuffer(media.data));
          newlyWrittenPaths.push(vaultPath);
        }
        mediaBytes += media.sizeBytes;
        mediaFiles.push({
          id: deckId + ":" + media.originalName,
          deckId,
          originalName: media.originalName,
          vaultPath,
          mimeType: media.mimeType,
          sizeBytes: media.sizeBytes,
          createdAt: now
        });
      }

      let created = 0, updated = 0, unchanged = 0;
      const cards: ReviewCard[] = [];
      for (const source of parsed.cards) {
        const sourceKey = makeSourceKey(parsed.rootDeckName, source);
        const existing = await this.persistence.getReviewCardBySourceKey(sourceKey);
        const sourceMeta: ReviewAnkiCardSource = {
          deckId,
          sourceKey,
          sourceDeckName: source.deckName,
          sourceNoteGuid: source.sourceNoteGuid,
          sourceNoteId: source.sourceNoteId,
          sourceCardId: source.sourceCardId,
          sourceModifiedAt: source.sourceModifiedAt,
          noteTypeId: source.noteTypeId,
          cardOrdinal: source.cardOrdinal,
          templateName: source.templateName,
          cardFlag: source.cardFlag,
          fields: source.fields
        };
        const fieldEntries = Object.entries(source.fields);
        const frontText = fieldEntries[0]?.[1] ?? "";
        const backText = fieldEntries[1]?.[1] ?? "";
        const plainPrompt = extractAnkiPlainText(frontText).slice(0, 1200) || "Anki card";
        const plainAnswer = extractAnkiPlainText(backText).slice(0, 2400) || extractAnkiPlainText(frontText).slice(0, 2400) || "Open the imported card to view its content.";
        const title = (source.noteTypeName + " · " + (source.templateName || "Card")).slice(0, 160);
        if (existing) {
          const priorModified = existing.anki?.sourceModifiedAt ?? 0;
          if (source.sourceModifiedAt > priorModified) {
            cards.push({
              ...existing,
              title,
              prompt: plainPrompt,
              answer: plainAnswer,
              tags: source.tags,
              sourceKey,
              sourceDeckId: deckId,
              anki: sourceMeta,
              updatedAt: now
            });
            updated += 1;
          } else {
            // Identical or older shared-deck exports must never reset Review scheduling.
            if (existing.sourceDeckId !== deckId || !existing.anki) {
              cards.push({ ...existing, sourceDeckId: deckId, sourceKey, anki: sourceMeta, updatedAt: now });
              updated += 1;
            } else {
              unchanged += 1;
              cards.push(existing);
            }
          }
        } else {
          cards.push({
            id: createId(),
            title,
            prompt: plainPrompt,
            answer: plainAnswer,
            sourcePath: null,
            projectId: null,
            tags: source.tags,
            sourceKey,
            sourceDeckId: deckId,
            anki: sourceMeta,
            state: "new",
            dueAt: now,
            intervalDays: 0,
            easeFactor: 2.5,
            repetitions: 0,
            lapses: 0,
            lastReviewedAt: null,
            createdAt: now,
            updatedAt: now
          });
          created += 1;
        }
      }
      await this.persistence.importReviewDeck(deck, cards, mediaFiles);
      this.events.emit({ type: "reviews.decks.changed", deckId });
      return {
        deck,
        created,
        updated,
        unchanged,
        mediaImported: mediaFiles.length,
        mediaBytes,
        sourceCards: parsed.cards.length
      };
    } catch (error) {
      for (const path of newlyWrittenPaths) {
        const fileToRemove = this.app.vault.getAbstractFileByPath(path);
        if (fileToRemove instanceof TFile) {
          try { await this.app.vault.delete(fileToRemove); } catch {}
        }
      }
      throw error;
    }
  }

  async listDecks(): Promise<ReviewDeck[]> {
    return this.persistence.listReviewDecks();
  }

  async listMedia(deckId?: string): Promise<ReviewMediaFile[]> {
    return this.persistence.listReviewMediaFiles(deckId);
  }

  getMediaUrl(media: ReviewMediaFile): string {
    return this.app.vault.adapter.getResourcePath(media.vaultPath);
  }

  async deleteDeck(deckId: string): Promise<void> {
    const records = await this.persistence.deleteReviewDeck(deckId);
    for (const record of records) {
      if (!record.vaultPath.startsWith(MEDIA_ROOT + "/" + deckId + "/")) continue;
      const file = this.app.vault.getAbstractFileByPath(record.vaultPath);
      if (file instanceof TFile) {
        try { await this.app.vault.delete(file); } catch (error) {
          console.warn("Achernus: could not remove an imported Anki media file", record.vaultPath, error);
        }
      }
    }
    const folder = this.app.vault.getAbstractFileByPath(MEDIA_ROOT + "/" + deckId);
    if (folder instanceof TFolder && folder.children.length === 0) {
      try { await this.app.vault.delete(folder); } catch {}
    }
    this.events.emit({ type: "reviews.decks.deleted", deckId });
  }

  async exportMediaForBackup(): Promise<ReviewMediaBackupDocument[]> {
    const rows = await this.persistence.listReviewMediaFiles();
    const output: ReviewMediaBackupDocument[] = [];
    let total = 0;
    for (const row of rows) {
      if (!row.vaultPath.startsWith(MEDIA_ROOT + "/")) continue;
      const file = this.app.vault.getAbstractFileByPath(row.vaultPath);
      if (!(file instanceof TFile)) continue;
      const bytes = new Uint8Array(await this.app.vault.readBinary(file));
      total += bytes.length;
      if (total > MAX_BACKUP_MEDIA_BYTES) {
        throw new Error("Imported Anki media exceeds the 150 MB backup limit. Remove unused decks or export a separate media archive before backing up.");
      }
      output.push({
        deckId: row.deckId,
        path: row.vaultPath,
        sizeBytes: bytes.length,
        dataBase64: bytesToBase64(bytes)
      });
    }
    return output;
  }

  async restoreMediaFromBackup(documents: ReviewMediaBackupDocument[]): Promise<{ restored: number; skipped: number }> {
    let restored = 0, skipped = 0;
    for (const document of documents) {
      if (!isSafeBackupMediaPath(document.path, document.deckId)) { skipped += 1; continue; }
      let bytes: Uint8Array;
      try { bytes = base64ToBytes(document.dataBase64); }
      catch { skipped += 1; continue; }
      if (bytes.length !== document.sizeBytes || bytes.length > MAX_SINGLE_MEDIA_BYTES) { skipped += 1; continue; }
      await this.ensureFolder(MEDIA_ROOT);
      await this.ensureFolder(MEDIA_ROOT + "/" + document.deckId);
      const existing = this.app.vault.getAbstractFileByPath(document.path);
      if (existing instanceof TFile) await this.app.vault.modifyBinary(existing, copyToArrayBuffer(bytes));
      else await this.app.vault.createBinary(document.path, copyToArrayBuffer(bytes));
      restored += 1;
    }
    return { restored, skipped };
  }

  private async ensureFolder(path: string): Promise<void> {
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFolder) return;
    if (existing) throw new Error("A file conflicts with the Anki media folder: " + path);
    const parent = path.slice(0, path.lastIndexOf("/"));
    if (parent && !(this.app.vault.getAbstractFileByPath(parent) instanceof TFolder)) await this.ensureFolder(parent);
    await this.app.vault.createFolder(path);
  }
}

function makeSourceKey(deckName: string, source: ParsedAnkiCard): string {
  return "anki:" + deckName.toLowerCase().trim() + ":" + source.noteTypeId + ":" + source.sourceNoteGuid + ":" + source.cardOrdinal;
}

function stableDeckId(deckName: string, noteTypes: ReviewAnkiNoteType[]): string {
  const source = deckName.toLowerCase().trim() + "|" + noteTypes.map((type) => type.id + ":" + type.name).sort().join("|");
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return "anki-" + (hash >>> 0).toString(36);
}

function fingerprintFile(file: File): string {
  return [file.name, file.size, file.lastModified].join(":");
}

function safeFilename(name: string, index: number): string {
  const basename = String(name).normalize("NFC").split(/[\\\\/]/).pop() ?? "";
  const safe = basename.replace(/[^\\p{L}\\p{N}._ -]/gu, "_").replace(/^\\.+/, "").trim();
  const source = basename || "media-" + index;
  let hash = 2166136261;
  for (let position = 0; position < source.length; position += 1) {
    hash ^= source.charCodeAt(position);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36);
  const stem = !safe || safe === "." || safe === ".." ? "media" : safe;
  return stem.slice(0, 150) + "-" + suffix;
}

function isSafeBackupMediaPath(path: string, deckId: string): boolean {
  const prefix = MEDIA_ROOT + "/" + deckId + "/";
  return typeof path === "string" && path.startsWith(prefix) && !path.includes("\\") &&
    !path.split("/").some((part) => part === ".." || part === "." || !part);
}

function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer;
}

function bytesToBase64(bytes: Uint8Array): string {
  let output = "";
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    output += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunk, bytes.length)));
  }
  return btoa(output);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof base64 !== "string" || base64.length > Math.ceil(MAX_SINGLE_MEDIA_BYTES * 4 / 3) + 16) throw new Error("Invalid media backup payload.");
  const binary = atob(base64);
  const output = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) output[index] = binary.charCodeAt(index);
  return output;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}
