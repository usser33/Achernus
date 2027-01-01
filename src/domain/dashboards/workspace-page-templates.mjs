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
  team: Object.freeze(["team-overview", "team-members", "team-capacity"]),
  person: Object.freeze(["person-overview", "person-projects", "person-work", "person-activity"])
});

const COMPANY_WIDGETS = new Set(TEMPLATE_WIDGETS.company);
const PROJECT_WIDGETS = new Set(TEMPLATE_WIDGETS.project);
const TEAM_WIDGETS = new Set(TEMPLATE_WIDGETS.team);
const PERSON_WIDGETS = new Set(TEMPLATE_WIDGETS.person);

export function getWorkspacePageTemplateWidgets(pageKind) {
  return [...(TEMPLATE_WIDGETS[pageKind] ?? TEMPLATE_WIDGETS.general)];
}

export function isWorkspaceWidgetAvailableForPage(widgetType, pageKind) {
  if (COMPANY_WIDGETS.has(widgetType)) return pageKind === "company";
  if (PROJECT_WIDGETS.has(widgetType)) return pageKind === "project";
  if (TEAM_WIDGETS.has(widgetType)) return pageKind === "team";
  if (PERSON_WIDGETS.has(widgetType)) return pageKind === "person";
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
