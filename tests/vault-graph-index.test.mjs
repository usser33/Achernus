import assert from "node:assert/strict";
import test from "node:test";
import { scanVaultGraphIndex } from "../src/domain/object-graph/vault-graph-index.mjs";

function makeFolder(path, children = []) {
  const folder = { kind: "folder", path, children };
  for (const child of children) child.parent = folder;
  return folder;
}

function makeFile(path, parent = null) {
  const name = path.split("/").pop();
  return {
    kind: "file",
    path,
    basename: name.replace(/\.md$/i, ""),
    extension: name.includes(".") ? name.split(".").pop() : "",
    parent,
    stat: { mtime: 123, size: 42 }
  };
}

const isFile = (value) => value?.kind === "file";
const isFolder = (value) => value?.kind === "folder";
const noYield = async () => {};

test("selected-folder scan traverses descendants and excludes out-of-scope links", async () => {
  const alpha = makeFolder("Projects/Alpha");
  const notes = makeFolder("Projects/Alpha/Notes");
  const beta = makeFolder("Projects/Beta");
  const index = makeFile("Projects/Alpha/index.md", alpha);
  const nested = makeFile("Projects/Alpha/Notes/Design.md", notes);
  const outside = makeFile("Projects/Beta/Outside.md", beta);
  alpha.children = [index, notes];
  notes.children = [nested];
  beta.children = [outside];

  const folderByPath = new Map([[alpha.path, alpha], [notes.path, notes], [beta.path, beta]]);
  let wholeVaultEnumerations = 0;
  const vault = {
    getMarkdownFiles() {
      wholeVaultEnumerations += 1;
      throw new Error("Selected-folder indexing must not enumerate the entire Vault.");
    },
    getAbstractFileByPath(path) {
      return folderByPath.get(path) ?? null;
    }
  };
  const cacheReads = [];
  const metadataCache = {
    getFileCache(file) {
      cacheReads.push(file.path);
      if (file.path === index.path) {
        return {
          frontmatter: {
            achernus_note_id: "alpha-index",
            achernus_project_id: "project-alpha",
            achernus_related_task_ids: ["task-a", "task-b", "task-a"]
          },
          links: [{ link: "design" }, { link: "outside" }]
        };
      }
      return { frontmatter: {}, links: [] };
    },
    getFirstLinkpathDest(link) {
      return link === "design" ? nested : link === "outside" ? outside : null;
    }
  };
  const progress = [];

  const result = await scanVaultGraphIndex({
    vault,
    metadataCache,
    scope: { mode: "folders", folders: ["Projects/Alpha"] },
    isFile,
    isFolder,
    onProgress: (value) => progress.push(value),
    yieldControl: noYield
  });

  assert.equal(wholeVaultEnumerations, 0);
  assert.deepEqual(cacheReads, [index.path, nested.path]);
  assert.equal(result.cancelled, false);
  assert.equal(result.totalFiles, 2);
  assert.equal(result.scannedFiles, 2);
  assert.equal(result.snapshot.nodes.length, 2);
  assert.equal(result.snapshot.edges.filter((edge) => edge.relation === "links-to").length, 1);
  assert.equal(result.snapshot.edges.some((edge) => edge.target.includes("Outside")), false);

  const indexNode = result.snapshot.nodes.find((node) => node.recordId === index.path);
  assert.equal(indexNode.id, "vault:note-id:alpha-index");
  assert.ok(result.snapshot.edges.some((edge) => edge.relation === "linked-project" && edge.target === "achernus:project:project-alpha"));
  assert.equal(result.snapshot.edges.filter((edge) => edge.relation === "related-task").length, 2);
  assert.deepEqual(progress.map((item) => [item.scannedFiles, item.totalFiles, item.indexedNodes]), [
    [0, 2, 0],
    [2, 2, 2]
  ]);
});

test("entire-Vault scan batches files and reports monotonic progress", async () => {
  const root = makeFolder("");
  const files = Array.from({ length: 10 }, (_, index) => makeFile(`Notes/Note-${index + 1}.md`, root));
  let enumerations = 0;
  const vault = {
    getMarkdownFiles() {
      enumerations += 1;
      return files;
    },
    getAbstractFileByPath() {
      throw new Error("Entire-Vault mode should not resolve selected folders.");
    }
  };
  const progress = [];

  const result = await scanVaultGraphIndex({
    vault,
    metadataCache: {
      getFileCache: () => null,
      getFirstLinkpathDest: () => null
    },
    scope: { mode: "vault" },
    isFile,
    isFolder,
    batchSize: 8,
    onProgress: (value) => progress.push(value),
    yieldControl: noYield
  });

  assert.equal(enumerations, 1);
  assert.equal(result.cancelled, false);
  assert.equal(result.totalFiles, 10);
  assert.equal(result.scannedFiles, 10);
  assert.equal(result.snapshot.nodes.length, 10);
  assert.deepEqual(progress.map((item) => item.scannedFiles), [0, 8, 10]);
  assert.deepEqual(progress.map((item) => item.indexedNodes), [0, 8, 10]);
});

test("cancellation discards the partial Vault projection after a batch", async () => {
  const root = makeFolder("");
  const files = Array.from({ length: 10 }, (_, index) => makeFile(`Notes/Note-${index + 1}.md`, root));
  const controller = new AbortController();
  const progress = [];

  const result = await scanVaultGraphIndex({
    vault: {
      getMarkdownFiles: () => files,
      getAbstractFileByPath: () => null
    },
    metadataCache: {
      getFileCache: () => null,
      getFirstLinkpathDest: () => null
    },
    scope: { mode: "vault" },
    isFile,
    isFolder,
    batchSize: 8,
    signal: controller.signal,
    onProgress: (value) => {
      progress.push(value);
      if (value.scannedFiles === 8) controller.abort();
    },
    yieldControl: noYield
  });

  assert.equal(result.cancelled, true);
  assert.equal(result.scannedFiles, 8);
  assert.equal(result.totalFiles, 10);
  assert.equal(result.snapshot, null);
  assert.deepEqual(progress.map((item) => item.scannedFiles), [0, 8]);
});

test("an already-aborted scan does not enumerate the Vault", async () => {
  const controller = new AbortController();
  controller.abort();
  let enumerations = 0;

  const result = await scanVaultGraphIndex({
    vault: {
      getMarkdownFiles() {
        enumerations += 1;
        return [];
      },
      getAbstractFileByPath: () => null
    },
    metadataCache: {
      getFileCache: () => null,
      getFirstLinkpathDest: () => null
    },
    scope: { mode: "vault" },
    isFile,
    isFolder,
    signal: controller.signal,
    yieldControl: noYield
  });

  assert.equal(enumerations, 0);
  assert.equal(result.cancelled, true);
  assert.equal(result.snapshot, null);
});

test("selected-folder mode rejects empty or stale folder scopes", async () => {
  const vault = {
    getMarkdownFiles: () => [],
    getAbstractFileByPath: () => null
  };
  const options = {
    vault,
    metadataCache: {
      getFileCache: () => null,
      getFirstLinkpathDest: () => null
    },
    isFile,
    isFolder,
    yieldControl: noYield
  };

  await assert.rejects(
    scanVaultGraphIndex({ ...options, scope: { mode: "folders", folders: [] } }),
    /Select at least one Vault folder/
  );
  await assert.rejects(
    scanVaultGraphIndex({ ...options, scope: { mode: "folders", folders: ["Missing"] } }),
    /no longer exists/
  );
});
