import type { Project } from "../../core/models/entities";
import { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { validateProjectTimestampRange } from "./project-fields.mjs";
import { normalizeProjectCoverOpacity, normalizeProjectCoverScale, normalizeProjectCoverHeight } from "./project-cover.mjs";
import { ActivityHistoryService } from "../activity/ActivityHistoryService";

export interface CreateProjectInput {
  name: string;
  description?: string;
  color?: string | null;
  startAt?: number | null;
  dueAt?: number | null;
}

export type UpdateProjectInput = Partial<Pick<Project,
  "name" | "description" | "status" | "color" | "startAt" | "dueAt" | "archivedAt" |
  "coverImage" | "coverOpacity" | "coverScale" | "coverHeight" | "priority" | "health" | "progressMode" | "manualProgress" | "customFields"
>>;

export class ProjectService {
  private readonly activity: ActivityHistoryService;
  constructor(
    private readonly persistence: PersistenceAdapter,
    private readonly events: EventBus,
    activity?: ActivityHistoryService
  ) {
    this.activity = activity ?? new ActivityHistoryService(persistence);
  }

  async listProjects(): Promise<Project[]> {
    return (await this.persistence.listProjects()).map(normalizeProject);
  }

  async getProject(id: string): Promise<Project | undefined> {
    const project = await this.persistence.getProject(id);
    return project ? normalizeProject(project) : undefined;
  }

  subscribe(listener: () => void): () => void {
    return this.events.subscribe((event) => {
      if (event.type.startsWith("project") || event.type === "workspace.restored" || event.type === "tasks.changed" || event.type === "tasks.deleted") {
        listener();
      }
    });
  }

  async createProject(input: CreateProjectInput): Promise<Project> {
    const name = input.name.trim();
    if (!name) throw new Error("A project needs a name.");
    const existing = (await this.persistence.listProjects()).find((project) =>
      project.archivedAt === null && project.name.toLowerCase() === name.toLowerCase()
    );
    if (existing) throw new Error("An active project with this name already exists.");

    const now = Date.now();
    const startAt = input.startAt ?? now;
    const dueAt = input.dueAt ?? null;
    assertValidProjectDateRange(startAt, dueAt);
    const project: Project = {
      id: createId(),
      name,
      description: input.description?.trim() ?? "",
      status: "active",
      color: input.color ?? "#827aff",
      startAt,
      dueAt,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
      coverImage: null,
      coverOpacity: 100,
      coverScale: 100,
      coverHeight: 142,
      priority: "normal",
      health: "on-track",
      progressMode: "tasks",
      manualProgress: null,
      customFields: {}
    };
    await this.persistence.saveProject(project);
    await this.activity.record("project", project.id, "project.created", { name: project.name });
    this.events.emit({ type: "projects.changed", projectId: project.id });
    return project;
  }

  async updateProject(id: string, input: UpdateProjectInput): Promise<Project> {
    const current = await this.persistence.getProject(id);
    if (!current) throw new Error("This project no longer exists.");
    const name = input.name === undefined ? current.name : input.name.trim();
    if (!name) throw new Error("A project needs a name.");
    const duplicate = (await this.persistence.listProjects()).find((project) =>
      project.id !== id && project.archivedAt === null && project.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) throw new Error("Another active project already uses this name.");
    const normalizedCurrent = normalizeProject(current);
    const startAt = input.startAt === undefined ? normalizedCurrent.startAt : input.startAt;
    const dueAt = input.dueAt === undefined ? normalizedCurrent.dueAt : input.dueAt;
    assertValidProjectDateRange(startAt, dueAt);
    const next: Project = {
      ...normalizedCurrent,
      ...input,
      manualProgress: input.manualProgress === undefined ? normalizedCurrent.manualProgress : clampProgress(input.manualProgress),
      coverImage: input.coverImage === undefined ? normalizedCurrent.coverImage : input.coverImage,
      coverOpacity: normalizeProjectCoverOpacity(input.coverOpacity === undefined ? normalizedCurrent.coverOpacity : input.coverOpacity),
      coverScale: normalizeProjectCoverScale(input.coverScale === undefined ? normalizedCurrent.coverScale : input.coverScale),
      coverHeight: normalizeProjectCoverHeight(input.coverHeight === undefined ? normalizedCurrent.coverHeight : input.coverHeight),
      customFields: input.customFields === undefined ? normalizedCurrent.customFields : { ...input.customFields },
      name,
      description: input.description === undefined ? current.description : input.description.trim(),
      updatedAt: Date.now()
    };
    await this.persistence.saveProject(next);
    const changedFields = ["name", "description", "status", "color", "startAt", "dueAt", "archivedAt", "coverImage", "coverOpacity", "coverScale", "coverHeight", "priority", "health", "progressMode", "manualProgress", "customFields"]
      .filter((key) => JSON.stringify((normalizedCurrent as unknown as Record<string, unknown>)[key] ?? null) !== JSON.stringify((next as unknown as Record<string, unknown>)[key] ?? null));
    if (changedFields.length) {
      const action = normalizedCurrent.archivedAt !== next.archivedAt
        ? (next.archivedAt === null ? "project.restored" : "project.archived")
        : "project.updated";
      await this.activity.record("project", id, action, { name: next.name, changedFields });
    }
    this.events.emit({ type: "projects.changed", projectId: id });
    return next;
  }

  async archiveProject(id: string): Promise<Project> {
    return this.updateProject(id, { archivedAt: Date.now() });
  }

  async restoreProject(id: string): Promise<Project> {
    return this.updateProject(id, { archivedAt: null });
  }

  async deleteProject(id: string): Promise<void> {
    const project = await this.persistence.getProject(id);
    if (!project) return;
    // The persistence adapter atomically unlinks associated tasks before deleting the project.
    const unassignedTaskCount = (await this.persistence.listTasks()).filter((task) => task.projectId === id).length;
    await this.persistence.deleteProject(id);
    await this.activity.record("project", id, "project.deleted", { name: project.name, unassignedTaskCount });
    this.events.emit({ type: "projects.deleted", projectId: id });
  }
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}


function normalizeProject(project: Project): Project {
  return {
    ...project,
    startAt: project.startAt === null ? null : Number.isFinite(project.startAt) ? project.startAt : project.createdAt,
    dueAt: project.dueAt === null ? null : Number.isFinite(project.dueAt) ? project.dueAt : null,
    coverImage: project.coverImage ?? null,
    coverOpacity: normalizeProjectCoverOpacity(project.coverOpacity),
    coverScale: normalizeProjectCoverScale(project.coverScale),
    coverHeight: normalizeProjectCoverHeight(project.coverHeight),
    priority: project.priority ?? "normal",
    health: project.health ?? (project.status === "on-hold" ? "on-hold" : "on-track"),
    progressMode: project.progressMode ?? "tasks",
    manualProgress: Number.isFinite(project.manualProgress) ? Math.max(0, Math.min(100, project.manualProgress ?? 0)) : null,
    customFields: project.customFields ?? {}
  };
}

function clampProgress(value: number | null): number | null {
  if (value === null) return null;
  if (!Number.isFinite(value)) throw new Error("Project progress must be a finite number.");
  return Math.max(0, Math.min(100, Math.round(value)));
}

function assertValidProjectDateRange(startAt: number | null, dueAt: number | null): void {
  const result = validateProjectTimestampRange(startAt, dueAt);
  if (!result.ok) throw new Error(result.error);
}
