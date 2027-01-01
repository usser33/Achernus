import test from "node:test";
import assert from "node:assert/strict";
import {
  ACHERNUS_WEB_MAX_HISTORY,
  ACHERNUS_WEB_MAX_TABS,
  addAchernusWebHistory,
  diagnoseAchernusWebResponse,
  getAchernusFallbackFaviconUrl,
  parseAchernusWebMetadata,
  restoreAchernusWebHistory,
  restoreAchernusWebTabs
} from "../src/domain/dashboards/achernus-web-session.mjs";

test("web metadata parser reads the document title and resolves a relative favicon", () => {
  const html = `<!doctype html><html><head>
    <title>  Engine &amp; Motor  </title>
    <link rel="icon" href="/static/favicon.svg">
  </head></html>`;
  assert.deepEqual(parseAchernusWebMetadata(html, "https://example.com/wiki/Engine"), {
    title: "Engine & Motor",
    faviconUrl: "https://example.com/static/favicon.svg"
  });
});

test("Open Graph title is preferred and unsafe favicon protocols are ignored", () => {
  const html = `<meta property="og:title" content="A &amp; B">
    <title>Fallback title</title>
    <link rel="icon" href="javascript:alert(1)">`;
  const metadata = parseAchernusWebMetadata(html, "https://example.com/article");
  assert.equal(metadata.title, "A & B");
  assert.equal(metadata.faviconUrl, "https://example.com/favicon.ico");
});

test("metadata parser handles alternate attribute order and absolute HTTPS icons", () => {
  const html = `<link href='https://cdn.example.net/icon.png' sizes='32x32' rel='shortcut icon'>
    <meta content='A&#32;page' name='twitter:title'>`;
  const metadata = parseAchernusWebMetadata(html, "https://example.com/page");
  assert.deepEqual(metadata, {
    title: "A page",
    faviconUrl: "https://cdn.example.net/icon.png"
  });
});

test("web tab restoration validates secure URLs, removes duplicates and caps the session", () => {
  const entries = [
    { id: "one", url: "https://example.com", title: "Example", metadataStatus: "ready" },
    { id: "one", url: "https://duplicate.example", title: "Duplicate" },
    { id: "insecure", url: "http://example.com" },
    ...Array.from({ length: ACHERNUS_WEB_MAX_TABS + 2 }, (_, index) => ({
      id: `tab-${index}`, url: `https://site-${index}.example`
    }))
  ];
  const tabs = restoreAchernusWebTabs(entries);
  assert.equal(tabs.length, ACHERNUS_WEB_MAX_TABS);
  assert.equal(tabs[0].url, "https://example.com/");
  assert.equal(tabs[0].metadataStatus, "ready");
  assert.ok(tabs.every((tab) => tab.url.startsWith("https://")));
});

test("browsing history keeps the most recent visit per URL and newest entries first", () => {
  const restored = restoreAchernusWebHistory([
    { id: "old", url: "https://example.com", title: "Old", visitedAt: 10 },
    { id: "new", url: "https://example.com/", title: "New", visitedAt: 30 },
    { id: "second", url: "https://second.example", title: "Second", visitedAt: 20 },
    { id: "unsafe", url: "javascript:alert(1)", visitedAt: 50 },
    { id: "bad-date", url: "https://date.example", visitedAt: "not-a-date" }
  ]);
  assert.equal(restored.length, 2);
  assert.equal(restored[0].title, "New");
  assert.equal(restored[0].visitedAt, 30);
  assert.equal(restored[1].url, "https://second.example/");
});

test("adding a visit moves that URL to the top without duplicate history entries", () => {
  const initial = [
    { url: "https://example.com", title: "Example", visitedAt: 10 },
    { url: "https://second.example", title: "Second", visitedAt: 5 }
  ];
  const next = addAchernusWebHistory(initial, {
    url: "https://example.com/",
    title: "Example updated",
    faviconUrl: "https://example.com/icon.svg"
  }, 100);
  assert.equal(next.length, 2);
  assert.equal(next[0].title, "Example updated");
  assert.equal(next[0].visitedAt, 100);
  assert.equal(next[0].faviconUrl, "https://example.com/icon.svg");
});

test("browsing history is bounded and fallback favicons stay on the HTTPS origin", () => {
  const history = Array.from({ length: ACHERNUS_WEB_MAX_HISTORY + 10 }, (_, index) => ({
    id: String(index), url: `https://site-${index}.example`, title: `Site ${index}`, visitedAt: index + 1
  }));
  assert.equal(restoreAchernusWebHistory(history).length, ACHERNUS_WEB_MAX_HISTORY);
  assert.equal(getAchernusFallbackFaviconUrl("https://example.com/path"), "https://example.com/favicon.ico");
  assert.equal(getAchernusFallbackFaviconUrl("http://example.com"), "");
});


test("site diagnostics identify frame restrictions without attempting to bypass them", () => {
  const denied = diagnoseAchernusWebResponse({
    "Content-Type": "text/html",
    "X-Frame-Options": "DENY"
  }, 200, "<html><title>Denied</title></html>", "https://video.example", 100);
  assert.equal(denied.frameStatus, "blocked");
  assert.match(denied.detail, /X-Frame-Options: DENY/);
  assert.equal(denied.statusCode, 200);

  const sameOrigin = diagnoseAchernusWebResponse({
    "content-type": "text/html",
    "x-frame-options": "SAMEORIGIN"
  }, 200, "<html></html>", "https://same.example", 101);
  assert.equal(sameOrigin.frameStatus, "blocked");

  const cspNone = diagnoseAchernusWebResponse({
    "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'",
    "Content-Type": "text/html"
  }, 200, "<html></html>", "https://csp.example", 102);
  assert.equal(cspNone.frameStatus, "blocked");

  const allowList = diagnoseAchernusWebResponse({
    "content-security-policy": "frame-ancestors https://trusted.example",
    "content-type": "text/html"
  }, 200, "<html></html>", "https://allowlist.example", 103);
  assert.equal(allowList.frameStatus, "restricted");

  const wildcard = diagnoseAchernusWebResponse({
    "content-security-policy": "frame-ancestors *",
    "content-type": "text/html"
  }, 200, "<html></html>", "https://open.example", 104);
  assert.equal(wildcard.frameStatus, "allowed");
});

test("site diagnostics distinguish HTTP errors, non-HTML responses, and unknown frame policy", () => {
  const serverError = diagnoseAchernusWebResponse({ "content-type": "text/html" }, 429, "<html></html>", "https://rate.example", 110);
  assert.equal(serverError.frameStatus, "http-error");
  assert.equal(serverError.statusCode, 429);

  const nonHtml = diagnoseAchernusWebResponse({ "content-type": "application/json" }, 200, '{"ok":true}', "https://api.example", 111);
  assert.equal(nonHtml.frameStatus, "non-html");
  assert.equal(nonHtml.contentType, "application/json");

  const unknown = diagnoseAchernusWebResponse({ "content-type": "text/html" }, 200, "<html></html>", "https://plain.example", 112);
  assert.equal(unknown.frameStatus, "unknown");
});

test("restored web tabs keep safe, validated compatibility diagnostics", () => {
  const tabs = restoreAchernusWebTabs([
    {
      id: "diagnosed",
      url: "https://example.com",
      title: "Example",
      metadataStatus: "ready",
      diagnostics: {
        frameStatus: "blocked",
        statusCode: 200,
        contentType: "text/html",
        detail: "X-Frame-Options: DENY blocks embedding.",
        checkedAt: 123
      }
    },
    {
      id: "invalid-diagnostic",
      url: "https://second.example",
      title: "Second",
      metadataStatus: "ready",
      diagnostics: { frameStatus: "arbitrary", statusCode: 999 }
    }
  ]);
  assert.equal(tabs[0].diagnostics.frameStatus, "blocked");
  assert.equal(tabs[0].diagnostics.checkedAt, 123);
  assert.equal(tabs[1].diagnostics, undefined);
  assert.equal(tabs[1].metadataStatus, "pending");
});
