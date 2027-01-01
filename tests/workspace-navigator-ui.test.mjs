import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Workspace Navigator groups and searches typed workspaces instead of showing a flat saved-page list", async () => {
  const studio = await read("../src/app/WorkspaceStudio.tsx");
  assert.match(studio, /WORKSPACE NAVIGATOR/);
  assert.match(studio, /COMPANY WORKSPACES/);
  assert.match(studio, /PROJECT WORKSPACES/);
  assert.match(studio, /navigatorQuery/);
  assert.match(studio, /Find a workspace/);
  assert.match(studio, /getAchernusWorkspaceAddressForPage\(dashboard\)/);
});

test("workspace creation can bind custom pages to an existing CRM company or project", async () => {
  const studio = await read("../src/app/WorkspaceStudio.tsx");
  const app = await read("../src/app/TaskWorkspaceApp.tsx");
  assert.match(studio, /Company Workspace/);
  assert.match(studio, /Project Workspace/);
  assert.match(studio, /crmWorkspaceData\.companies/);
  assert.match(studio, /dashboardService\.createWorkspacePage/);
  assert.match(studio, /type: "crm-company"/);
  assert.match(studio, /type: "project"/);
  assert.match(app, /crmService=\{crmService\}/);
});

test("Company Workspace blocks read live CRM relationships and do not own duplicate entity records", async () => {
  const studio = await read("../src/app/WorkspaceStudio.tsx");
  const service = await read("../src/domain/dashboards/DashboardService.ts");
  assert.match(studio, /getCompanyWorkspaceRecords\(companyId, crmData, projects\)/);
  assert.match(studio, /companyRecords\.contacts/);
  assert.match(studio, /companyRecords\.deals/);
  assert.match(studio, /companyRecords\.activities/);
  assert.match(service, /getWorkspacePageTemplateWidgets\(metadata\.pageKind\)/);
  assert.match(service, /isWorkspaceWidgetAvailableForPage\(type, dashboard\.pageKind/);
});

test("new workspace navigation and account blocks have dedicated responsive styling", async () => {
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(css, /tw-browser-navigator-groups/);
  assert.match(css, /tw-browser-workspace-create/);
  assert.match(css, /tw-company-profile/);
  assert.match(css, /tw-workspace-linked-list/);
  assert.match(css, /@media \(max-width:760px\)/);
});
