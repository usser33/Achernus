import { buildVaultObjectGraph } from "./vault-graph.mjs";

const DEFAULT_BATCH_SIZE = 32;
const NOTE_ID_KEY = "achernus_note_id";
const PROJECT_ID_KEY = "achernus_project_id";
const RELATED_TASK_IDS_KEY = "achernus_related_task_ids";

function stringValue(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function stringArray(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value
    .filter((item) => typeof item === "string" && item.trim())
    .map((item) => item.trim()))];
}

function yieldToHost() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function collectMarkdownFiles(vault, scope, isFile, isFolder) {
  if (scope.mode === "vault") {
    const files = vault.getMarkdownFiles();
    return uniqueMarkdownFiles(files, isFile);
  }

  if (scope.mode !== "folders") {
    throw new Error("Choose a Vault indexing scope before starting.");
  }

  const folders = [...new Set(scope.folders
    .filter((folder) => typeof folder === "string" && folder.trim())
    .map((folder) => folder.trim()))];

  if (folders.length === 0) {
    throw new Error("Select at least one Vault folder before indexing.");
  }

  const selectedFolderObjects = folders.map((folderPath) => {
    const folder = vault.getAbstractFileByPath(folderPath);
    if (!isFolder(folder)) {
      throw new Error(`The selected folder "${folderPath}" no longer exists. Refresh the folder list and update the scope.`);
    }
    return folder;
  });

  const selectedFiles = new Map();
  const collectFolder = (folder) => {
    for (const child of folder.children ?? []) {
      if (isFolder(child)) collectFolder(child);
      else if (isFile(child) && child.extension?.toLowerCase() === "md") {
        selectedFiles.set(child.path, child);
      }
    }
  };

  for (const folder of selectedFolderObjects) collectFolder(folder);
  return [...selectedFiles.values()];
}

function uniqueMarkdownFiles(files, isFile) {
  const unique = new Map();
  for (const file of files ?? []) {
    if (isFile(file) && typeof file.path === "string" && file.extension?.toLowerCase() === "md") {
      unique.set(file.path, file);
    }
  }
  return [...unique.values()];
}

/**
 * Builds a rebuildable Vault projection using only Obsidian's metadata cache.
 * File bodies are never read and the source Vault is never modified.
 */
export async function scanVaultGraphIndex(options) {
  const {
    vault,
    metadataCache,
    scope,
    isFile,
    isFolder,
    signal,
    onProgress,
    yieldControl = yieldToHost
  } = options;

  if (signal?.aborted) {
    return { cancelled: true, scannedFiles: 0, totalFiles: 0, snapshot: null };
  }

  const requestedBatchSize = Number.isFinite(options.batchSize)
    ? Math.floor(options.batchSize)
    : DEFAULT_BATCH_SIZE;
  const batchSize = Math.max(8, Math.min(128, requestedBatchSize));

  const files = collectMarkdownFiles(vault, scope, isFile, isFolder);
  const allowedPaths = new Set(files.map((file) => file.path));
  const records = [];
  let scannedFiles = 0;

  onProgress?.({ scannedFiles, totalFiles: files.length, indexedNodes: 0 });

  for (let offset = 0; offset < files.length; offset += batchSize) {
    if (signal?.aborted) {
      return { cancelled: true, scannedFiles, totalFiles: files.length, snapshot: null };
    }

    const batch = files.slice(offset, offset + batchSize);
    for (const file of batch) {
      const cache = metadataCache.getFileCache(file);
      const frontmatter = cache?.frontmatter;
      const links = [];

      for (const linkCache of cache?.links ?? []) {
        const link = stringValue(linkCache.link);
        if (!link) continue;
        const destination = metadataCache.getFirstLinkpathDest(link, file.path);
        if (destination && allowedPaths.has(destination.path)) links.push(destination.path);
      }

      records.push({
        path: file.path,
        title: file.basename,
        folder: file.parent?.path ?? "",
        updatedAt: Number.isFinite(file.stat?.mtime) ? file.stat.mtime : 0,
        sizeBytes: Number.isFinite(file.stat?.size) ? file.stat.size : 0,
        links: [...new Set(links)],
        achernusNoteId: stringValue(frontmatter?.[NOTE_ID_KEY]),
        achernusProjectId: stringValue(frontmatter?.[PROJECT_ID_KEY]),
        achernusRelatedTaskIds: stringArray(frontmatter?.[RELATED_TASK_IDS_KEY])
      });
    }

    scannedFiles += batch.length;
    onProgress?.({ scannedFiles, totalFiles: files.length, indexedNodes: records.length });
    await yieldControl();
  }

  if (signal?.aborted) {
    return { cancelled: true, scannedFiles, totalFiles: files.length, snapshot: null };
  }

  return {
    cancelled: false,
    scannedFiles,
    totalFiles: files.length,
    snapshot: buildVaultObjectGraph(records)
  };
}
