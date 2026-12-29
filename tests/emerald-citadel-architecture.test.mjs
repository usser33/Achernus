import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../src/styles/skins/emerald-citadel-architecture.css", import.meta.url), "utf8");
const build = await readFile(new URL("../scripts/build-css.mjs", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.ts", import.meta.url), "utf8");
const host = await readFile(new URL("../src/platform/obsidian/TaskWorkspaceView.tsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
const pillar = await readFile(new URL("../assets/skins/emerald-citadel/sidebar-pilaster.svg", import.meta.url), "utf8");
const lantern = await readFile(new URL("../assets/skins/emerald-citadel/emerald-lantern.svg", import.meta.url), "utf8");
const frame = await readFile(new URL("../assets/skins/emerald-citadel/bronze-frame-9slice.svg", import.meta.url), "utf8");

 test("the architecture stylesheet is built after the base and Dashboard skin", () => {
  assert.match(build, /src\/styles\/skins\/emerald-citadel-architecture\.css/);
  assert.ok(build.indexOf("src/styles/skins/emerald-citadel-dashboard.css") < build.indexOf("src/styles/skins/emerald-citadel-architecture.css"));
});

test("pilaster and lantern SVGs are embedded in main.js and passed to the React root", async () => {
  const esbuild = await readFile(new URL("../esbuild.config.mjs", import.meta.url), "utf8");
  const declarations = await readFile(new URL("../src/types/static-assets.d.ts", import.meta.url), "utf8");
  assert.match(main, /import emeraldCitadelPillarUrl from "\.\.\/assets\/skins\/emerald-citadel\/sidebar-pilaster\.svg"/);
  assert.match(main, /import emeraldCitadelLanternUrl from "\.\.\/assets\/skins\/emerald-citadel\/emerald-lantern\.svg"/);
  assert.match(esbuild, /"\.svg": "dataurl"/);
  assert.match(declarations, /declare module "\*\.svg"/);
  assert.match(host, /emeraldCitadelPillarUrl=\{this\.emeraldCitadelPillarUrl\}/);
  assert.match(host, /emeraldCitadelLanternUrl=\{this\.emeraldCitadelLanternUrl\}/);
  assert.match(app, /"--ec-pillar-image": `url\(\$\{JSON\.stringify\(emeraldCitadelPillarUrl\)\}\)`/);
  assert.match(app, /"--ec-lantern-image": `url\(\$\{JSON\.stringify\(emeraldCitadelLanternUrl\)\}\)`/);
});

test("the Gothic navigation columns are isolated to Emerald Citadel and leave controls interactive", () => {
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-sidebar::before/);
  assert.match(css, /\.tw-root\[data-skin="emerald-citadel"\] \.tw-sidebar::after/);
  assert.match(css, /background-image: var\(--ec-pillar-image, none\)/);
  assert.match(css, /pointer-events: none/);
  assert.match(css, /\.tw-sidebar\.is-compact::before/);
});

test("Emerald lanterns decorate the workspace edges without intercepting clicks", () => {
  assert.match(css, /\.tw-main::before/);
  assert.match(css, /\.tw-main::after/);
  assert.match(css, /var\(--ec-lantern-image, none\)/);
  assert.match(css, /\.tw-main::before[\s\S]*?pointer-events: none/);
  assert.match(lantern, /linearGradient id="brass"/);
  assert.match(lantern, /radialGradient id="flame"/);
  assert.match(lantern, /filter id="glow"/);
});

test("the ornamental pilaster and 9-slice frame contain original Gothic construction details", () => {
  assert.match(pillar, /viewBox="0 0 72 1200"/);
  assert.match(pillar, /pointed arch|Upper capital/i);
  assert.match(pillar, /url\(#gem\)/);
  assert.match(frame, /id="corner"/);
  assert.match(frame, /Heraldic emerald escutcheon/);
  assert.match(frame, /Acanthus|Gothic leaf/i);
});

test("stage-four decoration strengthens panels and telemetry while honoring reduced motion", () => {
  assert.match(css, /\.tw-prime-project-panel[\s\S]*?border-image-width: 18px/);
  assert.match(css, /\.tw-prime-stat-card[\s\S]*?border-image-source: var\(--ec-frame-image, none\)/);
  assert.match(css, /\.tw-telemetry-dock[\s\S]*?border-image-source: var\(--ec-frame-image, none\)/);
  assert.match(css, /@media \(max-width: 840px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

// Ensure every root-level selector in this skin file is explicitly scoped.
test("all top-level skin selectors remain scoped to Emerald Citadel", () => {
  const selectors = css.split("\n").map((line) => line.trim()).filter((line) => line.startsWith(".tw-root"));
  assert.ok(selectors.length > 45);
  assert.ok(selectors.every((line) => line.startsWith('.tw-root[data-skin="emerald-citadel"]')));
});
