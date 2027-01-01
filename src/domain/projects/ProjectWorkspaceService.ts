import type { ProjectGoal, ProjectMilestone, ProjectWorkspaceData } from "../../core/models/entities";
import { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { normalizeProjectWorkspaceData } from "./project-workspace-validation.mjs";
import { ActivityHistoryService } from "../activity/ActivityHistoryService";

/** Project-specific content store; a complete project space is committed atomically. */
export class ProjectWorkspaceService {
  private readonly activity: ActivityHistoryService;
  constructor(private readonly persistence: PersistenceAdapter, private readonly events: EventBus, activity?: ActivityHistoryService) {
    this.activity = activity ?? new ActivityHistoryService(persistence);
  }

  subscribe(projectId: string, listener: () => void): () => void {
    return this.events.subscribe((event) => {
      if (event.type === "projects.changed" && event.projectId === projectId) listener();
    });
  }

  async load(projectId: string): Promise<ProjectWorkspaceData> {
    const project = await this.persistence.getProject(projectId);
    if (!project) throw new Error("This project no longer exists.");
    const data = await this.persistence.getProjectWorkspaceData(projectId);
    return normalizeProjectWorkspaceData(projectId, data);
  }

  /** Lists only milestone records across projects without hydrating every project workspace collection. */
  async listAllMilestones(): Promise<ProjectMilestone[]> {
    return this.persistence.listProjectMilestones();
  }

  /** Lists only project-goal records across projects for global goal rollups. */
  async listAllGoals(): Promise<ProjectGoal[]> {
    return this.persistence.listProjectGoals();
  }

  /** Clears only the legacy Dexie note records after their Markdown replacements exist. */
  async clearLegacyNotes(projectId: string): Promise<void> {
    const project = await this.persistence.getProject(projectId);
    if (!project) throw new Error("This project no longer exists.");
    const data = await this.persistence.getProjectWorkspaceData(projectId);
    if (!data.notes.length) return;
    await this.persistence.clearLegacyProjectNotes(projectId);
    this.events.emit({ type: "projects.changed", projectId });
  }

  async save(projectId: string, data: ProjectWorkspaceData): Promise<void> {
    const current = await this.persistence.getProject(projectId);
    if (!current) throw new Error("This project no longer exists.");
    const normalized = normalizeProjectWorkspaceData(projectId, data);
    await this.persistence.saveProjectWorkspaceData(projectId, normalized);
    await this.activity.record("project", projectId, "project.workspace-updated", {
      goals: normalized.goals.length, milestones: normalized.milestones.length,
      crmRecords: normalized.crmRecords.length, crmActivities: normalized.crmActivities.length,
      metrics: normalized.metrics.length, teamMembers: normalized.teamMembers.length, notes: normalized.notes.length
    });
    this.events.emit({ type: "projects.changed", projectId });
  }
}

