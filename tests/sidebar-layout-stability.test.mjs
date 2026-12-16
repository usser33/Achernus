import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../src/styles/layout.css", import.meta.url), "utf8");

test("the standard sidebar footer stays anchored while navigation scrolls independently", () => {
  const standardRoot = css.match(/\.tw-root:not\(\[data-skin="emerald-citadel"\]\)\s*\{([^}]*)\}/);
  const standardSidebar = css.match(/\.tw-root:not\(\[data-skin="emerald-citadel"\]\) \.tw-sidebar\s*\{([^}]*)\}/);
  const standardNav = css.match(/\.tw-root:not\(\[data-skin="emerald-citadel"\]\) \.tw-nav-scroll\s*\{([^}]*)\}/);
  const standardFooter = css.match(/\.tw-root:not\(\[data-skin="emerald-citadel"\]\) \.tw-sidebar-footer\s*\{([^}]*)\}/);
  assert.ok(standardRoot);
  assert.match(standardRoot[1], /min-height:\s*0/);
  assert.match(standardRoot[1], /overflow:\s*hidden/);
  assert.ok(standardSidebar);
  assert.match(standardSidebar[1], /height:\s*100%/);
  assert.match(standardSidebar[1], /min-height:\s*0/);
  assert.match(standardSidebar[1], /overflow:\s*hidden/);
  assert.ok(standardNav);
  assert.match(standardNav[1], /min-height:\s*0/);
  assert.match(standardNav[1], /overflow-y:\s*auto/);
  assert.ok(standardFooter);
  assert.match(standardFooter[1], /flex:\s*0 0 46px/);
  assert.match(standardFooter[1], /min-height:\s*46px/);
});
