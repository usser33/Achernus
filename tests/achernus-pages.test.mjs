import test from "node:test";
import assert from "node:assert/strict";
import { getAchernusEntityAddress, getAchernusPageAddress, getAchernusPageSlug, getAchernusWorkspaceAddressForPage, resolveAchernusPageAddress } from "../src/domain/dashboards/achernus-pages.mjs";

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


test("entity-bound workspace routes resolve through stable entity IDs", () => {
  const pages = [
    { id: "company-page", name: "ACME Workspace", pageKind: "company", entityRef: { type: "crm-company", id: "company-42" } },
    { id: "project-page", name: "Launch Control", pageKind: "project", entityRef: { type: "project", id: "project-9" } },
    { id: "team-page", name: "Design Team", pageKind: "team", entityRef: { type: "project-team", id: "team-3" } },
    { id: "person-page", name: "Ada Lovelace", pageKind: "person", entityRef: { type: "crm-contact", id: "contact-7" } }
  ];
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/companies/company-42", pages), { status: "found", pageId: "company-page" });
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/projects/project-9", pages), { status: "found", pageId: "project-page" });
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/teams/team-3", pages), { status: "found", pageId: "team-page" });
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/people/contact-7", pages), { status: "found", pageId: "person-page" });
});

test("workspace entity addresses encode IDs and canonical page addresses preserve the page binding", () => {
  const companyPage = { id: "page-1", name: "ACME Workspace", pageKind: "company", entityRef: { type: "crm-company", id: "company 42/alpha" } };
  assert.equal(getAchernusEntityAddress("companies", "company 42/alpha"), "achernus://workspace/companies/company%2042%2Falpha");
  assert.equal(getAchernusWorkspaceAddressForPage(companyPage), "achernus://workspace/companies/company%2042%2Falpha");
  assert.equal(getAchernusWorkspaceAddressForPage({ id: "page-2", name: "Command Center" }), "achernus://workspace/command-center");
});

test("entity-bound workspace routes reject unknown collections and ambiguous bindings", () => {
  const pages = [
    { id: "company-1", name: "ACME", pageKind: "company", entityRef: { type: "crm-company", id: "c-1" } },
    { id: "company-2", name: "ACME Sales", pageKind: "company", entityRef: { type: "crm-company", id: "c-1" } }
  ];
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/vendors/v-1", pages), { status: "invalid" });
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/companies/c-1", pages), { status: "ambiguous" });
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/companies/missing", pages), { status: "not-found" });
});

test("entity-bound pages cannot be resolved from a different entity collection", () => {
  const pages = [{ id: "page-1", name: "ACME", pageKind: "company", entityRef: { type: "crm-company", id: "same-id" } }];
  assert.deepEqual(resolveAchernusPageAddress("achernus://workspace/projects/same-id", pages), { status: "not-found" });
});
