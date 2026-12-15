import { App, TFile, TFolder, type EventRef } from "obsidian";
import type { ProjectService } from "../projects/ProjectService";
import type { ProjectWorkspaceService } from "../projects/ProjectWorkspaceService";
import type { ActivityHistoryService } from "../activity/ActivityHistoryService";
import {
  ACHERNUS_NOTES_ROOT,
  createNoteFileName,
  createProjectNotesFolder,
  extractNoteDocumentBody,
  parseNoteDocumentFrontmatter,
  serializeNoteDocument
} from "./note-document.mjs";

const NOTE_ID_KEY = "achernus_note_id";
const PROJECT_ID_KEY = "achernus_project_id";
const CATEGORY_KEY = "achernus_category";
const PINNED_KEY = "achernus_pinned";
const CREATED_AT_KEY = "achernus_created_at";
const RELATED_TASK_IDS_KEY = "achernus_related_task_ids";

export interface VaultNote {
  id: string;
  projectId: string | null;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  tags: string[];
  relatedTaskIds: string[];
  createdAt: number;
  updatedAt: number;
  filePath: string;
  sizeBytes: number;
}

export interface CreateVaultNoteInput {
  id?: string;
  projectId: string | null;
  projectName?: string;
  title: string;
  content?: string;
  category?: string;
  pinned?: boolean;
  tags?: string[];
  relatedTaskIds?: string[];
  createdAt?: number;
  activitySource?: string;
}

export interface UpdateVaultNoteMetadataInput {
  category?: string;
  pinned?: boolean;
  tags?: string[];
  relatedTaskIds?: string[];
}

export interface VaultNoteBackupDocument {
  id: string;
  path: string;
  content: string;
}

export interface VaultNoteHealthIssue {
  filePath: string;
  reason: "missing-note-id" | "unreadable-frontmatter";
}

export interface VaultNotesHealthSnapshot {
  notes: VaultNote[];
  unindexedFiles: VaultNoteHealthIssue[];
}

/**
 * Markdown files are the source of truth for notes. Dexie is used only as a
 * one-time migration source for legacy ProjectNote records.
 */
export class VaultNotesService {
  private readonly vaultEventRefs: EventRef[] = [];
  private readonly metadataEventRefs: EventRef[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly suppressedFileEvents = new Set<string>();
  private readonly lastLoggedModification = new Map<string, number>();
  private notes: VaultNote[] = [];
  private hasInitializedIndex = false;
  private refreshQueued = false;
  private disposed = false;

  constructor(private readonly app: App, private readonly activity?: ActivityHistoryService) {
    this.vaultEventRefs.push(this.app.vault.on("create", (file) => this.onVaultFileChanged(file, "created")));
    this.vaultEventRefs.push(this.app.vault.on("modify", (file) => this.onVaultFileChanged(file, "modified")));
    this.vaultEventRefs.push(this.app.vault.on("delete", (file) => this.onVaultFileChanged(file, "deleted")));
    this.vaultEventRefs.push(this.app.vault.on("rename", (file, oldPath) => this.onVaultFileRenamed(file, oldPath)));
    this.metadataEventRefs.push(this.app.metadataCache.on("changed", () => this.scheduleRefresh()));
    this.metadataEventRefs.push(this.app.metadataCache.on("resolved", () => this.scheduleRefresh()));
  }

  async initialize(): Promise<void> {
    await this.refreshIndex();
  }

  dispose(): void {
    this.disposed = true;
    for (const eventRef of this.vaultEventRefs) this.app.vault.offref(eventRef);
    for (const eventRef of this.metadataEventRefs) this.app.metadataCache.offref(eventRef);
    this.listeners.clear();
    this.suppressedFileEvents.clear();
    this.lastLoggedModification.clear();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async listAllNotes(): Promise<VaultNote[]> {
    return [...this.notes];
  }

  /** Refreshes the vault-backed note index and returns the latest snapshot. */
  async refresh(): Promise<VaultNote[]> {
    await this.refreshIndex();
    return this.listAllNotes();
  }

  async listProjectNotes(projectId: string): Promise<VaultNote[]> {
    return this.notes.filter((note) => note.projectId === projectId);
  }

  /** Returns the current Markdown index plus files inside Achernus/Notes that could not be indexed. */
  async inspectForHealth(): Promise<VaultNotesHealthSnapshot> {
    await this.refreshIndex();
    const indexedPaths = new Set(this.notes.map((note) => note.filePath));
    const unindexedFiles: VaultNoteHealthIssue[] = [];
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!file.path.startsWith(`${ACHERNUS_NOTES_ROOT}/`) || indexedPaths.has(file.path)) continue;
      let raw = "";
      try {
        raw = await this.app.vault.cachedRead(file);
      } catch {
        unindexedFiles.push({ filePath: file.path, reason: "unreadable-frontmatter" });
        continue;
      }
      const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter as Record<string, unknown> | undefined
        ?? parseNoteDocumentFrontmatter(raw) ?? undefined;
      if (typeof frontmatter?.[NOTE_ID_KEY] !== "string" || !String(frontmatter[NOTE_ID_KEY]).trim()) {
        unindexedFiles.push({ filePath: file.path, reason: "missing-note-id" });
      } else {
        unindexedFiles.push({ filePath: file.path, reason: "unreadable-frontmatter" });
      }
    }
    return { notes: [...this.notes], unindexedFiles };
  }

  async createNote(input: CreateVaultNoteInput): Promise<VaultNote> {
    const title = createNoteFileName(input.title, "Untitled note");
    const id = input.id?.trim() || createId();
    const now = Date.now();
    const createdAt = Number.isFinite(input.createdAt) ? Number(input.createdAt) : now;
    const folder = input.projectId
      ? createProjectNotesFolder(input.projectName ?? "Project", input.projectId)
      : `${ACHERNUS_NOTES_ROOT}/General`;

    await this.ensureFolder(folder);
    const filePath = await this.getAvailablePath(folder, title, id);
    const noteData = {
      id,
      projectId: input.projectId,
      category: normalizeText(input.category, "General"),
      pinned: input.pinned === true,
      tags: normalizeStringArray(input.tags),
      relatedTaskIds: normalizeStringArray(input.relatedTaskIds),
      createdAt,
      content: String(input.content ?? "")
    };
    const file = await this.withSuppressedFileEvents([filePath], () => this.app.vault.create(filePath, serializeNoteDocument(noteData)));
    const note: VaultNote = {
      ...noteData,
      title,
      updatedAt: file.stat.mtime || now,
      filePath: file.path,
      sizeBytes: file.stat.size
    };
    this.upsertCachedNote(note);
    this.lastLoggedModification.set(note.id, note.updatedAt);
    await this.activity?.record("note", note.id, input.activitySource === "legacy-migration" ? "note.migrated" : "note.created", {
      title: note.title, projectId: note.projectId, filePath: note.filePath, sizeBytes: note.sizeBytes,
      ...(input.activitySource ? { source: input.activitySource } : {})
    });
    this.notifyListeners();
    return note;
  }

  async updateNoteMetadata(note: VaultNote, input: UpdateVaultNoteMetadataInput): Promise<VaultNote> {
    const file = await this.resolveFile(note);
    await this.withSuppressedFileEvents([file.path], () => this.app.fileManager.processFrontMatter(file, (frontmatter) => {
      if (!isRecord(frontmatter)) return;
      frontmatter[NOTE_ID_KEY] = note.id;
      frontmatter[PROJECT_ID_KEY] = note.projectId;
      frontmatter[CATEGORY_KEY] = normalizeText(input.category ?? note.category, "General");
      frontmatter[PINNED_KEY] = input.pinned ?? note.pinned;
      frontmatter[CREATED_AT_KEY] = note.createdAt;
      frontmatter.tags = normalizeStringArray(input.tags ?? note.tags);
      frontmatter[RELATED_TASK_IDS_KEY] = normalizeStringArray(input.relatedTaskIds ?? note.relatedTaskIds);
    }));
    await this.refreshIndex();
    const updated = this.notes.find((item) => item.id === note.id) ?? { ...note, ...input, updatedAt: Date.now() };
    this.lastLoggedModification.set(note.id, updated.updatedAt);
    const changedFields = Object.keys(input).filter((key) => (note as unknown as Record<string, unknown>)[key] !== (updated as unknown as Record<string, unknown>)[key]);
    await this.activity?.record("note", note.id, "note.metadata-updated", { title: updated.title, projectId: updated.projectId, changedFields });
    return updated;
  }

  async renameNote(note: VaultNote, nextTitle: string): Promise<VaultNote> {
    const title = createNoteFileName(nextTitle, "Untitled note");
    const file = await this.resolveFile(note);
    if (file.basename === title) return note;
    const folder = file.parent?.path ?? ACHERNUS_NOTES_ROOT;
    const nextPath = await this.getAvailablePath(folder, title, note.id, file.path);
    await this.withSuppressedFileEvents([file.path, nextPath], () => this.app.vault.rename(file, nextPath));
    await this.refreshIndex();
    const updated = this.notes.find((item) => item.id === note.id);
    if (!updated) throw new Error("The note was renamed but could not be re-indexed.");
    await this.activity?.record("note", note.id, "note.renamed", { previousTitle: note.title, title: updated.title, projectId: updated.projectId, previousPath: note.filePath, filePath: updated.filePath });
    this.lastLoggedModification.set(note.id, updated.updatedAt);
    return updated;
  }

  async openNote(note: VaultNote): Promise<void> {
    const file = await this.resolveFile(note);
    await this.app.workspace.openLinkText(file.path, "", true);
  }

  async deleteNote(note: VaultNote): Promise<void> {
    const file = await this.resolveFile(note);
    await this.withSuppressedFileEvents([file.path], () => this.app.fileManager.trashFile(file));
    this.notes = this.notes.filter((item) => item.id !== note.id);
    this.lastLoggedModification.delete(note.id);
    await this.activity?.record("note", note.id, "note.deleted", { title: note.title, projectId: note.projectId, filePath: file.path });
    this.notifyListeners();
  }

  /**
   * Idempotently converts legacy Dexie notes into Markdown files. Legacy rows
   * are cleared only after every note for a project is safely present in the vault.
   */
  async migrateLegacyNotes(
    projectService: ProjectService,
    workspaceService: ProjectWorkspaceService,
    options: { overwriteExisting?: boolean } = {}
  ): Promise<{ migrated: number; projects: number }> {
    const projects = await projectService.listProjects();
    let migrated = 0;
    let projectsChanged = 0;

    for (const project of projects) {
      const workspace = await workspaceService.load(project.id);
      if (!workspace.notes.length) continue;

      for (const legacyNote of workspace.notes) {
        const existing = await this.findFileByNoteId(legacyNote.id);
        if (existing) {
          const currentProjectId = await this.readProjectIdFromFile(existing);
          if (currentProjectId !== project.id) {
            throw new Error(`Legacy note "${legacyNote.title}" already exists with a different project link. Its database record was preserved.`);
          }
          if (options.overwriteExisting) {
            const folder = existing.parent?.path ?? createProjectNotesFolder(project.name, project.id);
            const nextTitle = createNoteFileName(legacyNote.title, "Untitled note");
            const nextPath = await this.getAvailablePath(folder, nextTitle, legacyNote.id, existing.path);
            if (nextPath !== existing.path) await this.withSuppressedFileEvents([existing.path, nextPath], () => this.app.vault.rename(existing, nextPath));
            const target = this.app.vault.getAbstractFileByPath(nextPath);
            if (!(target instanceof TFile)) throw new Error(`Could not locate restored note file "${nextPath}".`);
            await this.withSuppressedFileEvents([target.path], () => this.app.vault.modify(target, serializeNoteDocument({
              id: legacyNote.id,
              projectId: project.id,
              category: legacyNote.category,
              pinned: legacyNote.pinned,
              tags: legacyNote.tags,
              relatedTaskIds: legacyNote.relatedTaskIds,
              createdAt: legacyNote.createdAt,
              content: legacyNote.content
            })));
            this.lastLoggedModification.set(legacyNote.id, target.stat.mtime || Date.now());
            await this.activity?.record("note", legacyNote.id, "note.migrated", { title: legacyNote.title, projectId: project.id, filePath: target.path, source: "legacy-migration" });
            migrated += 1;
          }
          continue;
        }

        await this.createNote({
          id: legacyNote.id,
          projectId: project.id,
          projectName: project.name,
          title: legacyNote.title,
          content: legacyNote.content,
          category: legacyNote.category,
          pinned: legacyNote.pinned,
          tags: legacyNote.tags,
          relatedTaskIds: legacyNote.relatedTaskIds,
          createdAt: legacyNote.createdAt,
          activitySource: "legacy-migration"
        });
        migrated += 1;
      }

      await workspaceService.clearLegacyNotes(project.id);
      projectsChanged += 1;
    }

    await this.refreshIndex();
    return { migrated, projects: projectsChanged };
  }

  async exportDocuments(): Promise<VaultNoteBackupDocument[]> {
    await this.refreshIndex();
    const notes = await this.listAllNotes();
    const documents: VaultNoteBackupDocument[] = [];
    for (const note of notes) {
      const file = await this.resolveFile(note);
      documents.push({ id: note.id, path: file.path, content: await this.app.vault.read(file) });
    }
    return documents;
  }

  /** Restores notes by stable ID. Files absent from the backup are never deleted. */
  async restoreDocuments(documents: VaultNoteBackupDocument[]): Promise<{ restored: number; skipped: number }> {
    let restored = 0;
    let skipped = 0;
    for (const document of documents) {
      if (!isValidBackupDocument(document)) { skipped += 1; continue; }
      const existing = await this.findFileByNoteId(document.id);
      if (existing) {
        await this.withSuppressedFileEvents([existing.path], () => this.app.vault.modify(existing, document.content));
        await this.refreshIndex();
        const restoredNote = this.notes.find((note) => note.id === document.id);
        if (restoredNote) this.lastLoggedModification.set(restoredNote.id, restoredNote.updatedAt);
        await this.activity?.record("note", document.id, "note.restored", { title: restoredNote?.title ?? existing.basename, filePath: existing.path, source: "backup" });
        restored += 1;
        continue;
      }
      const desiredPath = sanitizeVaultPath(document.path);
      const safePath = desiredPath.includes("/") ? desiredPath : `${ACHERNUS_NOTES_ROOT}/Recovered/${desiredPath}`;
      const parent = safePath.split("/").slice(0, -1).join("/");
      await this.ensureFolder(parent);
      const path = await this.getAvailableRestorePath(safePath, document.id);
      const created = await this.withSuppressedFileEvents([path], () => this.app.vault.create(path, document.content));
      const metadata = parseNoteDocumentFrontmatter(document.content);
      await this.activity?.record("note", document.id, "note.restored", { title: created.basename, projectId: typeof metadata?.[PROJECT_ID_KEY] === "string" ? metadata[PROJECT_ID_KEY] : null, filePath: path, source: "backup" });
      restored += 1;
    }
    await this.refreshIndex();
    return { restored, skipped };
  }

  private async refreshIndex(): Promise<void> {
    if (this.disposed) return;
    const markdownFiles = this.app.vault.getMarkdownFiles();
    const notes = await Promise.all(markdownFiles.map(async (file) => {
      const cached = this.app.metadataCache.getFileCache(file)?.frontmatter as Record<string, unknown> | undefined;
      let frontmatter = cached;
      let raw: string | null = null;
      if (typeof frontmatter?.[NOTE_ID_KEY] !== "string" && file.path.startsWith(`${ACHERNUS_NOTES_ROOT}/`)) {
        raw = await this.app.vault.cachedRead(file);
        frontmatter = parseNoteDocumentFrontmatter(raw) ?? undefined;
      }
      if (typeof frontmatter?.[NOTE_ID_KEY] !== "string") return null;
      raw ??= await this.app.vault.cachedRead(file);
      return toVaultNote(file, frontmatter, raw);
    }));
    this.notes = notes.filter((note): note is VaultNote => note !== null).sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
    if (!this.hasInitializedIndex) {
      for (const note of this.notes) this.lastLoggedModification.set(note.id, note.updatedAt);
      this.hasInitializedIndex = true;
    }
    this.notifyListeners();
  }

  private scheduleRefresh(): void {
    if (this.refreshQueued || this.disposed) return;
    this.refreshQueued = true;
    void Promise.resolve().then(async () => {
      this.refreshQueued = false;
      await this.refreshIndex();
    }).catch((error: unknown) => console.error("Achernus: note index refresh failed", error));
  }

  private onVaultFileChanged(file: unknown, change: "created" | "modified" | "deleted"): void {
    if (!(file instanceof TFile)) { this.scheduleRefresh(); return; }
    const indexed = this.notes.find((note) => note.filePath === file.path);
    const isInNotesFolder = file.path.startsWith(`${ACHERNUS_NOTES_ROOT}/`);
    const hasNoteId = (this.app.metadataCache.getFileCache(file)?.frontmatter as Record<string, unknown> | undefined)?.[NOTE_ID_KEY] !== undefined;
    if (!isInNotesFolder && !hasNoteId && !indexed) return;
    if (file.extension.toLowerCase() !== "md") return;
    if (this.suppressedFileEvents.has(file.path)) { this.scheduleRefresh(); return; }

    if (change === "deleted") {
      if (indexed) {
        this.notes = this.notes.filter((note) => note.id !== indexed.id || note.filePath !== indexed.filePath);
        this.lastLoggedModification.delete(indexed.id);
        void this.activity?.record("note", indexed.id, "note.deleted", { title: indexed.title, projectId: indexed.projectId, filePath: indexed.filePath, source: "vault" });
        this.notifyListeners();
      }
    } else {
      void this.recordExternalNoteChange(file, change === "created" ? "note.created" : "note.content-modified");
    }
    this.scheduleRefresh();
  }

  private onVaultFileRenamed(file: unknown, oldPath: string): void {
    const indexed = this.notes.find((note) => note.filePath === oldPath);
    const newPath = file instanceof TFile ? file.path : "";
    if (!indexed && !oldPath.startsWith(`${ACHERNUS_NOTES_ROOT}/`) && !newPath.startsWith(`${ACHERNUS_NOTES_ROOT}/`)) {
      this.scheduleRefresh();
      return;
    }
    if (this.suppressedFileEvents.has(oldPath) || (newPath && this.suppressedFileEvents.has(newPath))) {
      this.scheduleRefresh();
      return;
    }
    if (indexed) {
      const nextTitle = file instanceof TFile ? file.basename : indexed.title;
      void this.activity?.record("note", indexed.id, "note.renamed", {
        previousTitle: indexed.title, title: nextTitle, projectId: indexed.projectId,
        previousPath: oldPath, filePath: newPath || oldPath, source: "vault"
      });
    }
    this.scheduleRefresh();
  }

  private async recordExternalNoteChange(file: TFile, action: "note.created" | "note.content-modified"): Promise<void> {
    try {
      const raw = await this.app.vault.cachedRead(file);
      const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter as Record<string, unknown> | undefined
        ?? parseNoteDocumentFrontmatter(raw) ?? undefined;
      const id = frontmatter?.[NOTE_ID_KEY];
      if (typeof id !== "string" || !id.trim()) return;
      const projectId = frontmatter?.[PROJECT_ID_KEY];
      const mtime = Number(file.stat.mtime) || Date.now();
      if (action === "note.content-modified") {
        const lastLogged = this.lastLoggedModification.get(id);
        if (lastLogged !== undefined && mtime <= lastLogged) return;
      }
      this.lastLoggedModification.set(id, mtime);
      await this.activity?.record("note", id, action, {
        title: file.basename,
        projectId: typeof projectId === "string" ? projectId : null,
        filePath: file.path,
        sizeBytes: file.stat.size,
        source: "vault"
      });
    } catch (error) {
      console.warn("Achernus: note activity could not be recorded", error);
    }
  }

  private async withSuppressedFileEvents<T>(paths: string[], operation: () => Promise<T>): Promise<T> {
    for (const path of paths) this.suppressedFileEvents.add(path);
    try {
      return await operation();
    } finally {
      for (const path of paths) this.suppressedFileEvents.delete(path);
    }
  }

  private async findFileByNoteId(id: string): Promise<TFile | null> {
    for (const file of this.app.vault.getMarkdownFiles()) {
      const cache = this.app.metadataCache.getFileCache(file)?.frontmatter as Record<string, unknown> | undefined;
      if (cache?.[NOTE_ID_KEY] === id) return file;
      if (file.path.startsWith(`${ACHERNUS_NOTES_ROOT}/`)) {
        const raw = await this.app.vault.cachedRead(file);
        if (parseNoteDocumentFrontmatter(raw)?.[NOTE_ID_KEY] === id) return file;
      }
    }
    return null;
  }

  private async readProjectIdFromFile(file: TFile): Promise<string | null> {
    let frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter as Record<string, unknown> | undefined;
    if (typeof frontmatter?.[PROJECT_ID_KEY] !== "string") {
      frontmatter = parseNoteDocumentFrontmatter(await this.app.vault.cachedRead(file)) ?? frontmatter;
    }
    const value = frontmatter?.[PROJECT_ID_KEY];
    return typeof value === "string" ? value : null;
  }

  private async resolveFile(note: VaultNote): Promise<TFile> {
    const byPath = this.app.vault.getAbstractFileByPath(note.filePath);
    if (byPath instanceof TFile) return byPath;
    const byId = await this.findFileByNoteId(note.id);
    if (byId) return byId;
    throw new Error(`The note file "${note.title}" could not be found in this vault.`);
  }

  private async ensureFolder(path: string): Promise<void> {
    if (!path) return;
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFolder) return;
    if (existing) throw new Error(`Cannot create notes folder because "${path}" is already a file.`);
    const parent = path.split("/").slice(0, -1).join("/");
    if (parent) await this.ensureFolder(parent);
    await this.app.vault.createFolder(path);
  }

  private async getAvailablePath(folder: string, title: string, id: string, currentPath?: string): Promise<string> {
    const base = `${folder}/${title}.md`;
    const exact = this.app.vault.getAbstractFileByPath(base);
    if (!exact || base === currentPath) return base;
    const suffix = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 8) || "note";
    let candidate = `${folder}/${title}--${suffix}.md`;
    let index = 2;
    while (this.app.vault.getAbstractFileByPath(candidate) && candidate !== currentPath) {
      candidate = `${folder}/${title}--${suffix}-${index}.md`;
      index += 1;
    }
    return candidate;
  }

  private async getAvailableRestorePath(desiredPath: string, id: string): Promise<string> {
    if (!this.app.vault.getAbstractFileByPath(desiredPath)) return desiredPath;
    const parts = desiredPath.split("/");
    const leaf = parts.pop() ?? "Restored note.md";
    const dot = leaf.toLowerCase().endsWith(".md") ? leaf.slice(0, -3) : leaf;
    const suffix = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 8) || "note";
    let candidate = [...parts, `${dot}--${suffix}.md`].join("/");
    let index = 2;
    while (this.app.vault.getAbstractFileByPath(candidate)) {
      candidate = [...parts, `${dot}--${suffix}-${index}.md`].join("/");
      index += 1;
    }
    return candidate;
  }

  private upsertCachedNote(note: VaultNote): void {
    this.notes = [note, ...this.notes.filter((item) => item.id !== note.id)].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) listener();
  }
}

function toVaultNote(file: TFile, frontmatter: Record<string, unknown>, raw: string): VaultNote {
  const createdAt = toFiniteNumber(frontmatter[CREATED_AT_KEY], file.stat.ctime);
  const projectId = frontmatter[PROJECT_ID_KEY];
  return {
    id: String(frontmatter[NOTE_ID_KEY]),
    projectId: typeof projectId === "string" && projectId.trim() ? projectId : null,
    title: file.basename,
    content: extractNoteDocumentBody(raw),
    category: normalizeText(frontmatter[CATEGORY_KEY], "General"),
    pinned: frontmatter[PINNED_KEY] === true || frontmatter[PINNED_KEY] === "true",
    tags: normalizeStringArray(frontmatter.tags),
    relatedTaskIds: normalizeStringArray(frontmatter[RELATED_TASK_IDS_KEY]),
    createdAt,
    updatedAt: file.stat.mtime || createdAt,
    filePath: file.path,
    sizeBytes: file.stat.size
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function normalizeStringArray(value: unknown): string[] {
  if (typeof value === "string") return value.split(",").map((item) => item.trim()).filter(Boolean);
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim())));
}

function toFiniteNumber(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function sanitizeVaultPath(value: string): string {
  const parts = String(value).replace(/\\/g, "/").split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .map((part) => createNoteFileName(part, "Recovered note"));
  if (!parts.length) return `${ACHERNUS_NOTES_ROOT}/Recovered note.md`;
  const last = parts[parts.length - 1];
  parts[parts.length - 1] = last.toLowerCase().endsWith(".md") ? last : `${last}.md`;
  return parts.join("/");
}

function isValidBackupDocument(value: unknown): value is VaultNoteBackupDocument {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<VaultNoteBackupDocument>;
  if (typeof item.id !== "string" || typeof item.path !== "string" || typeof item.content !== "string") return false;
  const metadata = parseNoteDocumentFrontmatter(item.content);
  return metadata?.[NOTE_ID_KEY] === item.id;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
