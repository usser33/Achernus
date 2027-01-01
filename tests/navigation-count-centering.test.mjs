import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/app/TaskWorkspaceApp.tsx", import.meta.url), "utf8");
const layout = await readFile(new URL("../src/styles/layout.css", import.meta.url), "utf8");
const responsive = await readFile(new URL("../src/styles/components.css", import.meta.url), "utf8");

test("Inbox and Projects keep their icon-label group centered independently of their count badge", () => {
  assert.match(app, /item\.id === "inbox" \|\| item\.id === "projects" \? "has-trailing-count"/);
  assert.match(app, /className="tw-nav-item-content"[\s\S]*?className="tw-nav-glyph"[\s\S]*?className="tw-nav-label"/);
  assert.match(layout, /\.tw-nav-item\.has-trailing-count \.tw-nav-item-content \{ margin-inline: auto; justify-content: center; \}/);
  assert.match(layout, /\.tw-nav-count \{ position: absolute; top: 50%; right: 10px;/);
});

test("compact responsive navigation keeps the glyph visible and hides only labels and count badges", () => {
  assert.match(responsive, /\.tw-nav-item-content > \.tw-nav-label/);
  assert.ok(responsive.includes(".tw-sidebar .tw-nav-count"));
});


test("Achernus Browser is the final item in the Workspace navigation section", () => {
  const navigation = app.match(/const NAV_ITEMS:[\s\S]*?= \[([\s\S]*?)\n\];/);
  assert.ok(navigation, "navigation registry should exist");
  const workspaceItems = [...navigation[1].matchAll(/\{ id: "([^"]+)", label: "[^"]+", glyph: "[^"]+", section: "WORKSPACE" \}/g)]
    .map((match) => match[1]);
  assert.equal(workspaceItems.at(-1), "pages");
  assert.ok(workspaceItems.indexOf("pages") > workspaceItems.indexOf("boards"));
});
