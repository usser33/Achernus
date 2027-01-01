import type { Dashboard, DashboardWidget, WorkspaceLayoutMode } from "../../core/models/entities";
import { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { insertDashboardWidgetRow, normalizeDashboardWidgetConfiguration, normalizeWorkspaceColumns, reorderDashboardWidgetRows } from "./dashboard-layout.mjs";
import { ActivityHistoryService } from "../activity/ActivityHistoryService";
import { getWorkspacePageTemplateWidgets, isWorkspaceWidgetAvailableForPage } from "./workspace-page-templates.mjs";

export interface WorkspacePageMetadata {
  pageKind: import("../../core/models/entities").WorkspacePageKind;
  entityRef?: import("../../core/models/entities").WorkspaceEntityReference | null;
  icon?: string | null;
  coverImage?: string | null;
}

export type DashboardWidgetType =
  | "focus-list"
  | "task-summary"
  | "upcoming"
  | "project-progress"
  | "time-summary"
  | "recent-updates"
  | "priority-breakdown"
  | "completion-trend"
  | "heading-block"
  | "text-block"
  | "callout-block"
  | "divider-block"
  | "project-overview"
  | "project-tasks"
  | "company-overview"
  | "company-contacts"
  | "company-deals"
  | "company-projects"
  | "company-activity"
  | "company-notes"
  | "columns-block"
  | "team-overview"
  | "team-members"
  | "team-capacity"
  | "person-overview"
  | "person-projects"
  | "person-work"
  | "person-activity";

export interface WidgetDefinition {
  type: DashboardWidgetType;
  name: string;
  description: string;
  defaultTitle: string;
  defaultSpan: 4 | 6 | 8 | 12;
  defaultHeight: "compact" | "regular" | "tall";
}

export const WIDGET_CATALOG: WidgetDefinition[] = [
  { type: "focus-list", name: "Focus list", description: "Your next actions and priorities.", defaultTitle: "Focus list", defaultSpan: 8, defaultHeight: "regular" },
  { type: "task-summary", name: "Task overview", description: "Task counts and completion by status.", defaultTitle: "Task overview", defaultSpan: 4, defaultHeight: "regular" },
  { type: "upcoming", name: "Upcoming", description: "Tasks due soon and overdue.", defaultTitle: "Upcoming", defaultSpan: 6, defaultHeight: "regular" },
  { type: "project-progress", name: "Project progress", description: "Progress across active projects.", defaultTitle: "Project progress", defaultSpan: 6, defaultHeight: "regular" },
  { type: "time-summary", name: "Time summary", description: "Time tracked today and this week.", defaultTitle: "Time summary", defaultSpan: 4, defaultHeight: "compact" },
  { type: "recent-updates", name: "Recently updated", description: "Tasks modified most recently.", defaultTitle: "Recently updated", defaultSpan: 8, defaultHeight: "regular" },
  { type: "priority-breakdown", name: "Priority breakdown", description: "Current tasks grouped by priority.", defaultTitle: "Priority breakdown", defaultSpan: 6, defaultHeight: "regular" },
  { type: "completion-trend", name: "Completion trend", description: "Tasks completed over the last seven days.", defaultTitle: "Completion trend", defaultSpan: 6, defaultHeight: "regular" },
  { type: "heading-block", name: "Section heading", description: "Create a visual section heading with supporting text.", defaultTitle: "New section", defaultSpan: 12, defaultHeight: "compact" },
  { type: "text-block", name: "Text block", description: "Write notes, instructions or context directly on your page.", defaultTitle: "Text block", defaultSpan: 6, defaultHeight: "regular" },
  { type: "callout-block", name: "Callout", description: "Highlight an important note or principle.", defaultTitle: "Key information", defaultSpan: 6, defaultHeight: "compact" },
  { type: "divider-block", name: "Divider", description: "Separate sections and organize page rhythm.", defaultTitle: "Divider", defaultSpan: 12, defaultHeight: "compact" },
  { type: "project-overview", name: "Project command panel", description: "A live summary of one linked project.", defaultTitle: "Project overview", defaultSpan: 12, defaultHeight: "regular" },
  { type: "project-tasks", name: "Project tasks", description: "Tasks that belong to this project.", defaultTitle: "Project tasks", defaultSpan: 12, defaultHeight: "tall" },
  { type: "company-overview", name: "Company profile", description: "Live CRM profile and account information.", defaultTitle: "Company profile", defaultSpan: 12, defaultHeight: "regular" },
  { type: "company-contacts", name: "Company contacts", description: "Contacts linked to this CRM company.", defaultTitle: "Contacts", defaultSpan: 6, defaultHeight: "regular" },
  { type: "company-deals", name: "Company opportunities", description: "Deals linked to this CRM company.", defaultTitle: "Opportunities", defaultSpan: 6, defaultHeight: "regular" },
  { type: "company-projects", name: "Company projects", description: "Projects associated with this company.", defaultTitle: "Projects", defaultSpan: 6, defaultHeight: "regular" },
  { type: "company-activity", name: "Company activity", description: "CRM interactions linked to this company.", defaultTitle: "Recent activity", defaultSpan: 6, defaultHeight: "regular" },
  { type: "company-notes", name: "Company notes", description: "The notes stored on the original CRM company record.", defaultTitle: "Account notes", defaultSpan: 12, defaultHeight: "regular" },
  { type: "columns-block", name: "Column section", description: "Compose nested text, headings and callouts in side-by-side columns.", defaultTitle: "Column section", defaultSpan: 12, defaultHeight: "regular" },
  { type: "team-overview", name: "Team overview", description: "Project team roster, leadership and weekly capacity.", defaultTitle: "Team overview", defaultSpan: 12, defaultHeight: "regular" },
  { type: "team-members", name: "Team members", description: "People and roles from the original project team.", defaultTitle: "Team members", defaultSpan: 6, defaultHeight: "tall" },
  { type: "team-capacity", name: "Team capacity", description: "Weekly capacity by existing team member.", defaultTitle: "Weekly capacity", defaultSpan: 6, defaultHeight: "regular" },
  { type: "person-overview", name: "Person profile", description: "A live CRM contact profile and relationship context.", defaultTitle: "Contact profile", defaultSpan: 12, defaultHeight: "regular" },
  { type: "person-projects", name: "Related projects", description: "Projects linked to this CRM contact.", defaultTitle: "Related projects", defaultSpan: 6, defaultHeight: "regular" },
  { type: "person-work", name: "Linked work", description: "Tasks linked to this CRM contact.", defaultTitle: "Linked work", defaultSpan: 6, defaultHeight: "regular" },
  { type: "person-activity", name: "Contact activity", description: "CRM interactions associated with this contact.", defaultTitle: "Recent activity", defaultSpan: 12, defaultHeight: "regular" }
];

export type WidgetSpan = 4 | 6 | 8 | 12;
export type WidgetHeight = "compact" | "regular" | "tall";
export interface WidgetConfiguration extends Record<string, unknown> {
  title: string;
  span: WidgetSpan;
  height: WidgetHeight;
  limit: number;
}

export class DashboardService {
  private readonly activity: ActivityHistoryService;
  constructor(private readonly persistence: PersistenceAdapter, private readonly events: EventBus, activity?: ActivityHistoryService) {
    this.activity = activity ?? new ActivityHistoryService(persistence);
  }

  async initialize(): Promise<void> {
    const dashboards = await this.persistence.listDashboards();
    if (dashboards.length) return;
    const now = Date.now();
    const dashboard: Dashboard = {
      id: createId(), name: "My dashboard", description: "Your personal operations at a glance.",
      createdAt: now, updatedAt: now
    };
    await this.persistence.saveDashboard(dashboard);
    const defaults: DashboardWidgetType[] = ["focus-list", "task-summary", "upcoming", "project-progress", "time-summary", "recent-updates"];
    for (const type of defaults) await this.createWidget(dashboard.id, type, false);
    this.events.emit({ type: "dashboards.changed", dashboardId: dashboard.id });
  }

  listDashboards(): Promise<Dashboard[]> { return this.persistence.listDashboards(); }
  getDashboard(id: string): Promise<Dashboard | undefined> { return this.persistence.getDashboard(id); }
  listWidgets(dashboardId: string): Promise<DashboardWidget[]> { return this.persistence.listDashboardWidgets(dashboardId); }

  subscribe(listener: () => void): () => void {
    return this.events.subscribe((event) => {
      if (event.type.startsWith("dashboards.") || event.type === "workspace.restored" || event.type === "workspace.metadata.changed") listener();
    });
  }

  async createDashboard(name: string, description = "", pageMetadata?: WorkspacePageMetadata): Promise<Dashboard> {
    const normalized = name.trim();
    if (!normalized) throw new Error("A dashboard needs a name.");
    const dashboards = await this.persistence.listDashboards();
    if (dashboards.some((item) => item.name.toLowerCase() === normalized.toLowerCase())) throw new Error("A dashboard with this name already exists.");
    const now = Date.now();
    const metadata = pageMetadata ? normalizeWorkspacePageMetadata(pageMetadata) : {};
    const dashboard: Dashboard = { id: createId(), name: normalized, description: description.trim(), createdAt: now, updatedAt: now, ...metadata };
    await this.persistence.saveDashboard(dashboard);
    await this.activity.record("dashboard", dashboard.id, "dashboard.created", { name: dashboard.name, pageKind: dashboard.pageKind ?? "legacy" });
    this.events.emit({ type: "dashboards.changed", dashboardId: dashboard.id });
    return dashboard;
  }

  /** Create a custom page, optionally bound to an existing native Achernus entity. */
  async createWorkspacePage(name: string, description: string, metadata: WorkspacePageMetadata): Promise<Dashboard> {
    const page = await this.createDashboard(name, description, metadata);
    for (const type of getWorkspacePageTemplateWidgets(metadata.pageKind)) {
      await this.createWidget(page.id, type, false);
    }
    return page;
  }

  async updateDashboard(id: string, input: Partial<Pick<Dashboard, "name" | "description" | "pageKind" | "entityRef" | "icon" | "coverImage" | "layoutMode">>): Promise<Dashboard> {
    const current = await this.persistence.getDashboard(id);
    if (!current) throw new Error("This dashboard no longer exists.");
    const name = input.name === undefined ? current.name : input.name.trim();
    if (!name) throw new Error("A dashboard needs a name.");
    const dashboards = await this.persistence.listDashboards();
    if (dashboards.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase())) throw new Error("Another dashboard already uses this name.");
    const allowedLayouts: WorkspaceLayoutMode[] = ["freeform", "single", "two-column", "three-column"];
    const requestedLayout = input.layoutMode ?? current.layoutMode ?? "freeform";
    const layoutMode: WorkspaceLayoutMode = allowedLayouts.includes(requestedLayout) ? requestedLayout : "freeform";
    const candidate: Dashboard = { ...current, ...input, layoutMode, name, description: input.description === undefined ? current.description : input.description.trim(), updatedAt: Date.now() };
    const pageMetadata = candidate.pageKind ? normalizeWorkspacePageMetadata({
      pageKind: candidate.pageKind,
      entityRef: candidate.entityRef ?? null,
      icon: candidate.icon ?? null,
      coverImage: candidate.coverImage ?? null
    }) : {};
    const updated: Dashboard = { ...candidate, ...pageMetadata };
    await this.persistence.saveDashboard(updated);
    await this.activity.record("dashboard", id, "dashboard.updated", { name: updated.name });
    this.events.emit({ type: "dashboards.changed", dashboardId: id });
    return updated;
  }

  async listWorkspaceTemplates(): Promise<Dashboard[]> {
    return (await this.persistence.listDashboards()).filter((dashboard) => dashboard.isTemplate === true).sort((a, b) => a.name.localeCompare(b.name));
  }

  async createWorkspaceTemplate(sourceDashboardId: string, templateName: string): Promise<Dashboard> {
    const source = await this.persistence.getDashboard(sourceDashboardId);
    if (!source || source.isTemplate) throw new Error("Choose an existing workspace page to save as a template.");
    const name = templateName.trim();
    if (!name) throw new Error("Give this template a name.");
    const dashboards = await this.persistence.listDashboards();
    if (dashboards.some((item) => item.name.toLowerCase() === name.toLowerCase())) throw new Error("A page or template already uses this name.");
    const now = Date.now();
    const template: Dashboard = {
      id: createId(), name, description: source.description, createdAt: now, updatedAt: now,
      pageKind: "general", entityRef: null, layoutMode: source.layoutMode ?? "freeform",
      isTemplate: true, templatePageKind: source.pageKind ?? "general"
    };
    await this.persistence.saveDashboard(template);
    const widgets = await this.persistence.listDashboardWidgets(sourceDashboardId);
    for (const widget of widgets) {
      await this.persistence.saveDashboardWidget({ ...widget, id: createId(), dashboardId: template.id, configuration: structuredCloneSafe(widget.configuration) });
    }
    await this.activity.record("dashboard", template.id, "dashboard.template-created", { name, sourceDashboardId, templatePageKind: template.templatePageKind });
    this.events.emit({ type: "dashboards.changed", dashboardId: template.id });
    return template;
  }

  async applyWorkspaceTemplate(templateId: string, targetDashboardId: string): Promise<void> {
    const template = await this.persistence.getDashboard(templateId);
    const target = await this.persistence.getDashboard(targetDashboardId);
    if (!template?.isTemplate || !target || target.isTemplate) throw new Error("The selected page template is no longer available.");
    const targetKind = target.pageKind ?? "general";
    if ((template.templatePageKind ?? "general") !== targetKind) throw new Error("This template belongs to a different workspace type.");
    const current = await this.persistence.listDashboardWidgets(targetDashboardId);
    for (const widget of current) await this.persistence.deleteDashboardWidget(widget.id);
    const source = (await this.persistence.listDashboardWidgets(templateId)).slice().sort((a, b) => a.order - b.order);
    for (const [order, widget] of source.entries()) {
      const copy: DashboardWidget = { ...widget, id: createId(), dashboardId: targetDashboardId, order, configuration: structuredCloneSafe(widget.configuration) };
      await this.persistence.saveDashboardWidget(copy);
    }
    await this.updateDashboard(targetDashboardId, { layoutMode: template.layoutMode ?? "freeform" });
    await this.activity.record("dashboard", targetDashboardId, "dashboard.template-applied", { templateId, templateName: template.name });
    this.events.emit({ type: "dashboards.changed", dashboardId: targetDashboardId });
  }

  async deleteWorkspaceTemplate(templateId: string): Promise<void> {
    const template = await this.persistence.getDashboard(templateId);
    if (!template?.isTemplate) throw new Error("The selected template no longer exists.");
    await this.persistence.deleteDashboard(templateId);
    await this.activity.record("dashboard", templateId, "dashboard.template-deleted", { name: template.name });
    this.events.emit({ type: "dashboards.deleted", dashboardId: templateId });
  }

  async duplicateDashboard(id: string): Promise<Dashboard> {
    const original = await this.persistence.getDashboard(id);
    if (!original) throw new Error("This dashboard no longer exists.");
    const dashboards = await this.persistence.listDashboards();
    const base = `${original.name} copy`;
    let name = base;
    let suffix = 2;
    while (dashboards.some((item) => item.name.toLowerCase() === name.toLowerCase())) name = `${base} ${suffix++}`;
    const copy = await this.createDashboard(name, original.description, original.pageKind ? {
      pageKind: original.pageKind,
      entityRef: original.entityRef ?? null,
      icon: original.icon ?? null,
      coverImage: original.coverImage ?? null
    } : undefined);
    await this.updateDashboard(copy.id, { layoutMode: original.layoutMode ?? "freeform" });
    const widgets = await this.persistence.listDashboardWidgets(id);
    for (const widget of widgets) {
      await this.persistence.saveDashboardWidget({
        ...widget, id: createId(), dashboardId: copy.id,
        configuration: structuredCloneSafe(widget.configuration)
      });
    }
    this.events.emit({ type: "dashboards.changed", dashboardId: copy.id });
    return copy;
  }

  async deleteDashboard(id: string): Promise<void> {
    const dashboards = await this.persistence.listDashboards();
    const deleted = dashboards.find((item) => item.id === id);
    if (!deleted) return;
    if (!deleted.isTemplate && dashboards.filter((item) => !item.isTemplate).length <= 1) throw new Error("Keep at least one workspace page.");
    await this.persistence.deleteDashboard(id);
    await this.activity.record("dashboard", id, "dashboard.deleted", { name: deleted?.name ?? id });
    this.events.emit({ type: "dashboards.deleted", dashboardId: id });
  }

  async createWidget(dashboardId: string, type: DashboardWidgetType, trackActivity = true, insertAfterId?: string | null): Promise<DashboardWidget> {
    const definition = WIDGET_CATALOG.find((item) => item.type === type);
    if (!definition) throw new Error("This widget type is not available.");
    const dashboard = await this.persistence.getDashboard(dashboardId);
    if (!dashboard) throw new Error("The selected dashboard no longer exists.");
    if (!isWorkspaceWidgetAvailableForPage(type, dashboard.pageKind ?? "general")) {
      throw new Error("This block belongs to a different workspace page type.");
    }
    const widgets = await this.persistence.listDashboardWidgets(dashboardId);
    const widget: DashboardWidget = {
      id: createId(), dashboardId, type,
      order: widgets.length,
      configuration: defaultWidgetConfiguration(definition)
    };
    const insertedRows = insertDashboardWidgetRow(widgets, widget, insertAfterId);
    for (const row of insertedRows) await this.persistence.saveDashboardWidget(row);
    const created = insertedRows.find((row) => row.id === widget.id) ?? widget;
    if (trackActivity) await this.activity.record("dashboard", dashboardId, "dashboard.widget-created", { widgetId: widget.id, widgetType: widget.type });
    await this.touchDashboard(dashboardId);
    this.events.emit({ type: "dashboards.changed", dashboardId });
    return created;
  }

  async updateWidget(id: string, configuration: Record<string, unknown>): Promise<DashboardWidget> {
    const dashboards = await this.persistence.listDashboards();
    for (const dashboard of dashboards) {
      const widgets = await this.persistence.listDashboardWidgets(dashboard.id);
      const existing = widgets.find((widget) => widget.id === id);
      if (!existing) continue;
      const merged = normalizeDashboardWidgetConfiguration(existing.type, { ...existing.configuration, ...configuration });
      const updated = { ...existing, configuration: merged };
      await this.persistence.saveDashboardWidget(updated);
      await this.activity.record("dashboard", dashboard.id, "dashboard.widget-updated", { widgetId: updated.id, widgetType: updated.type });
      await this.touchDashboard(dashboard.id);
      this.events.emit({ type: "dashboards.changed", dashboardId: dashboard.id });
      return updated;
    }
    throw new Error("This widget no longer exists.");
  }

  async removeWidget(id: string): Promise<void> {
    const dashboards = await this.persistence.listDashboards();
    for (const dashboard of dashboards) {
      const widgets = await this.persistence.listDashboardWidgets(dashboard.id);
      if (!widgets.some((widget) => widget.id === id)) continue;
      await this.persistence.deleteDashboardWidget(id);
      await this.activity.record("dashboard", dashboard.id, "dashboard.widget-removed", { widgetId: id });
      await this.reorderWidgets(dashboard.id, (await this.persistence.listDashboardWidgets(dashboard.id)).map((item) => item.id));
      return;
    }
  }

  /**
   * Move an existing page widget into a column section without duplicating its source record.
   * The parent is persisted first; the top-level source is removed only after that save succeeds.
   */
  async moveWidgetIntoColumn(sourceWidgetId: string, targetWidgetId: string, columnId: string): Promise<void> {
    const dashboards = await this.persistence.listDashboards();
    for (const dashboard of dashboards) {
      const widgets = await this.persistence.listDashboardWidgets(dashboard.id);
      const source = widgets.find((widget) => widget.id === sourceWidgetId);
      if (!source) continue;
      const target = widgets.find((widget) => widget.id === targetWidgetId);
      if (!target || target.id === source.id) throw new Error("Choose a different column section for this widget.");
      if (target.type !== "columns-block") throw new Error("Widgets can only be moved into a column section.");
      if (source.type === "columns-block" || !isWorkspaceWidgetAvailableForPage(source.type as DashboardWidgetType, dashboard.pageKind ?? "general")) {
        throw new Error("This widget cannot be nested in the current workspace.");
      }
      const columns = normalizeWorkspaceColumns(target.configuration.columns);
      const columnIndex = columns.findIndex((column) => column.id === columnId);
      if (columnIndex < 0) throw new Error("This destination column no longer exists.");
      if (columns[columnIndex].blocks.some((block) => block.id === source.id)) throw new Error("This widget is already in that column.");
      if (columns[columnIndex].blocks.length >= 12) throw new Error("A column can contain up to 12 nested blocks.");

      const sourceConfiguration = normalizeDashboardWidgetConfiguration(source.type, source.configuration);
      const nestedBlock = {
        id: source.id,
        type: source.type,
        title: sourceConfiguration.title,
        body: typeof sourceConfiguration.body === "string" ? sourceConfiguration.body : "",
        tone: typeof sourceConfiguration.tone === "string" ? sourceConfiguration.tone : "info",
        alignment: typeof sourceConfiguration.alignment === "string" ? sourceConfiguration.alignment : "left",
        configuration: sourceConfiguration
      };
      const nextColumns = columns.map((column, index) => index === columnIndex
        ? { ...column, blocks: [...column.blocks, nestedBlock] }
        : column);
      const updatedTarget = {
        ...target,
        configuration: normalizeDashboardWidgetConfiguration("columns-block", { ...target.configuration, columns: nextColumns })
      };

      await this.persistence.saveDashboardWidget(updatedTarget);
      try {
        await this.persistence.deleteDashboardWidget(source.id);
      } catch (cause) {
        await this.persistence.saveDashboardWidget(target);
        throw cause;
      }

      await this.activity.record("dashboard", dashboard.id, "dashboard.widget-moved-into-column", {
        widgetId: source.id, parentWidgetId: target.id, columnId, widgetType: source.type
      });
      const remaining = widgets.filter((widget) => widget.id !== source.id);
      const reordered = reorderDashboardWidgetRows(remaining, remaining.slice().sort((a, b) => a.order - b.order).map((widget) => widget.id));
      for (const row of reordered) {
        const previous = remaining.find((widget) => widget.id === row.id);
        if (previous?.order !== row.order) await this.persistence.saveDashboardWidget(row);
      }
      await this.touchDashboard(dashboard.id);
      this.events.emit({ type: "dashboards.changed", dashboardId: dashboard.id });
      return;
    }
    throw new Error("The widget to move no longer exists.");
  }

  async reorderWidgets(dashboardId: string, orderedIds: string[]): Promise<void> {
    const current = await this.persistence.listDashboardWidgets(dashboardId);
    const ordered = reorderDashboardWidgetRows(current, orderedIds);
    for (const widget of ordered) {
      const previous = current.find((item) => item.id === widget.id);
      if (previous?.order !== widget.order) await this.persistence.saveDashboardWidget(widget);
    }
    await this.touchDashboard(dashboardId);
    this.events.emit({ type: "dashboards.changed", dashboardId });
  }

  private async touchDashboard(id: string): Promise<void> {
    const current = await this.persistence.getDashboard(id);
    if (current) await this.persistence.saveDashboard({ ...current, updatedAt: Date.now() });
  }
}

export function defaultWidgetConfiguration(definition: WidgetDefinition): WidgetConfiguration {
  const configuration: WidgetConfiguration = {
    title: definition.defaultTitle,
    span: definition.defaultSpan,
    height: definition.defaultHeight,
    limit: 6
  };
  if (definition.type === "heading-block") return { ...configuration, body: "Add a short introduction for this section." };
  if (definition.type === "text-block") return { ...configuration, body: "Start writing here..." };
  if (definition.type === "callout-block") return { ...configuration, body: "Add an important note, reminder or idea." };
  if (definition.type === "columns-block") return { ...configuration, columnGap: 12, columns: [{ id: "column-1", blocks: [] }, { id: "column-2", blocks: [] }] };
  return configuration;
}

function structuredCloneSafe<T>(value: T): T {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}


function normalizeWorkspacePageMetadata(metadata: WorkspacePageMetadata): Pick<Dashboard, "pageKind" | "entityRef" | "icon" | "coverImage"> {
  const expectedEntityType = {
    general: null,
    company: "crm-company",
    project: "project",
    team: "project-team",
    person: "crm-contact"
  }[metadata.pageKind];
  if (expectedEntityType === undefined) throw new Error("This workspace page type is not supported.");
  const entityRef = metadata.entityRef ?? null;
  if (expectedEntityType === null && entityRef) throw new Error("General pages cannot be bound to an entity.");
  if (expectedEntityType !== null && (!entityRef || entityRef.type !== expectedEntityType || !entityRef.id.trim())) {
    throw new Error("This workspace page needs a matching native entity reference.");
  }
  const icon = metadata.icon == null ? null : String(metadata.icon).trim().slice(0, 12) || null;
  const coverImage = metadata.coverImage == null ? null : String(metadata.coverImage).trim() || null;
  return { pageKind: metadata.pageKind, entityRef, icon, coverImage };
}
