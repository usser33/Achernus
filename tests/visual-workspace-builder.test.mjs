import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getWorkspacePageTemplateWidgets, isWorkspaceWidgetAvailableForPage } from "../src/domain/dashboards/workspace-page-templates.mjs";
import { normalizeDashboardWidgetConfiguration } from "../src/domain/dashboards/dashboard-layout.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Team and Person templates use dedicated native blocks and remain type-scoped", () => {
  assert.deepEqual(getWorkspacePageTemplateWidgets("team"), ["team-overview", "team-members", "team-capacity"]);
  assert.deepEqual(getWorkspacePageTemplateWidgets("person"), ["person-overview", "person-projects", "person-work", "person-activity"]);
  assert.equal(isWorkspaceWidgetAvailableForPage("team-members", "team"), true);
  assert.equal(isWorkspaceWidgetAvailableForPage("team-members", "person"), false);
  assert.equal(isWorkspaceWidgetAvailableForPage("person-work", "person"), true);
  assert.equal(isWorkspaceWidgetAvailableForPage("person-work", "team"), false);
});

test("Builder exposes saved column presets and an advanced block configuration surface", async () => {
  const studio = await read("../src/app/WorkspaceStudio.tsx");
  const model = await read("../src/core/models/entities.ts");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(model, /WorkspaceLayoutMode = "freeform" \| "single" \| "two-column" \| "three-column"/);
  assert.match(studio, /WorkspaceLayoutPicker/);
  assert.match(studio, /CANVAS COMPOSITION/);
  assert.match(studio, /BLOCK CONFIGURATION/);
  assert.match(studio, /Maximum items/);
  assert.match(studio, /Callout tone/);
  assert.match(css, /layout-two-column/);
  assert.match(css, /tw-studio-widget-config/);
});

test("Team workspaces project existing ProjectTeamMember records and Person pages project CRM contacts", async () => {
  const studio = await read("../src/app/WorkspaceStudio.tsx");
  const templates = await read("../src/domain/dashboards/workspace-page-templates.mjs");
  assert.match(studio, /projectWorkspaceService\.load\(projectId\)/);
  assert.match(studio, /projectWorkspaceData\?\.teamMembers/);
  assert.match(studio, /crmData\.contacts\.find/);
  assert.match(studio, /person\.linkedTaskIds/);
  assert.match(templates, /"team-overview", "team-members", "team-capacity"/);
  assert.match(templates, /"person-overview", "person-projects", "person-work", "person-activity"/);
});

test("configuration retains safe styling options and clamps legacy layout values", () => {
  const callout = normalizeDashboardWidgetConfiguration("callout-block", { title: "  Priority note  ", span: 99, height: "giant", limit: 0, tone: "warning" });
  assert.equal(callout.title, "Priority note");
  assert.equal(callout.span, 6);
  assert.equal(callout.height, "compact");
  assert.equal(callout.limit, 1);
  assert.equal(callout.tone, "warning");
  const heading = normalizeDashboardWidgetConfiguration("heading-block", { alignment: "center" });
  assert.equal(heading.alignment, "center");
});
