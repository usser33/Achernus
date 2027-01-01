const TEMPLATE_WIDGETS = Object.freeze({
  general: Object.freeze([]),
  company: Object.freeze([
    "company-overview",
    "company-contacts",
    "company-deals",
    "company-projects",
    "company-activity",
    "company-notes"
  ]),
  project: Object.freeze(["project-overview", "project-tasks", "upcoming"]),
  team: Object.freeze([]),
  person: Object.freeze([])
});

const COMPANY_WIDGETS = new Set(TEMPLATE_WIDGETS.company);
const PROJECT_WIDGETS = new Set(TEMPLATE_WIDGETS.project);

export function getWorkspacePageTemplateWidgets(pageKind) {
  return [...(TEMPLATE_WIDGETS[pageKind] ?? TEMPLATE_WIDGETS.general)];
}

export function isWorkspaceWidgetAvailableForPage(widgetType, pageKind) {
  if (COMPANY_WIDGETS.has(widgetType)) return pageKind === "company";
  if (PROJECT_WIDGETS.has(widgetType)) return pageKind === "project";
  return true;
}

/** Select live CRM records through the company relationship; no record copies are created. */
export function getCompanyWorkspaceRecords(companyId, crmData, projects = []) {
  const company = crmData.companies.find((item) => item.id === companyId) ?? null;
  if (!company) return { company: null, contacts: [], deals: [], projects: [], activities: [] };
  const projectIds = new Set(company.projectIds ?? []);
  return {
    company,
    contacts: crmData.contacts.filter((item) => item.companyId === companyId),
    deals: crmData.deals.filter((item) => item.companyId === companyId),
    projects: projects.filter((item) => projectIds.has(item.id)),
    activities: crmData.activities.filter((item) => item.companyId === companyId)
  };
}
