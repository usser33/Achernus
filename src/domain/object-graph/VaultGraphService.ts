import { TFile, TFolder, type App } from "obsidian";
import { scanVaultGraphIndex } from "./vault-graph-index.mjs";
import type { VaultGraphIndexFile, VaultGraphIndexFolder } from "./vault-graph-index.mjs";
import type { ObjectGraphSnapshot } from "./object-graph.mjs";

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
    return scanVaultGraphIndex({
      vault: this.app.vault,
      metadataCache: this.app.metadataCache,
      scope: options.scope,
      batchSize: options.batchSize,
      signal: options.signal,
      onProgress: options.onProgress,
      isFile: (item): item is VaultGraphIndexFile => item instanceof TFile,
      isFolder: (item): item is VaultGraphIndexFolder => item instanceof TFolder
    });
  }
}
