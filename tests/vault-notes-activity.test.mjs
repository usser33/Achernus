import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const noteDocument = await import("../src/domain/notes/note-document.mjs");

class FakeTFolder {
  constructor(path) { this.path = path; }
}

class FakeTFile {
  constructor(path, content) {
    this.path = path;
    this.content = content;
    this.stat = { ctime: Date.now(), mtime: Date.now(), size: Buffer.byteLength(content) };
    this.refreshPathParts();
  }
  refreshPathParts() {
    const parts = this.path.split("/");
    const leaf = parts.pop() ?? "Untitled.md";
    this.basename = leaf.toLowerCase().endsWith(".md") ? leaf.slice(0, -3) : leaf;
    this.extension = leaf.includes(".") ? leaf.split(".").pop() : "";
    this.parent = new FakeTFolder(parts.join("/"));
  }
}

function createFakeApp() {
  const files = new Map();
  const folders = new Map();
  const vaultListeners = new Map();
  const metadataListeners = new Map();
  const emit = (listeners, event, ...args) => {
    for (const callback of listeners.get(event) ?? []) callback(...args);
  };
  const vault = {
    on(event, callback) {
      const list = vaultListeners.get(event) ?? [];
      list.push(callback);
      vaultListeners.set(event, list);
      return { event, callback };
    },
    offref(ref) {
      const list = vaultListeners.get(ref.event) ?? [];
      vaultListeners.set(ref.event, list.filter((callback) => callback !== ref.callback));
    },
    getMarkdownFiles() { return [...files.values()].filter((file) => file.extension.toLowerCase() === "md"); },
    getAbstractFileByPath(path) { return files.get(path) ?? folders.get(path) ?? null; },
    async createFolder(path) {
      const folder = new FakeTFolder(path);
      folders.set(path, folder);
      return folder;
    },
    async create(path, content) {
      const file = new FakeTFile(path, content);
      files.set(path, file);
      emit(vaultListeners, "create", file);
      return file;
    },
    async cachedRead(file) { return file.content; },
    async read(file) { return file.content; },
    async modify(file, content) {
      file.content = content;
      file.stat.mtime += 10;
      file.stat.size = Buffer.byteLength(content);
      emit(vaultListeners, "modify", file);
      return file;
    },
    async rename(file, nextPath) {
      const oldPath = file.path;
      files.delete(oldPath);
      file.path = nextPath;
      file.stat.mtime += 10;
      file.refreshPathParts();
      files.set(nextPath, file);
      emit(vaultListeners, "rename", file, oldPath);
      return file;
    },
    async trash(file) {
      files.delete(file.path);
      emit(vaultListeners, "delete", file);
    }
  };
  const metadataCache = {
    on(event, callback) {
      const list = metadataListeners.get(event) ?? [];
      list.push(callback);
      metadataListeners.set(event, list);
      return { event, callback };
    },
    offref(ref) {
      const list = metadataListeners.get(ref.event) ?? [];
      metadataListeners.set(ref.event, list.filter((callback) => callback !== ref.callback));
    },
    getFileCache(file) { return { frontmatter: noteDocument.parseNoteDocumentFrontmatter(file.content) ?? undefined }; }
  };
  const app = {
    vault,
    metadataCache,
    fileManager: {
      async processFrontMatter(file, callback) {
        const frontmatter = noteDocument.parseNoteDocumentFrontmatter(file.content) ?? {};
        callback(frontmatter);
        await vault.modify(file, serializeFrontmatterAndBody(frontmatter, noteDocument.extractNoteDocumentBody(file.content)));
      },
      async trashFile(file) {
        files.delete(file.path);
        emit(vaultListeners, "delete", file);
      }
    }
  };
  return { app, vault };
}

function serializeFrontmatterAndBody(frontmatter, body) {
  const note = {
    id: frontmatter.achernus_note_id,
    projectId: frontmatter.achernus_project_id,
    category: frontmatter.achernus_category,
    pinned: frontmatter.achernus_pinned,
    createdAt: frontmatter.achernus_created_at,
    tags: frontmatter.tags,
    relatedTaskIds: frontmatter.achernus_related_task_ids,
    content: body
  };
  return noteDocument.serializeNoteDocument(note);
}

async function loadVaultNotesService(obsidianStub) {
  const relativePath = "../src/domain/notes/VaultNotesService.ts";
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  const moduleRequire = createRequire(new URL(relativePath, import.meta.url));
  const customRequire = (id) => id === "obsidian" ? obsidianStub : moduleRequire(id);
  const module = { exports: {} };
  new Function("exports", "require", "module", compiled)(module.exports, customRequire, module);
  return module.exports.VaultNotesService;
}

const VaultNotesService = await loadVaultNotesService({ TFile: FakeTFile, TFolder: FakeTFolder });

test("Achernus note operations are recorded without double-logging their own vault events", async () => {
  const { app } = createFakeApp();
  const records = [];
  const activity = { record: async (...args) => records.push(args) };
  const service = new VaultNotesService(app, activity);
  await service.initialize();

  let note = await service.createNote({ projectId: "project-1", projectName: "Project", title: "Research", content: "Initial body" });
  assert.equal(records.filter((record) => record[2] === "note.created").length, 1);

  note = await service.updateNoteMetadata(note, { category: "Research", pinned: true });
  assert.equal(records.filter((record) => record[2] === "note.metadata-updated").length, 1);
  assert.equal(records.filter((record) => record[2] === "note.content-modified").length, 0);

  note = await service.renameNote(note, "Research Notes");
  assert.equal(records.filter((record) => record[2] === "note.renamed").length, 1);

  await service.deleteNote(note);
  assert.equal(records.filter((record) => record[2] === "note.deleted").length, 1);
  assert.equal(records.length, 4);
  service.dispose();
});

test("external Obsidian edits and renames are captured in Activity History", async () => {
  const { app, vault } = createFakeApp();
  const records = [];
  const service = new VaultNotesService(app, { record: async (...args) => records.push(args) });
  await service.initialize();
  const note = await service.createNote({ projectId: "project-1", projectName: "Project", title: "External edit", content: "Original" });
  const file = vault.getAbstractFileByPath(note.filePath);
  await vault.modify(file, noteDocument.serializeNoteDocument({
    id: note.id, projectId: note.projectId, category: note.category, pinned: note.pinned,
    createdAt: note.createdAt, tags: note.tags, relatedTaskIds: note.relatedTaskIds, content: "Edited in Obsidian"
  }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(records.filter((record) => record[2] === "note.content-modified").length, 1);

  await vault.rename(file, `${file.parent.path}/Renamed outside Achernus.md`);
  assert.equal(records.filter((record) => record[2] === "note.renamed").length, 1);
  service.dispose();
});

test("Data Health can surface managed Markdown files that lack the stable note ID", async () => {
  const { app, vault } = createFakeApp();
  const service = new VaultNotesService(app);
  await service.initialize();
  await vault.create("Achernus/Notes/Projects/Manual/Unindexed.md", "---\nachernus_project_id: project-1\n---\nBody");
  const report = await service.inspectForHealth();
  assert.equal(report.notes.length, 0);
  assert.equal(report.unindexedFiles.length, 1);
  assert.equal(report.unindexedFiles[0].reason, "missing-note-id");
  service.dispose();
});
