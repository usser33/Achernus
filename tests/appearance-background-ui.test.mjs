import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
const appearance = await readFile(new URL("../src/app/AppearanceView.tsx", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
const layout = await readFile(new URL("../src/styles/layout.css", import.meta.url), "utf8");

test("custom workspace background is rendered as a non-interactive global layer behind Achernus", () => {
  assert.match(app, /className="tw-custom-background"/);
  assert.match(app, /opacity: appearanceDraft\.backgroundImageOpacity \/ 100/);
  assert.match(layout, /\.tw-custom-background\s*\{[^}]*position:\s*absolute[^}]*pointer-events:\s*none/s);
  assert.match(layout, /\.tw-sidebar, \.tw-main\s*\{[^}]*z-index:\s*1/s);
});

test("Global Appearance provides image upload, removal, preview and opacity controls", () => {
  assert.match(appearance, /accept="image\/png,image\/jpeg,image\/webp"/);
  assert.match(appearance, /type="range" min="0" max="100"/);
  assert.match(appearance, /Remove image/);
  assert.match(appearance, /LIVE BACKGROUND PREVIEW/);
  assert.match(appearance, /Save appearance to keep the selected image and opacity/);
});

test("background uploads validate image type and size and store only inside plugin assets", () => {
  assert.match(main, /file\.size > 12 \* 1024 \* 1024/);
  assert.match(main, /image\/png/);
  assert.match(main, /image\/jpeg/);
  assert.match(main, /image\/webp/);
  assert.match(main, /assets\/\$\{safeName\}/);
  assert.match(main, /adapter\.writeBinary\(fullPath/);
});
