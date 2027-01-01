import React from "react";
import { ItemView, type WorkspaceLeaf } from "obsidian";
import { createRoot, type Root } from "react-dom/client";
import { TaskWorkspaceApp } from "../../app/TaskWorkspaceApp";
import { WorkspaceLockBoundary } from "../../app/WorkspaceLock";
import type { WorkspaceLockService } from "../../domain/security/workspace-lock.mjs";
import { TaskService } from "../../domain/tasks/TaskService";
import { ProjectService } from "../../domain/projects/ProjectService";
import { ProjectWorkspaceService } from "../../domain/projects/ProjectWorkspaceService";
import { VaultNotesService } from "../../domain/notes/VaultNotesService";
import { BoardService } from "../../domain/boards/BoardService";
import { TimeTrackingService } from "../../domain/tasks/TimeTrackingService.mjs";
import { DashboardService } from "../../domain/dashboards/DashboardService";
import { ActivityHistoryService } from "../../domain/activity/ActivityHistoryService";
import { DataHealthService } from "../../domain/health/DataHealthService";
import { CrmService } from "../../domain/crm/CrmService";
import { GlobalGoalsService } from "../../domain/goals/GlobalGoalsService";
import { HabitService } from "../../domain/habits/HabitService";
import type { ReviewService } from "../../domain/review/ReviewService";
import type { AnkiImportService } from "../../domain/review/AnkiImportService";
import type { AppearanceSettings } from "../../domain/appearance/appearance-settings.mjs";
import type { WorkspaceSkinId } from "../../domain/skins/skin-registry.mjs";
import { WritingRhythmService } from "../../domain/writing-rhythm/WritingRhythmService";
import type { WorkspaceTelemetrySettings } from "../../domain/overview/workspace-telemetry.mjs";
import type { AstronomyLocation } from "../../domain/overview/astronomy-clock.mjs";
import type { ObjectGraphService } from "../../domain/object-graph/ObjectGraphService";
import type { VaultGraphService } from "../../domain/object-graph/VaultGraphService";
import type { ObjectGraphSettings } from "../../domain/object-graph/object-graph-settings.mjs";
import type { ObjectGraphAnalyticsHistory } from "../../domain/object-graph/object-graph-history.mjs";

export const VIEW_TYPE_TASK_WORKSPACE = "task-workspace-view";

export class TaskWorkspaceView extends ItemView {
  private root: Root | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly taskService: TaskService, private readonly projectService: ProjectService, private readonly projectWorkspaceService: ProjectWorkspaceService, private readonly notesService: VaultNotesService, private readonly boardService: BoardService, private readonly timeTrackingService: TimeTrackingService, private readonly dashboardService: DashboardService, private readonly activityHistoryService: ActivityHistoryService, private readonly dataHealthService: DataHealthService, private readonly crmService: CrmService, private readonly globalGoalsService: GlobalGoalsService, private readonly habitService: HabitService, private readonly reviewService: ReviewService, private readonly ankiImportService: AnkiImportService, private readonly writingRhythmService: WritingRhythmService, private appearanceSettings: AppearanceSettings, private workspaceSkin: WorkspaceSkinId, private readonly onSaveWorkspaceSkin: (skinId: WorkspaceSkinId) => Promise<void>, private readonly onSaveAppearanceSettings: (settings: AppearanceSettings) => Promise<void>, private readonly telemetrySettings: WorkspaceTelemetrySettings, private readonly onSaveTelemetrySettings: (settings: WorkspaceTelemetrySettings) => Promise<void>, private astronomyLocation: AstronomyLocation | null, private readonly onSaveAstronomyLocation: (location: AstronomyLocation | null) => Promise<void>, private readonly workspaceLockService: WorkspaceLockService, private readonly brandLogoUrl: string, private readonly sanctuaryBackgroundUrl: string, private readonly emeraldCitadelPanoramaUrl: string, private readonly emeraldCitadelFrameUrl: string, private readonly emeraldCitadelPillarUrl: string, private readonly emeraldCitadelLanternUrl: string, private customBackgroundUrl: string | null, private readonly onUploadAppearanceBackground: (file: File) => Promise<{ path: string; url: string }>, private readonly onDeleteAppearanceBackground: (path: string) => Promise<void>, private readonly objectGraphService: ObjectGraphService, private readonly vaultGraphService: VaultGraphService, private objectGraphSettings: ObjectGraphSettings, private readonly onSaveObjectGraphSettings: (settings: ObjectGraphSettings) => Promise<void>, private graphAnalyticsHistory: ObjectGraphAnalyticsHistory, private readonly onSaveGraphAnalyticsHistory: (history: ObjectGraphAnalyticsHistory) => Promise<void>) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_TASK_WORKSPACE;
  }

  getDisplayText(): string {
    return "Achernus";
  }

  getIcon(): string {
    return "castle";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("tw-obsidian-host");
    this.root = createRoot(this.contentEl);
    this.root.render(
      <WorkspaceLockBoundary lockService={this.workspaceLockService}>
        <TaskWorkspaceApp app={this.app} taskService={this.taskService} projectService={this.projectService} projectWorkspaceService={this.projectWorkspaceService} notesService={this.notesService} boardService={this.boardService} timeTrackingService={this.timeTrackingService} dashboardService={this.dashboardService} activityHistoryService={this.activityHistoryService} dataHealthService={this.dataHealthService} crmService={this.crmService} globalGoalsService={this.globalGoalsService} habitService={this.habitService} reviewService={this.reviewService} ankiImportService={this.ankiImportService} writingRhythmService={this.writingRhythmService} onOpenWritingFile={(path) => { void this.app.workspace.openLinkText(path, "", true); }} appearanceSettings={this.appearanceSettings} workspaceSkin={this.workspaceSkin} onSaveWorkspaceSkin={async (skinId) => { await this.onSaveWorkspaceSkin(skinId); this.workspaceSkin = skinId; }} onSaveAppearanceSettings={async (settings) => { await this.onSaveAppearanceSettings(settings); this.appearanceSettings = settings; if (!settings.customBackgroundPath) this.customBackgroundUrl = null; }} telemetrySettings={this.telemetrySettings} onSaveTelemetrySettings={this.onSaveTelemetrySettings} astronomyLocation={this.astronomyLocation} onSaveAstronomyLocation={async (location) => { await this.onSaveAstronomyLocation(location); this.astronomyLocation = location; }} workspaceLockService={this.workspaceLockService} brandLogoUrl={this.brandLogoUrl} sanctuaryBackgroundUrl={this.sanctuaryBackgroundUrl} emeraldCitadelPanoramaUrl={this.emeraldCitadelPanoramaUrl} emeraldCitadelFrameUrl={this.emeraldCitadelFrameUrl} emeraldCitadelPillarUrl={this.emeraldCitadelPillarUrl} emeraldCitadelLanternUrl={this.emeraldCitadelLanternUrl} initialCustomBackgroundUrl={this.customBackgroundUrl} onCustomBackgroundPreviewChange={(url) => { this.customBackgroundUrl = url; }} onUploadAppearanceBackground={async (file) => { const uploaded = await this.onUploadAppearanceBackground(file); this.customBackgroundUrl = uploaded.url; return uploaded; }} onDeleteAppearanceBackground={this.onDeleteAppearanceBackground} objectGraphService={this.objectGraphService} vaultGraphService={this.vaultGraphService} objectGraphSettings={this.objectGraphSettings} onSaveObjectGraphSettings={async (settings) => { await this.onSaveObjectGraphSettings(settings); this.objectGraphSettings = settings; }} graphAnalyticsHistory={this.graphAnalyticsHistory} onSaveGraphAnalyticsHistory={async (history) => { await this.onSaveGraphAnalyticsHistory(history); this.graphAnalyticsHistory = history; }} />
      </WorkspaceLockBoundary>
    );
  }

  async onClose(): Promise<void> {
    this.root?.unmount();
    this.root = null;
    this.contentEl.removeClass("tw-obsidian-host");
  }
}
