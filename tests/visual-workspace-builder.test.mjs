import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getWorkspacePageTemplateWidgets, isWorkspaceWidgetAvailableForPage } from "../src/domain/dashboards/workspace-page-templates.mjs";
import { insertDashboardWidgetRow, normalizeDashboardWidgetConfiguration, normalizeWorkspaceColumns } from "../src/domain/dashboards/dashboard-layout.mjs";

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

test("columns blocks keep two or three safe nested columns and discard unsupported child widgets", () => {
  const columns = normalizeWorkspaceColumns([
    { id: "left", blocks: [{ id: "a", type: "heading-block", title: " Summary ", body: "Intro" }, { id: "b", type: "project-overview", title: "Unsafe" }] },
    { id: "right", blocks: [{ id: "c", type: "callout-block", body: "Watch this", tone: "warning" }] },
    { id: "third", blocks: [] },
    { id: "ignored", blocks: [] }
  ]);
  assert.equal(columns.length, 3);
  assert.equal(columns[0].blocks.length, 1);
  assert.equal(columns[0].blocks[0].title, "Summary");
  assert.equal(columns[1].blocks[0].tone, "warning");
  assert.equal(normalizeWorkspaceColumns([]).length, 2);
  const config = normalizeDashboardWidgetConfiguration("columns-block", { columnGap: 100, columns: [{ blocks: [] }] });
  assert.equal(config.columns.length, 2);
  assert.equal(config.columnGap, 32);
});

test("inserting a block after a section keeps a contiguous visual order", () => {
  const rows = [{ id: "a", order: 0 }, { id: "b", order: 1 }, { id: "c", order: 2 }];
  const inserted = insertDashboardWidgetRow(rows, { id: "x", order: 3 }, "a");
  assert.deepEqual(inserted.map((row) => [row.id, row.order]), [["a",0],["x",1],["b",2],["c",3]]);
  const appended = insertDashboardWidgetRow(rows, { id: "z", order: 3 }, null);
  assert.deepEqual(appended.map((row) => row.id), ["a","b","c","z"]);
});

test("reusable templates are metadata records, separate from live native page bindings", async () => {
  const service = await read("../src/domain/dashboards/DashboardService.ts");
  const model = await read("../src/core/models/entities.ts");
  assert.match(model, /isTemplate\?: boolean/);
  assert.match(model, /templatePageKind\?: WorkspacePageKind/);
  assert.match(service, /async createWorkspaceTemplate/);
  assert.match(service, /async applyWorkspaceTemplate/);
  assert.match(service, /templatePageKind/);
});

test("Visual editing exposes insert-after controls and a nested columns block editor", async () => {
  const studio = await read("../src/app/WorkspaceStudio.tsx");
  const service = await read("../src/domain/dashboards/DashboardService.ts");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(studio, /InsertBlockControl catalog=/);
  assert.match(studio, /Add block here/);
  assert.match(studio, /function ColumnsBlockContent/);
  assert.match(studio, /Add nested block/);
  assert.match(studio, /type="range"/);
  assert.match(service, /insertAfterId\?: string \| null/);
  assert.match(css, /tw-studio-widget-shell/);
  assert.match(css, /tw-workspace-columns-grid/);
});

test("nested columns can render native live widgets and receive existing cards by drag and drop", async () => {
  const studio = await read("../src/app/WorkspaceStudio.tsx");
  const service = await read("../src/domain/dashboards/DashboardService.ts");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(studio, /onMoveWidgetIntoColumn/);
  assert.match(studio, /Drag an existing widget here/);
  assert.match(studio, /NestedWorkspaceNativeWidgetCard/);
  assert.match(service, /async moveWidgetIntoColumn/);
  assert.match(service, /dashboard\\.widget-moved-into-column/);
  assert.match(css, /tw-workspace-column\\.is-drop-target/);
});

test("nested column content is bounded to safe editorial block types plus approved live widgets", () => {
  const columns = normalizeWorkspaceColumns([
    { id: "one", blocks: [{ id: "h", type: "heading-block", title: " Heading ", body: "Intro", alignment: "center" }, { id: "bad", type: "company-overview" }] },
    { id: "two", blocks: [{ id: "c", type: "callout-block", title: "Risk", body: "Review", tone: "critical" }] }
  ]);
  assert.equal(columns.length, 2);
  assert.equal(columns[0].blocks.length, 1);
  assert.equal(columns[0].blocks[0].title, "Heading");
  assert.equal(columns[0].blocks[0].alignment, "center");
  assert.equal(columns[1].blocks[0].tone, "critical");
  const native = normalizeWorkspaceColumns([
    { id: "one", blocks: [{ id: "live", type: "team-capacity", title: "Capacity", configuration: { title: "Capacity", limit: 15 } }, { id: "recursive", type: "columns-block" }] },
    { id: "two", blocks: [] }
  ]);
  assert.equal(native[0].blocks.length, 1);
  assert.equal(native[0].blocks[0].configuration.limit, 15);
});

test("reusable template actions require confirmation before replacing page composition", async () => {
  const studio = await read("../src/app/WorkspaceStudio.tsx");
  const service = await read("../src/domain/dashboards/DashboardService.ts");
  assert.match(studio, /Applying a composition to this page|This replaces the page's current blocks and layout/);
  assert.match(studio, /Replace page layout/);
  assert.match(service, /async listWorkspaceTemplates/);
  assert.match(service, /async createWorkspaceTemplate/);
  assert.match(service, /async applyWorkspaceTemplate/);
});
