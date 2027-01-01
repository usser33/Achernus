import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const [app, view, main, cssBuild, graphService, vaultService, vaultIndex] = await Promise.all([
  readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/main.ts", import.meta.url), "utf8"),
  readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/ObjectGraphService.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/VaultGraphService.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/vault-graph-index.mjs", import.meta.url), "utf8")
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
  assert.ok(view.includes("selectedConnections.map"));
  assert.ok(app.includes("onOpenNode={openGraphNode}"));
  assert.ok(app.includes("onOpenWritingFile(node.recordId)"));
  assert.ok(app.includes("initialGoalId={graphFocusGoalId}"));
  assert.ok(app.includes("initialHabitId={graphFocusHabitId}"));
  assert.ok(app.includes("initialBoardId={graphFocusBoardId}"));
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
  assert.match(graphService, /taskTags/);
  assert.match(cssBuild, /src\/styles\/object-graph\.css/);
});
