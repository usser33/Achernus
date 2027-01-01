import test from "node:test";
import assert from "node:assert/strict";
import { getCompanyWorkspaceRecords, getWorkspacePageTemplateWidgets, isWorkspaceWidgetAvailableForPage } from "../src/domain/dashboards/workspace-page-templates.mjs";

test("company and project pages receive purpose-built native block templates", () => {
  assert.deepEqual(getWorkspacePageTemplateWidgets("company"), [
    "company-overview", "company-contacts", "company-deals", "company-projects", "company-activity", "company-notes"
  ]);
  assert.deepEqual(getWorkspacePageTemplateWidgets("project"), ["project-overview", "project-tasks", "upcoming"]);
  assert.deepEqual(getWorkspacePageTemplateWidgets("general"), []);
});

test("entity-specific blocks can only be added to their matching page type", () => {
  assert.equal(isWorkspaceWidgetAvailableForPage("company-contacts", "company"), true);
  assert.equal(isWorkspaceWidgetAvailableForPage("company-contacts", "project"), false);
  assert.equal(isWorkspaceWidgetAvailableForPage("project-tasks", "project"), true);
  assert.equal(isWorkspaceWidgetAvailableForPage("project-tasks", "company"), false);
  assert.equal(isWorkspaceWidgetAvailableForPage("heading-block", "company"), true);
});

test("Company Workspace derives contacts, deals, projects and activity from live CRM relationships", () => {
  const data = {
    companies: [{ id: "co-1", name: "ACME", projectIds: ["p-1"], notes: "Account context" }],
    contacts: [{ id: "c-1", companyId: "co-1" }, { id: "c-2", companyId: "co-2" }],
    deals: [{ id: "d-1", companyId: "co-1" }, { id: "d-2", companyId: null }],
    activities: [{ id: "a-1", companyId: "co-1" }, { id: "a-2", companyId: "co-2" }]
  };
  const projects = [{ id: "p-1", name: "Launch" }, { id: "p-2", name: "Internal" }];
  const result = getCompanyWorkspaceRecords("co-1", data, projects);
  assert.equal(result.company.id, "co-1");
  assert.deepEqual(result.contacts.map((item) => item.id), ["c-1"]);
  assert.deepEqual(result.deals.map((item) => item.id), ["d-1"]);
  assert.deepEqual(result.projects.map((item) => item.id), ["p-1"]);
  assert.deepEqual(result.activities.map((item) => item.id), ["a-1"]);
});

test("missing company relationships return stable empty collections", () => {
  const result = getCompanyWorkspaceRecords("missing", { companies: [], contacts: [], deals: [], activities: [] });
  assert.deepEqual(result, { company: null, contacts: [], deals: [], projects: [], activities: [] });
});
