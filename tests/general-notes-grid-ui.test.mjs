import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("General Notes Grid View gives note titles a dedicated wrapping and clamp style", async () => {
  const [view, css] = await Promise.all([
    read("../src/app/GeneralNotesView.tsx"),
    read("../src/styles/general-notes.css")
  ]);

  assert.match(view, /<strong className="tw-general-note-title">\{note\.title\}<\/strong>/);
  const titleRule = css.match(/\.tw-root \.tw-general-notes-grid:not\(\.is-list\) \.tw-general-note-card > \.tw-general-note-open > \.tw-general-note-title\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.ok(titleRule, "Grid note titles must have a dedicated CSS rule");
  assert.match(titleRule, /width:\s*100%/);
  assert.match(titleRule, /min-width:\s*0/);
  assert.match(titleRule, /white-space:\s*normal/);
  assert.match(titleRule, /word-break:\s*normal/);
  assert.match(titleRule, /overflow-wrap:\s*break-word/);
  assert.match(titleRule, /-webkit-line-clamp:\s*3/);
});

test("General Notes title wrapping fix is not scoped to List View", async () => {
  const css = await read("../src/styles/general-notes.css");
  const titleRule = css.match(/\.tw-root \.tw-general-notes-grid:not\(\.is-list\) \.tw-general-note-card > \.tw-general-note-open > \.tw-general-note-title\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.ok(titleRule);
  assert.doesNotMatch(titleRule, /white-space:\s*nowrap/);
  assert.match(css, /\.tw-general-notes-grid\.is-list \.tw-general-note-open/);
  assert.match(css, /\.tw-general-note-open > strong\s*\{[^}]*-webkit-line-clamp:\s*2/s);
});
