import { MarkdownView, TFile, type App, type Editor, type EventRef, type MarkdownFileInfo } from "obsidian";
import {
  buildWritingHeatmap,
  countMarkdownCharacters,
  countMarkdownWords,
  localDateKey,
  normalizeWritingRhythmData,
  recordWritingDelta,
  renameWritingFile,
  type WritingRhythmData
} from "./writing-rhythm.mjs";

type WritingRhythmListener = (data: WritingRhythmData) => void;

/**
 * Tracks net Markdown writing deltas from Obsidian editor changes.
 * Existing file content is used as a session baseline and is never counted as new writing.
 */
export class WritingRhythmService {
  private data: WritingRhythmData;
  private readonly snapshots = new Map<string, { content: string; words: number; characters: number }>();
  private readonly pendingContent = new Map<string, { name: string; content: string }>();
  private readonly editTimers = new Map<string, number>();
  private readonly listeners = new Set<WritingRhythmListener>();
  private readonly eventRefs: Array<{ offref: (ref: EventRef) => void; ref: EventRef }> = [];
  private persistTimer: number | null = null;
  private saveQueue: Promise<void> = Promise.resolve();
  private disposed = false;

  constructor(
    private readonly app: App,
    initialData: unknown,
    private readonly persist: (data: WritingRhythmData) => Promise<void>
  ) {
    this.data = normalizeWritingRhythmData(initialData);
    this.seedOpenMarkdownEditors();
    this.eventRefs.push({ offref: (ref) => this.app.workspace.offref(ref), ref: this.app.workspace.on("file-open", (file) => this.handleFileOpen(file)) });
    this.eventRefs.push({ offref: (ref) => this.app.workspace.offref(ref), ref: this.app.workspace.on("editor-change", (editor, view) => this.handleEditorChange(editor, view)) });
    this.eventRefs.push({ offref: (ref) => this.app.vault.offref(ref), ref: this.app.vault.on("modify", (file) => { if (file instanceof TFile) this.handleVaultModify(file); }) });
    this.eventRefs.push({ offref: (ref) => this.app.vault.offref(ref), ref: this.app.vault.on("rename", (file, oldPath) => { if (file instanceof TFile) this.handleRename(file, oldPath); }) });
  }

  getSnapshot(): WritingRhythmData {
    return this.data;
  }

  subscribe(listener: WritingRhythmListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setDailyGoal(value: number): void {
    if (!Number.isFinite(value)) return;
    this.data = normalizeWritingRhythmData({
      ...this.data,
      settings: { ...this.data.settings, dailyGoal: Math.max(1, Math.min(100000, Math.round(value))) }
    });
    this.emitAndPersist();
  }

  setUnit(unit: "words" | "characters"): void {
    if (unit !== "words" && unit !== "characters") return;
    if (this.data.settings.unit === unit) return;
    this.data = normalizeWritingRhythmData({ ...this.data, settings: { ...this.data.settings, unit } });
    this.emitAndPersist();
  }

  getHeatmap(now = new Date()) {
    return buildWritingHeatmap(this.data, now, 12);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const event of this.eventRefs) event.offref(event.ref);
    for (const [path, timer] of this.editTimers) {
      window.clearTimeout(timer);
      this.flushPendingPath(path);
    }
    this.editTimers.clear();
    if (this.persistTimer !== null) window.clearTimeout(this.persistTimer);
    this.persistTimer = null;
    const snapshot = this.data;
    await this.enqueuePersist(snapshot);
    this.listeners.clear();
  }

  private seedOpenMarkdownEditors(): void {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view instanceof MarkdownView && view.file && view.file.extension.toLowerCase() === "md") {
        this.seedSnapshot(view.file.path, view.editor.getValue());
      }
    }
  }

  private handleFileOpen(file: TFile | null): void {
    if (!file || file.extension.toLowerCase() !== "md") return;
    const timer = window.setTimeout(() => {
      this.editTimers.delete(`__open__:${file.path}`);
      const view = this.app.workspace.getLeavesOfType("markdown")
        .map((leaf) => leaf.view)
        .find((candidate): candidate is MarkdownView => candidate instanceof MarkdownView && candidate.file?.path === file.path);
      if (view) this.seedSnapshot(file.path, view.editor.getValue());
    }, 0);
    this.editTimers.set(`__open__:${file.path}`, timer);
  }

  private handleEditorChange(editor: Editor, info: MarkdownView | MarkdownFileInfo): void {
    const file = info?.file;
    if (!file || file.extension.toLowerCase() !== "md") return;
    this.scheduleTrack(file.path, file.basename, editor.getValue());
  }

  private handleVaultModify(file: TFile): void {
    if (!(file instanceof TFile) || file.extension.toLowerCase() !== "md" || !this.snapshots.has(file.path)) return;
    void this.app.vault.cachedRead(file).then((content) => {
      this.scheduleTrack(file.path, file.basename, content);
    }).catch(() => undefined);
  }

  private handleRename(file: TFile, oldPath: string): void {
    if (!(file instanceof TFile) || !oldPath) return;
    const snapshot = this.snapshots.get(oldPath);
    if (snapshot) {
      this.snapshots.delete(oldPath);
      this.snapshots.set(file.path, snapshot);
    }
    this.data = renameWritingFile(this.data, oldPath, file.path, file.basename);
    this.emitAndPersist();
  }

  private seedSnapshot(path: string, content: string): void {
    this.snapshots.set(path, this.createSnapshot(content));
  }

  private scheduleTrack(path: string, name: string, content: string): void {
    if (this.disposed) return;
    this.pendingContent.set(path, { name, content });
    const previousTimer = this.editTimers.get(path);
    if (previousTimer !== undefined) window.clearTimeout(previousTimer);
    const timer = window.setTimeout(() => {
      this.editTimers.delete(path);
      this.flushPendingPath(path);
    }, 220);
    this.editTimers.set(path, timer);
  }

  private flushPendingPath(path: string): void {
    const pending = this.pendingContent.get(path);
    if (!pending) return;
    this.pendingContent.delete(path);
    const next = this.createSnapshot(pending.content);
    const previous = this.snapshots.get(path);
    this.snapshots.set(path, next);
    // First observation is the baseline: never count the existing content of a note as today's writing.
    if (!previous) return;
    if (previous.content === pending.content) return;
    this.data = recordWritingDelta(this.data, {
      path,
      name: pending.name,
      date: localDateKey(new Date()),
      timestamp: Date.now(),
      deltaWords: next.words - previous.words,
      deltaCharacters: next.characters - previous.characters
    });
    this.emitAndPersist();
  }

  private createSnapshot(content: string) {
    return {
      content,
      words: countMarkdownWords(content),
      characters: countMarkdownCharacters(content)
    };
  }

  private emitAndPersist(): void {
    for (const listener of this.listeners) listener(this.data);
    if (this.persistTimer !== null) window.clearTimeout(this.persistTimer);
    this.persistTimer = window.setTimeout(() => {
      this.persistTimer = null;
      void this.enqueuePersist(this.data);
    }, 850);
  }

  private enqueuePersist(snapshot: WritingRhythmData): Promise<void> {
    this.saveQueue = this.saveQueue.then(() => this.persist(snapshot)).catch((error) => {
      console.error("Achernus: could not save Writing Rhythm data", error);
    });
    return this.saveQueue;
  }
}
