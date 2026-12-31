import { TFile, TFolder, type App } from "obsidian";
import type { ObjectGraphSnapshot } from "./object-graph.mjs";
import { buildVaultObjectGraph } from "./vault-graph.mjs";
import type { VaultGraphRecord } from "./vault-graph.mjs";

export type VaultGraphScope =
  | { mode: "vault" }
  | { mode: "folders"; folders: string[] };

export interface VaultGraphProgress {
  scannedFiles: number;
  totalFiles: number;
  indexedNodes: number;
}

export interface VaultGraphScanOptions {
  scope: VaultGraphScope;
  batchSize?: number;
  signal?: AbortSignal;
  onProgress?: (progress: VaultGraphProgress) => void;
}

export interface VaultGraphScanResult {
  cancelled: boolean;
  scannedFiles: number;
  totalFiles: number;
  snapshot: ObjectGraphSnapshot | null;
}

const DEFAULT_BATCH_SIZE = 32;
const NOTE_ID_KEY = "achernus_note_id";
const PROJECT_ID_KEY = "achernus_project_id";
const RELATED_TASK_IDS_KEY = "achernus_related_task_ids";

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string" && item.trim()).map((item) => item.trim()))];
}

function yieldToHost(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

/**
 * Reads only Obsidian's in-memory metadata cache. It never reads Markdown bodies,
 * writes frontmatter, or starts until the user explicitly requests a scan.
 */
export class VaultGraphService {
  constructor(private readonly app: App) {}

  async listFolders(): Promise<string[]> {
    return this.app.vault.getAllLoadedFiles()
      .filter((item) => item instanceof TFolder)
      .map((folder) => folder.path)
      .filter((path) => Boolean(path))
      .sort((a, b) => a.localeCompare(b));
  }

  async scan(options: VaultGraphScanOptions): Promise<VaultGraphScanResult> {
    const folders = options.scope.mode === "folders"
      ? [...new Set(options.scope.folders.filter((folder) => typeof folder === "string" && folder.trim()))]
      : [];

    if (options.scope.mode === "folders" && folders.length === 0) {
      throw new Error("Select at least one Vault folder before indexing.");
    }

    const batchSize = Number.isFinite(options.batchSize)
      ? Math.max(8, Math.min(128, Math.floor(options.batchSize as number)))
      : DEFAULT_BATCH_SIZE;
    let files: TFile[];
    if (options.scope.mode === "vault") {
      files = this.app.vault.getMarkdownFiles();
    } else {
      const selectedFiles = new Map<string, TFile>();
      const collectMarkdownFiles = (folder: TFolder): void => {
        for (const child of folder.children) {
          if (child instanceof TFolder) collectMarkdownFiles(child);
          else if (child instanceof TFile && child.extension.toLowerCase() === "md") selectedFiles.set(child.path, child);
        }
      };
      const selectedFolderObjects: TFolder[] = [];
      for (const folderPath of folders) {
        const folder = this.app.vault.getAbstractFileByPath(folderPath);
        if (!(folder instanceof TFolder)) {
          throw new Error(`The selected folder "${folderPath}" no longer exists. Refresh the folder list and update the scope.`);
        }
        selectedFolderObjects.push(folder);
      }
      for (const folder of selectedFolderObjects) collectMarkdownFiles(folder);
      files = [...selectedFiles.values()];
    }
    const allowedPaths = new Set(files.map((file) => file.path));
    const records: VaultGraphRecord[] = [];
    let scannedFiles = 0;

    options.onProgress?.({ scannedFiles, totalFiles: files.length, indexedNodes: 0 });

    for (let offset = 0; offset < files.length; offset += batchSize) {
      if (options.signal?.aborted) {
        return { cancelled: true, scannedFiles, totalFiles: files.length, snapshot: null };
      }

      const batch = files.slice(offset, offset + batchSize);
      for (const file of batch) {
        const cache = this.app.metadataCache.getFileCache(file);
        const frontmatter = cache?.frontmatter as Record<string, unknown> | undefined;
        const links: string[] = [];

        for (const linkCache of cache?.links ?? []) {
          const link = stringValue(linkCache.link);
          if (!link) continue;
          const destination = this.app.metadataCache.getFirstLinkpathDest(link, file.path);
          if (destination && allowedPaths.has(destination.path)) links.push(destination.path);
        }

        const record: VaultGraphRecord = {
          path: file.path,
          title: file.basename,
          folder: file.parent?.path ?? "",
          updatedAt: Number.isFinite(file.stat.mtime) ? file.stat.mtime : 0,
          sizeBytes: Number.isFinite(file.stat.size) ? file.stat.size : 0,
          links: [...new Set(links)],
          achernusNoteId: stringValue(frontmatter?.[NOTE_ID_KEY]),
          achernusProjectId: stringValue(frontmatter?.[PROJECT_ID_KEY]),
          achernusRelatedTaskIds: stringArray(frontmatter?.[RELATED_TASK_IDS_KEY])
        };
        records.push(record);
      }

      scannedFiles += batch.length;
      options.onProgress?.({ scannedFiles, totalFiles: files.length, indexedNodes: records.length });
      await yieldToHost();
    }

    if (options.signal?.aborted) {
      return { cancelled: true, scannedFiles, totalFiles: files.length, snapshot: null };
    }

    return {
      cancelled: false,
      scannedFiles,
      totalFiles: files.length,
      snapshot: buildVaultObjectGraph(records)
    };
  }
}
