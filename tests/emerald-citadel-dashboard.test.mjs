import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../src/styles/skins/emerald-citadel-dashboard.css", import.meta.url), "utf8");
const build = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");
const overview = await readFile(new URL("../src/app/OverviewView.tsx", import.meta.url), "utf8");
const frame = await readFile(new URL("../assets/skins/emerald-citadel/bronze-frame-9slice.svg", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
const host = await readFile(new URL("../src/platform/obsidian/TaskWorkspaceView.tsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");

test("Emerald Citadel Dashboard styles are isolated to the active skin", () => {
  const selectorLines = css.split("\n").map((line) => line.trim()).filter((line) => line.startsWith(".tw-root"));
  assert.ok(selectorLines.length > 80, "expected substantial scoped Dashboard styling");
  assert.ok(selectorLines.every((line) => line.startsWith('.tw-root[data-skin="emerald-citadel"]')));
});

test("Welcome and project hero consume the embedded fortress panorama", () => {
  assert.match(css, /\.tw-welcome-panel[\s\S]*?var\(--ec-panorama-image, none\)/);
  assert.match(css, /\.tw-project-hero:not\(\.has-cover\)[\s\S]*?var\(--ec-panorama-image, none\)/);
  assert.match(overview, /className="tw-welcome-panel"/);
  assert.match(overview, /className=\{`tw-project-hero/);
  assert.match(main, /import emeraldCitadelPanoramaUrl from "\.\.\/assets\/skins\/emerald-citadel\/fortress-panorama\.webp"/);
  assert.match(host, /emeraldCitadelPanoramaUrl=\{this\.emeraldCitadelPanoramaUrl\}/);
  assert.match(app, /"--ec-panorama-image": `url\(\$\{JSON\.stringify\(emeraldCitadelPanoramaUrl\)\}\)`/);
});

test("primary Dashboard panels use the embedded scalable gothic 9-slice frame", () => {
  assert.match(css, /border-image-source:\s*var\(--ec-frame-image, none\)/);
  assert.match(css, /border-image-slice:\s*48 fill/);
  assert.match(css, /border-image-width:\s*16px/);
  assert.match(css, /\.tw-prime-project-panel[\s\S]*?\.tw-quick-actions-panel[\s\S]*?\.tw-task-status-panel[\s\S]*?\.tw-aura-card/);
  assert.match(frame, /width="128" height="128" viewBox="0 0 128 128"/);
  assert.match(frame, /id="corner"/);
  assert.match(frame, /acantus|heraldic|rivets|gothic/i);
  assert.match(main, /import emeraldCitadelFrameUrl from "\.\.\/assets\/skins\/emerald-citadel\/bronze-frame-9slice\.svg"/);
  assert.match(host, /emeraldCitadelFrameUrl=\{this\.emeraldCitadelFrameUrl\}/);
  assert.match(app, /"--ec-frame-image": `url\(\$\{JSON\.stringify\(emeraldCitadelFrameUrl\)\}\)`/);
});

test("the standalone CSS build includes the stage-two Dashboard layer after the base skin", () => {
  assert.match(build, /src\/styles\/skins\/emerald-citadel\.css/);
  assert.match(build, /src\/styles\/skins\/emerald-citadel-dashboard\.css/);
  assert.ok(build.indexOf("src/styles/skins/emerald-citadel.css") < build.indexOf("src/styles/skins/emerald-citadel-dashboard.css"));
});
