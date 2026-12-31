import type { VaultGraphRecord } from "./vault-graph.mjs";
import type { VaultGraphScope, VaultGraphProgress, VaultGraphScanResult } from "./VaultGraphService";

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
  scope: VaultGraphScope;
  isFile(value: unknown): value is VaultGraphIndexFile;
  isFolder(value: unknown): value is VaultGraphIndexFolder;
  batchSize?: number;
  signal?: AbortSignal;
  onProgress?: (progress: VaultGraphProgress) => void;
  yieldControl?: () => Promise<void>;
}

export function scanVaultGraphIndex(options: VaultGraphIndexOptions): Promise<VaultGraphScanResult>;
