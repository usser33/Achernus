import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const [app, view, main, cssBuild, graphService] = await Promise.all([
  readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/app/ObjectGraphView.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/main.ts", import.meta.url), "utf8"),
  readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8"),
  readFile(new URL("../src/domain/object-graph/ObjectGraphService.ts", import.meta.url), "utf8")
]);

test("Qubit Graph is reachable from navigation and starts disabled", () => {
  assert.match(app, /id: "object-graph", label: "Qubit Graph"/);
  assert.match(app, /activeModule === "object-graph"/);
  assert.match(main, /normalizeObjectGraphSettings\(savedPluginData\?\.objectGraphSettings\)/);
  assert.match(main, /objectGraphSettings: normalized/);
  assert.match(view, /if \(!settings\.enabled\)/);
  assert.match(view, /updateSettings\(\{ enabled: false \}\)/);
});

test("Vault is never indexed by the native-only graph stage", () => {
  assert.match(view, /Vault Graph is not indexed/);
  assert.match(view, /service\.buildNativeGraph/);
  assert.match(graphService, /buildNativeObjectGraph/);
  assert.doesNotMatch(graphService, /getMarkdownFiles|vault\.getFiles|cachedRead/);
  assert.match(cssBuild, /src\/styles\/object-graph\.css/);
});
