import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeAchernusWebUrl } from "../src/domain/dashboards/achernus-web-url.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Achernus Browser normalizes secure web addresses without performing a search", () => {
  assert.deepEqual(normalizeAchernusWebUrl("https://en.wikipedia.org/wiki/Obsidian"), {
    status: "ok",
    url: "https://en.wikipedia.org/wiki/Obsidian",
    host: "en.wikipedia.org"
  });
  assert.deepEqual(normalizeAchernusWebUrl("wikipedia.org"), {
    status: "ok",
    url: "https://wikipedia.org/",
    host: "wikipedia.org"
  });
  assert.equal(normalizeAchernusWebUrl("  www.wikipedia.org/wiki/Main_Page  ").url, "https://www.wikipedia.org/wiki/Main_Page");
});

test("Achernus Browser rejects insecure, unsupported, malformed, and credential-bearing URLs", () => {
  assert.deepEqual(normalizeAchernusWebUrl(""), { status: "empty" });
  assert.deepEqual(normalizeAchernusWebUrl("https://"), { status: "invalid" });
  assert.deepEqual(normalizeAchernusWebUrl("http://example.com"), { status: "unsupported-protocol" });
  assert.deepEqual(normalizeAchernusWebUrl("javascript:alert(1)"), { status: "unsupported-protocol" });
  assert.deepEqual(normalizeAchernusWebUrl("file:///etc/passwd"), { status: "unsupported-protocol" });
  assert.deepEqual(normalizeAchernusWebUrl("https://user:password@example.com"), { status: "invalid" });
});

test("Achernus Browser opens web pages as separate session tabs alongside internal pages", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.match(app, /const \[webTabs, setWebTabs\] = useState<BrowserWebTab\[]>\(\(\) =>/);
  assert.match(app, /const \[selectedWebTabId, setSelectedWebTabId\] = useState\(\(\) =>/);
  assert.match(app, /const openWebAddress = \(value: string, knownMetadata\?/);
  assert.ok(app.includes("const isInternalRoute = /^achernus:"));
  assert.ok(app.includes("i.test(rawAddress);"));
  assert.match(app, /webTabs\.map\(\(tab\)/);
  assert.match(app, /const selectedWebTab = webTabs\.find/);
  assert.ok(app.includes('setSelectedId("");'));
  assert.match(app, /else closeWebTab\(target\.id\)/);
  assert.match(app, /const closeWebTab = \(id: string\) =>/);
  assert.match(app, /normalizeAchernusWebUrl\(value\)/);
  assert.match(app, /disabled=\{!selectedWebTab && historyIndex <= 0\}/);
  assert.match(app, /disabled=\{!selectedWebTab && \(historyIndex < 0 \|\| historyIndex >= historyIds\.length - 1\)\}/);
});

test("Achernus Browser embeds external pages in a restricted frame with a system-browser fallback", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(app, /<iframe key=/);
  assert.match(app, /src=\{selectedWebTab\.url\}/);
  assert.match(app, /sandbox="allow-scripts"/);
  assert.match(app, /referrerPolicy="no-referrer"/);
  assert.match(app, /onError=\{\(\) => \{ setWebFrameLoading\(false\); setWebFrameError\(true\); \}\}/);
  assert.match(app, /window\.open\(selectedWebTab\.url, "_blank", "noopener,noreferrer"\)/);
  assert.match(app, /External pages are isolated from Achernus workspace data/);
  assert.match(css, /\.tw-browser-viewport\.is-web-view/);
  assert.match(css, /\.tw-browser-web-frame/);
});

test("Achernus Browser keeps the empty canvas blank and retains native Achernus routes", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  assert.match(app, /!browserPanel && !loading && selectedDashboard && <>/);
  assert.match(app, /achernus:\/\/browser\/settings/);
  assert.match(app, /achernus:\/\/browser\/plugins/);
  assert.match(app, /placeholder="Search or enter a web address"/);
  assert.match(app, /if \(!isInternalRoute && resolution\.status === "not-found"\)/);
  assert.match(app, /openAchernusSearch\(rawAddress\)/);
});


test("Achernus Browser phase 2 persists web tabs, loads metadata, and exposes browsing history", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const session = await read("../src/domain/dashboards/achernus-web-session.mjs");
  assert.match(app, /requestUrl\(\{/);
  assert.match(app, /parseAchernusWebMetadata\(response\.text, tab\.url\)/);
  assert.match(app, /ACHERNUS_WEB_TABS_STORAGE_KEY/);
  assert.match(app, /ACHERNUS_WEB_SELECTED_TAB_STORAGE_KEY/);
  assert.match(app, /ACHERNUS_WEB_HISTORY_STORAGE_KEY/);
  assert.match(app, /addAchernusWebHistory\(current, nextTab, Date\.now\(\)\)/);
  assert.match(app, /browserPanel === "history"/);
  assert.match(app, /openBrowserPanel\("history"\)/);
  assert.match(app, /else closeWebTab\(target\.id\)/);
  assert.match(app, /const closeWebTab = \(id: string\) =>/);
  assert.match(session, /export function parseAchernusWebMetadata/);
  assert.match(session, /export function restoreAchernusWebTabs/);
  assert.match(session, /export function restoreAchernusWebHistory/);
  assert.match(session, /export function addAchernusWebHistory/);
});


test("Achernus Browser phase 3 shows loading feedback and a per-site compatibility report", async () => {
  const app = await read("../src/app/WorkspaceStudio.tsx");
  const session = await read("../src/domain/dashboards/achernus-web-session.mjs");
  const css = await read("../src/styles/workspace-studio.css");
  assert.match(app, /diagnoseAchernusWebResponse\(response\.headers/);
  assert.ok(app.includes('title="Site compatibility information" aria-label="Site compatibility information">&lt;/&gt;</button>'));
  assert.match(app, /!selectedWebEmbed && showWebDiagnostics/);
  assert.match(app, /className="tw-browser-toolbar-tools"/);
  assert.match(app, /aria-label="Site compatibility report"/);
  assert.match(app, /Loading page…/);
  assert.match(app, /onLoad=\{\(\) => setWebFrameLoading\(false\)\}/);
  assert.match(app, /Check again/);
  assert.match(session, /export function diagnoseAchernusWebResponse/);
  assert.match(session, /x-frame-options/);
  assert.match(session, /frame-ancestors/);
  assert.match(css, /\.tw-browser-site-diagnostics/);
  assert.match(css, /\.tw-browser-web-loading/);
});
