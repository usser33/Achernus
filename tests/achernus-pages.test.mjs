import test from "node:test";
import assert from "node:assert/strict";
import { getAchernusPageAddress, getAchernusPageSlug, resolveAchernusPageAddress } from "../src/domain/dashboards/achernus-pages.mjs";

const pages = [
  { id: "page-1", name: "Command Center" },
  { id: "page-2", name: "Daily Timeline" }
];

test("page slugs are stable, readable and accent-insensitive", () => {
  assert.equal(getAchernusPageSlug("Command Center"), "command-center");
  assert.equal(getAchernusPageSlug("Áreas & Notas"), "areas-notas");
  assert.equal(getAchernusPageAddress("Command Center"), "achernus://workspace/command-center");
});

test("internal addresses resolve by slug, name or page id", () => {
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/command-center", pages), { status: "found", pageId: "page-1" });
  assert.deepEqual(resolveAchernusPageAddress("Daily Timeline", pages), { status: "found", pageId: "page-2" });
  assert.deepEqual(resolveAchernusPageAddress("page-2", pages), { status: "found", pageId: "page-2" });
});

test("workspace root resolves to the first internal page", () => {
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/", pages), { status: "found", pageId: "page-1" });
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/", []), { status: "not-found" });
});

test("external and unknown schemes are never treated as internal pages", () => {
  assert.deepEqual(resolveAchernusPageAddress("https://example.com", pages), { status: "external" });
  assert.deepEqual(resolveAchernusPageAddress("achernus://internet/example.com", pages), { status: "invalid" });
  assert.deepEqual(resolveAchernusPageAddress("ftp://example.com", pages), { status: "invalid" });
});

test("ambiguous page slugs must be disambiguated", () => {
  const ambiguous = [...pages, { id: "page-3", name: "Command-Center" }];
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/command-center", ambiguous), { status: "ambiguous" });
});
