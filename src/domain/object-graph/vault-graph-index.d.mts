import type { ObjectGraphSnapshot } from "./object-graph.mjs";

export interface VaultGraphIndexFile {
  path: string;
  basename: string;
  extension: string;
  parent?: { path: string } | null;
  stat?: { mtime: number; size: number };
}

export interface VaultGraphIndexFolder {
  path: string;
  children: unknown[];
}

export interface VaultGraphIndexScope {
  mode: "vault" | "folders";
  folders?: string[];
}

export interface VaultGraphIndexProgress {
  scannedFiles: number;
  totalFiles: number;
  indexedNodes: number;
}

export interface VaultGraphIndexResult {
  cancelled: boolean;
  scannedFiles: number;
  totalFiles: number;
  snapshot: ObjectGraphSnapshot | null;
}

export interface VaultGraphIndexOptions {
  vault: {
    getMarkdownFiles(): VaultGraphIndexFile[];
    getAbstractFileByPath(path: string): unknown;
  };
  metadataCache: {
    getFileCache(file: VaultGraphIndexFile): {
      frontmatter?: Record<string, unknown>;
      links?: Array<{ link?: string }>;
    } | null;
    getFirstLinkpathDest(link: string, sourcePath: string): { path: string } | null;
  };
  scope: VaultGraphIndexScope;
  isFile(value: unknown): value is VaultGraphIndexFile;
  isFolder(value: unknown): value is VaultGraphIndexFolder;
  batchSize?: number;
  signal?: AbortSignal;
  onProgress?: (progress: VaultGraphIndexProgress) => void;
  yieldControl?: () => Promise<void>;
}

export function scanVaultGraphIndex(options: VaultGraphIndexOptions): Promise<VaultGraphIndexResult>;
