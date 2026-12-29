import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
const view = await readFile(new URL("../src/app/EntropyGardenView.tsx", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles/entropy-garden.css", import.meta.url), "utf8");
const build = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");
const launcher = await readFile(new URL("../src/app/QuickLauncher.tsx", import.meta.url), "utf8");

test("Entropy Garden is a first-class workspace tab and only mounts when selected", () => {
  assert.match(app, /id: "entropy-garden", label: "Entropy Garden"/);
  assert.match(app, /activeModule === "entropy-garden" && <EntropyGardenView \/>/);
  assert.match(view, /export function EntropyGardenView/);
  assert.match(view, /Array\.from\(\{ length: 32 \}/);
  assert.match(launcher, /id: "entropy-garden", title: "Open Entropy Garden"/);
});

test("Entropy Garden motion pauses when the app document is hidden and supports reduced motion", () => {
  assert.match(view, /document\.addEventListener\("visibilitychange"/);
  assert.match(view, /is-motion-paused/);
  assert.match(styles, /\.tw-entropy-garden\.is-motion-paused \.tw-entropy-blob \{ animation-play-state: paused/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test("Entropy Garden stylesheet is included in the standalone production CSS", () => {
  assert.match(build, /src\/styles\/entropy-garden\.css/);
  assert.match(styles, /@keyframes eg-blob-rise/);
  assert.match(styles, /@keyframes eg-blob-swell/);
  assert.match(view, /tw-entropy-wax-field/);
  assert.match(styles, /filter: blur\(3px\) contrast\(1\.55\)/);
  assert.match(styles, /34px/);
  assert.match(styles, /-31px/);
  assert.match(styles, /animation-duration: calc\(var\(--eg-duration\) \* 2\.8\)/);
});
