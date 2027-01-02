import { Notice, Plugin } from "obsidian";
import { EventBus } from "./core/events/EventBus";
import { DexiePersistenceAdapter } from "./core/storage/DexiePersistenceAdapter";
import { BackupManager } from "./core/storage/BackupManager";
import { TaskService } from "./domain/tasks/TaskService";
import { ProjectService } from "./domain/projects/ProjectService";
import { ProjectWorkspaceService } from "./domain/projects/ProjectWorkspaceService";
import { BoardService } from "./domain/boards/BoardService";
import { TimeTrackingService } from "./domain/tasks/TimeTrackingService.mjs";
import { DashboardService } from "./domain/dashboards/DashboardService";
import { TaskWorkspaceView, VIEW_TYPE_TASK_WORKSPACE } from "./platform/obsidian/TaskWorkspaceView";
import { createVaultDatabaseName } from "./platform/obsidian/vaultNamespace";
import { ActivityHistoryService } from "./domain/activity/ActivityHistoryService";
import { DataHealthService } from "./domain/health/DataHealthService";
import { normalizeAppearanceSettings, type AppearanceSettings } from "./domain/appearance/appearance-settings.mjs";
import { getInitialWorkspaceSkin, normalizeWorkspaceSkin, type WorkspaceSkinId } from "./domain/skins/skin-registry.mjs";
import { VaultNotesService } from "./domain/notes/VaultNotesService";
import { CrmService } from "./domain/crm/CrmService";
import { GlobalGoalsService } from "./domain/goals/GlobalGoalsService";
import { HabitService } from "./domain/habits/HabitService";
import { ReviewService } from "./domain/review/ReviewService";
import { AnkiImportService } from "./domain/review/AnkiImportService";
import { WritingRhythmService } from "./domain/writing-rhythm/WritingRhythmService";
import { normalizeWorkspaceTelemetrySettings } from "./domain/overview/workspace-telemetry-settings.mjs";
import type { WorkspaceTelemetrySettings } from "./domain/overview/workspace-telemetry.mjs";
import { normalizeWorkspaceLockSettings, WorkspaceLockService } from "./domain/security/workspace-lock.mjs";
import { parsePomodoroEntryNote } from "./domain/time-tracking/pomodoro.mjs";
import { normalizeAstronomyLocation, type AstronomyLocation } from "./domain/overview/astronomy-clock.mjs";
import { ObjectGraphService } from "./domain/object-graph/ObjectGraphService";
import { normalizeObjectGraphSettings, type ObjectGraphSettings } from "./domain/object-graph/object-graph-settings.mjs";
import { normalizeObjectGraphAnalyticsHistory, type ObjectGraphAnalyticsHistory } from "./domain/object-graph/object-graph-history.mjs";
import { VaultGraphService } from "./domain/object-graph/VaultGraphService";
import brandLogoUrl from "../assets/black-flash-logo.png";
import sanctuaryBackgroundUrl from "../assets/sanctuary-background.webp";
import emeraldCitadelPanoramaUrl from "../assets/skins/emerald-citadel/fortress-panorama.webp";
import emeraldCitadelFrameUrl from "../assets/skins/emerald-citadel/bronze-frame-9slice.svg";
import emeraldCitadelPillarUrl from "../assets/skins/emerald-citadel/sidebar-pilaster.svg";
import emeraldCitadelLanternUrl from "../assets/skins/emerald-citadel/emerald-lantern.svg";

export default class TaskWorkspacePlugin extends Plugin {
  private persistence: DexiePersistenceAdapter | null = null;
  private taskService: TaskService | null = null;
  private projectService: ProjectService | null = null;
  private boardService: BoardService | null = null;
  private notesService: VaultNotesService | null = null;
  private writingRhythmService: WritingRhythmService | null = null;
  private workspaceLockService: WorkspaceLockService | null = null;
  private pomodoroCompletionMonitor: number | null = null;

  async onload(): Promise<void> {
    const adapterWithBasePath = this.app.vault.adapter as unknown as { getBasePath?: () => string };
    const desktopVaultPath = adapterWithBasePath.getBasePath?.();
    const savedPluginData = (await this.loadData()) as Record<string, unknown> | null;
    const isFirstInstall = !savedPluginData || Object.keys(savedPluginData).length === 0;
    let mobileNamespace = savedPluginData?.databaseNamespaceId;
    if (typeof mobileNamespace !== "string" || mobileNamespace.length === 0) {
      mobileNamespace = createId();
      await this.saveData({ ...(savedPluginData ?? {}), databaseNamespaceId: mobileNamespace });
    }
    const vaultIdentity = desktopVaultPath ?? `${this.app.vault.getName()}-${mobileNamespace}`;
    const databaseName = createVaultDatabaseName(vaultIdentity);
    const pluginDirectory = (this.manifest.dir ?? `.obsidian/plugins/${this.manifest.id}`).replace(/^\/+/, "");
    const pluginAssetsDirectory = `${pluginDirectory}/assets`;
    let appearanceSettings = normalizeAppearanceSettings(savedPluginData?.appearanceSettings);
    let workspaceSkin = getInitialWorkspaceSkin(savedPluginData?.workspaceSkin, isFirstInstall);
    let workspaceTelemetrySettings = normalizeWorkspaceTelemetrySettings(savedPluginData?.workspaceTelemetrySettings);
    let astronomyLocation = normalizeAstronomyLocation(savedPluginData?.astronomyLocation);
    let objectGraphSettings = normalizeObjectGraphSettings(savedPluginData?.objectGraphSettings);
    let graphAnalyticsHistory = normalizeObjectGraphAnalyticsHistory(savedPluginData?.graphAnalyticsHistory);
    const workspaceLockSettings = normalizeWorkspaceLockSettings(savedPluginData?.workspaceLockSettings);
    let pluginDataSaveQueue: Promise<void> = Promise.resolve();
    const savePluginDataPatch = (patch: Record<string, unknown>): Promise<void> => {
      const operation = pluginDataSaveQueue.then(async () => {
        const latest = (await this.loadData()) as Record<string, unknown> | null;
        await this.saveData({ ...(latest ?? {}), databaseNamespaceId: mobileNamespace, ...patch });
      });
      pluginDataSaveQueue = operation.catch((error) => { console.error("Achernus: plugin settings could not be saved", error); });
      return operation;
    };
    const saveWorkspaceSkin = async (skinId: WorkspaceSkinId): Promise<void> => {
      const normalized = normalizeWorkspaceSkin(skinId);
      await savePluginDataPatch({ workspaceSkin: normalized });
      workspaceSkin = normalized;
    };
    // Persist the first-run default before the initial database namespace can
    // make this installation look like an existing one on the next launch.
    if (savedPluginData?.workspaceSkin !== workspaceSkin) {
      await savePluginDataPatch({ workspaceSkin });
    }
    const saveAppearanceSettings = async (settings: AppearanceSettings): Promise<void> => {
      const previousBackground = appearanceSettings.customBackgroundPath;
      const normalized = normalizeAppearanceSettings(settings);
      await savePluginDataPatch({ appearanceSettings: normalized });
      appearanceSettings = normalized;
      if (previousBackground && previousBackground !== normalized.customBackgroundPath) {
        const oldPath = `${pluginDirectory}/${previousBackground}`;
        try { if (await this.app.vault.adapter.exists(oldPath)) await this.app.vault.adapter.remove(oldPath); }
        catch (error) { console.warn("Achernus: old appearance background could not be removed", error); }
      }
    };
    const uploadAppearanceBackground = async (file: File): Promise<{ path: string; url: string }> => {
      const mimeExtensions: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
      const extension = mimeExtensions[file.type];
      if (!extension) throw new Error("Choose a PNG, JPG or WebP image.");
      if (file.size <= 0 || file.size > 12 * 1024 * 1024) throw new Error("Background images must be smaller than 12 MB.");
      const fileBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(fileBuffer);
      const isPng = extension === "png" && bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value);
      const isJpeg = extension === "jpg" && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
      const isWebp = extension === "webp" && bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
      if (!isPng && !isJpeg && !isWebp) throw new Error("The selected file does not match its image format.");
      const safeName = `workspace-background-${Date.now().toString(36)}-${createId().slice(0, 8)}.${extension}`;
      const relativePath = `assets/${safeName}`;
      if (!(await this.app.vault.adapter.exists(pluginAssetsDirectory))) await this.app.vault.adapter.mkdir(pluginAssetsDirectory);
      const fullPath = `${pluginDirectory}/${relativePath}`;
      await this.app.vault.adapter.writeBinary(fullPath, fileBuffer);
      return { path: relativePath, url: this.app.vault.adapter.getResourcePath(fullPath) };
    };
    const deleteAppearanceBackground = async (relativePath: string): Promise<void> => {
      if (!/^assets\/workspace-background-[a-z0-9-]+\.(?:png|jpe?g|webp)$/i.test(relativePath)) return;
      const fullPath = `${pluginDirectory}/${relativePath}`;
      if (await this.app.vault.adapter.exists(fullPath)) await this.app.vault.adapter.remove(fullPath);
    };
    const saveWorkspaceTelemetrySettings = async (settings: WorkspaceTelemetrySettings): Promise<void> => {
      const normalized = normalizeWorkspaceTelemetrySettings(settings);
      await savePluginDataPatch({ workspaceTelemetrySettings: normalized });
      workspaceTelemetrySettings = normalized;
    };
    const saveAstronomyLocation = async (location: AstronomyLocation | null): Promise<void> => {
      const normalized = normalizeAstronomyLocation(location);
      await savePluginDataPatch({ astronomyLocation: normalized });
      astronomyLocation = normalized;
    };
    const saveObjectGraphSettings = async (settings: ObjectGraphSettings): Promise<void> => {
      const normalized = normalizeObjectGraphSettings(settings);
      await savePluginDataPatch({ objectGraphSettings: normalized });
      objectGraphSettings = normalized;
    };
    const saveGraphAnalyticsHistory = async (history: ObjectGraphAnalyticsHistory): Promise<void> => {
      const normalized = normalizeObjectGraphAnalyticsHistory(history);
      await savePluginDataPatch({ graphAnalyticsHistory: normalized });
      graphAnalyticsHistory = normalized;
    };
    const workspaceLockService = new WorkspaceLockService(workspaceLockSettings, async (settings) => {
      await savePluginDataPatch({ workspaceLockSettings: settings });
    });
    this.workspaceLockService = workspaceLockService;
    const persistence = new DexiePersistenceAdapter(databaseName);

    try {
      await persistence.initialize();
    } catch (error) {
      console.error("Achernus: database initialization failed", error);
      new Notice("Achernus could not open its local database. Check the developer console for details.");
      persistence.close();
      return;
    }

    this.persistence = persistence;
    const objectGraphService = new ObjectGraphService(persistence);
    const vaultGraphService = new VaultGraphService(this.app);
    const writingRhythmService = new WritingRhythmService(this.app, savedPluginData?.writingRhythm, async (writingRhythm) => {
      await savePluginDataPatch({ writingRhythm });
    });
    this.writingRhythmService = writingRhythmService;
    const events = new EventBus();
    const activityHistoryService = new ActivityHistoryService(persistence);
    const taskService = new TaskService(persistence, events, activityHistoryService);
    await taskService.initialize();
    const projectService = new ProjectService(persistence, events, activityHistoryService);
    const projectWorkspaceService = new ProjectWorkspaceService(persistence, events, activityHistoryService);
    const vaultNotesService = new VaultNotesService(this.app, activityHistoryService);
    this.notesService = vaultNotesService;
    try {
      await vaultNotesService.initialize();
      const migration = await vaultNotesService.migrateLegacyNotes(projectService, projectWorkspaceService);
      if (migration.migrated > 0) new Notice(`Achernus migrated ${migration.migrated} project notes into Markdown files.`, 7000);
    } catch (error) {
      console.error("Achernus: project note migration failed; legacy records were retained when migration was incomplete", error);
      new Notice("Achernus could not finish migrating project notes. Existing note records were kept; the migration will retry on the next load.", 8000);
    }
    const dataHealthService = new DataHealthService(persistence, vaultNotesService);
    const crmService = new CrmService(persistence, events, activityHistoryService);
    const globalGoalsService = new GlobalGoalsService(persistence, events, activityHistoryService);
    const habitService = new HabitService(persistence, events, activityHistoryService);
    const reviewService = new ReviewService(persistence, events);
    const ankiImportService = new AnkiImportService(this.app, persistence, events);
    const boardService = new BoardService(persistence, events, activityHistoryService);
    await boardService.initialize(await taskService.listStatuses());
    const timeTrackingService = new TimeTrackingService(persistence, events, undefined, undefined, activityHistoryService);
    // Pomodoro completion normally runs in the Time Tracking view. Keep it alive while the UI is locked/unmounted.
    let pomodoroCompletionInFlight = false;
    this.pomodoroCompletionMonitor = window.setInterval(() => {
      if (!workspaceLockService.isLocked() || pomodoroCompletionInFlight) return;
      pomodoroCompletionInFlight = true;
      void timeTrackingService.getActiveEntry().then(async (entry) => {
        if (!entry) return;
        const metadata = parsePomodoroEntryNote(entry.note);
        if (!metadata || metadata.status !== "running") return;
        const plannedEnd = entry.startedAt + metadata.durationMinutes * 60_000;
        if (Date.now() >= plannedEnd) await timeTrackingService.completePomodoroTimer(entry.id);
      }).catch((error) => console.warn("Achernus: background Pomodoro completion failed", error)).finally(() => { pomodoroCompletionInFlight = false; });
    }, 1000);
    const dashboardService = new DashboardService(persistence, events, activityHistoryService);
    await dashboardService.initialize();
    this.taskService = taskService;
    this.projectService = projectService;
    this.boardService = boardService;
    const backupManager = new BackupManager(
      this.app,
      persistence,
      () => this.taskService?.notifyWorkspaceRestored(),
      vaultNotesService,
      projectService,
      projectWorkspaceService,
      ankiImportService
    );

    this.addCommand({
      id: "export-workspace-backup",
      name: "Export workspace backup",
      callback: () => { if (workspaceLockService.isLocked()) { new Notice("Unlock Achernus before exporting a workspace backup."); return; } void backupManager.exportBackup(); }
    });

    this.addCommand({
      id: "restore-workspace-backup",
      name: "Restore workspace backup",
      callback: () => { if (workspaceLockService.isLocked()) { new Notice("Unlock Achernus before restoring a workspace backup."); return; } backupManager.openRestorePicker(); }
    });

    // These built-in resources are embedded into main.js by esbuild's dataurl
    // loader. Obsidian installs only main.js, manifest.json and styles.css, so
    // release-time visuals must not depend on a separately downloaded assets/ folder.
    // User-uploaded custom backgrounds remain runtime files and are resolved below.
    const customBackgroundUrl = appearanceSettings.customBackgroundPath
      ? this.app.vault.adapter.getResourcePath(`${pluginDirectory}/${appearanceSettings.customBackgroundPath}`)
      : null;

    this.registerView(
      VIEW_TYPE_TASK_WORKSPACE,
      (leaf) => new TaskWorkspaceView(leaf, taskService, projectService, projectWorkspaceService, vaultNotesService, boardService, timeTrackingService, dashboardService, activityHistoryService, dataHealthService, crmService, globalGoalsService, habitService, reviewService, ankiImportService, writingRhythmService, appearanceSettings, workspaceSkin, saveWorkspaceSkin, saveAppearanceSettings, workspaceTelemetrySettings, saveWorkspaceTelemetrySettings, astronomyLocation, saveAstronomyLocation, workspaceLockService, brandLogoUrl, sanctuaryBackgroundUrl, emeraldCitadelPanoramaUrl, emeraldCitadelFrameUrl, emeraldCitadelPillarUrl, emeraldCitadelLanternUrl, customBackgroundUrl, uploadAppearanceBackground, deleteAppearanceBackground, objectGraphService, vaultGraphService, objectGraphSettings, saveObjectGraphSettings, graphAnalyticsHistory, saveGraphAnalyticsHistory)
    );

    this.addRibbonIcon("castle", "Open Achernus", () => {
      void this.activateWorkspace();
    });

    this.addCommand({
      id: "lock-workspace",
      name: "Lock workspace",
      callback: () => workspaceLockService.lock()
    });

    this.addCommand({
      id: "open-workspace",
      name: "Open workspace",
      callback: () => { void this.activateWorkspace(); }
    });

    this.addCommand({
      id: "open-quick-launcher",
      name: "Open Quick Launcher",
      callback: async () => {
        if (workspaceLockService.isLocked()) { new Notice("Unlock Achernus before opening Quick Launcher."); return; }
        await this.activateWorkspace();
        window.setTimeout(() => window.dispatchEvent(new Event("achernus:open-quick-launcher")), 80);
      }
    });
  }

  onunload(): void {
    if (this.pomodoroCompletionMonitor !== null) window.clearInterval(this.pomodoroCompletionMonitor);
    this.pomodoroCompletionMonitor = null;
    this.workspaceLockService?.dispose();
    this.workspaceLockService = null;
    void this.writingRhythmService?.dispose();
    this.writingRhythmService = null;
    this.notesService?.dispose();
    this.notesService = null;
    this.persistence?.close();
    this.persistence = null;
    this.taskService = null;
    this.projectService = null;
    this.boardService = null;
  }

  private async activateWorkspace(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_WORKSPACE);
    const leaf = existing[0] ?? this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE_TASK_WORKSPACE, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
