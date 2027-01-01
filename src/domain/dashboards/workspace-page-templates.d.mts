export type WorkspacePageTemplateKind = "general" | "company" | "project" | "team" | "person";
export type WorkspaceTemplateWidgetType =
  | "project-overview" | "project-tasks"
  | "company-overview" | "company-contacts" | "company-deals"
  | "company-projects" | "company-activity" | "company-notes";
export interface CompanyWorkspaceCollections {
  company: import("../../core/models/entities").CrmCompany | null;
  contacts: import("../../core/models/entities").CrmContact[];
  deals: import("../../core/models/entities").CrmDeal[];
  projects: import("../../core/models/entities").Project[];
  activities: import("../../core/models/entities").CrmActivity[];
}
export function getWorkspacePageTemplateWidgets(pageKind: WorkspacePageTemplateKind): WorkspaceTemplateWidgetType[];
export function isWorkspaceWidgetAvailableForPage(widgetType: string, pageKind: WorkspacePageTemplateKind): boolean;
export function getCompanyWorkspaceRecords(companyId: string, crmData: import("../../core/models/entities").CrmWorkspaceData, projects?: import("../../core/models/entities").Project[]): CompanyWorkspaceCollections;
