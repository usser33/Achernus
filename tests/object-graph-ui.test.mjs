import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const [app, view, main, cssBuild, graphService, vaultService, vaultIndex, projectDashboard, crmView] = await Promise.all([
  readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/main.ts", import.meta.url), "utf8"),
  readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/ObjectGraphService.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/VaultGraphService.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/vault-graph-index.mjs", import.meta.url), "utf8"),
  readFile(new URL("../src/app/ProjectDashboard.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/app/CrmView.tsx", import.meta.url), "utf8")
]);

test("Qubit Graph is reachable from navigation and starts disabled", () => {
  assert.match(app, /id: "object-graph", label: "Qubit Graph"/);
  assert.match(app, /activeModule === "object-graph"/);
  assert.match(main, /normalizeObjectGraphSettings\(savedPluginData\?\.objectGraphSettings\)/);
  assert.match(main, /objectGraphSettings: normalized/);
  assert.match(view, /if \(!settings\.enabled\)/);
  assert.ok(view.includes("Open source object"));
  assert.ok(view.includes("onOpenNode(selectedNode)"));
  assert.ok(view.includes("getObjectGraphConnections(combinedSnapshot, selectedNodeId)"));
  assert.ok(view.includes("CONNECTED OBJECTS"));
  assert.ok(view.includes("Project goals"));
  assert.ok(view.includes("Milestones"));
  assert.ok(view.includes("CRM contacts"));
  assert.ok(view.includes("CRM companies"));
  assert.ok(view.includes("Opportunities"));
  assert.ok(view.includes("CRM activities"));
  assert.ok(view.includes("selectedConnections.map"));
  assert.ok(view.includes("getObjectGraphLabelNodeIds(visibleNodes, selectedNodeId)"));
  assert.ok(view.includes("visibleLabelNodeIds.has(node.id)"));
  assert.ok(app.includes("onOpenNode={openGraphNode}"));
  assert.ok(app.includes("onOpenWritingFile(node.recordId)"));
  assert.ok(app.includes("initialGoalId={graphFocusGoalId}"));
  assert.ok(app.includes("initialHabitId={graphFocusHabitId}"));
  assert.ok(app.includes("initialBoardId={graphFocusBoardId}"));
  assert.ok(app.includes("initialProjectGoalId={graphFocusProjectGoalId}"));
  assert.ok(app.includes("initialMilestoneId={graphFocusMilestoneId}"));
  assert.ok(app.includes('node.type === "project-goal" || node.type === "milestone"'));
  assert.ok(projectDashboard.includes("setEditingGoal(target)"));
  assert.ok(projectDashboard.includes("setEditingMilestone(target)"));
  assert.ok(app.includes("node.type === \"crm-contact\""));
  assert.ok(app.includes("initialObject={graphFocusCrmObject}"));
  assert.ok(crmView.includes("setEditor({ type: \"contact\", record })"));
  assert.ok(crmView.includes("setEditor({ type: \"company\", record })"));
  assert.ok(crmView.includes("setEditor({ type: \"deal\", record })"));
  assert.ok(crmView.includes("setTab(\"activities\")"));
  assert.match(view, /updateSettings\(\{ enabled: false, vaultEnabled: false \}\)/);
});

test("Vault Graph needs its own explicit scope, enable action and manual scan", () => {
  assert.match(view, /Choose an index scope/);
  assert.match(view, /Enable Vault Graph for this scope/);
  assert.match(view, /Start Vault Indexing/);
  assert.match(view, /Cancel indexing/);
  assert.match(view, /settings\.vaultFolders/);
  assert.match(vaultIndex, /getMarkdownFiles\(\)/);
  assert.match(vaultIndex, /signal\?\.aborted/);
  assert.match(vaultIndex, /batchSize/);
  assert.doesNotMatch(vaultIndex, /cachedRead\(|vault\.read\(|vault\.modify\(|processFrontMatter/);
  assert.doesNotMatch(vaultService, /cachedRead\(|vault\.read\(|vault\.modify\(|processFrontMatter/);
  assert.doesNotMatch(graphService, /getMarkdownFiles|vault\.getFiles|cachedRead/);
  assert.match(graphService, /listAllTaskTags\(\)/);
  assert.match(graphService, /listProjectGoals\(\)/);
  assert.match(graphService, /listProjectMilestones\(\)/);
  assert.match(graphService, /listCrmContacts\(\)/);
  assert.match(graphService, /listCrmCompanies\(\)/);
  assert.match(graphService, /listCrmDeals\(\)/);
  assert.match(graphService, /listCrmActivities\(\)/);
  assert.match(graphService, /taskTags/);
  assert.match(cssBuild, /src\/styles\/object-graph\.css/);
});

test("Qubit Graph can switch between the original Classic renderer and Cluster islands", () => {
  assert.match(view, /value={settings\.appearance}/);
  assert.match(view, /option value="cluster">Cluster islands/);
  assert.match(view, /option value="classic">Classic network/);
  assert.match(view, /layoutClassicGraphNodes\(visibleNodes, 1000, 800\)/);
  assert.match(view, /if \(!isClusterAppearance\)/);
  assert.match(view, /return <line key={edge\.id}/);
  assert.match(view, /isClusterAppearance && clusters\.map/);
});

test("Qubit Graph does not fall through to the reserved-module placeholder", () => {
  const placeholderGuardStart = app.indexOf("!( [");
  assert.notEqual(placeholderGuardStart, -1, "The module placeholder guard should remain explicit.");
  const placeholderGuardEnd = app.indexOf("&& <ModulePlaceholder", placeholderGuardStart);
  assert.ok(placeholderGuardEnd > placeholderGuardStart, "The fallback placeholder should follow its module guard.");
  assert.ok(app.slice(placeholderGuardStart, placeholderGuardEnd).includes('"object-graph"'));
});
