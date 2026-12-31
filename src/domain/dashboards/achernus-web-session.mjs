import { normalizeAchernusWebUrl } from "./achernus-web-url.mjs";

export const ACHERNUS_WEB_TABS_STORAGE_KEY = "achernus.browser.web-tabs.v2";
export const ACHERNUS_WEB_SELECTED_TAB_STORAGE_KEY = "achernus.browser.selected-web-tab.v2";
export const ACHERNUS_WEB_HISTORY_STORAGE_KEY = "achernus.browser.web-history.v2";
export const ACHERNUS_WEB_MAX_TABS = 24;
export const ACHERNUS_WEB_MAX_HISTORY = 100;

function decodeHtmlEntities(value) {
  return String(value ?? "").replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (match, entity) => {
    const normalized = entity.toLowerCase();
    if (normalized === "amp") return "&";
    if (normalized === "quot") return '"';
    if (normalized === "apos") return "'";
    if (normalized === "lt") return "<";
    if (normalized === "gt") return ">";
    if (normalized === "nbsp") return " ";
    const codePoint = normalized.startsWith("#x")
      ? Number.parseInt(normalized.slice(2), 16)
      : Number.parseInt(normalized.slice(1), 10);
    try { return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match; }
    catch { return match; }
  });
}

function readAttribute(tag, attribute) {
  const match = tag.match(new RegExp("(?:^|\\s)" + attribute + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i"));
  return match ? decodeHtmlEntities(match[1] ?? match[2] ?? match[3] ?? "") : "";
}

function cleanText(value, maxLength = 180) {
  return decodeHtmlEntities(String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()).slice(0, maxLength);
}

function safeFaviconUrl(candidate, pageUrl) {
  try {
    const resolved = new URL(candidate, pageUrl);
    if (resolved.protocol !== "https:" || resolved.username || resolved.password) return "";
    return resolved.href;
  } catch {
    return "";
  }
}

export function getAchernusFallbackFaviconUrl(pageUrl) {
  try {
    const parsed = new URL(pageUrl);
    return parsed.protocol === "https:" ? parsed.origin + "/favicon.ico" : "";
  } catch {
    return "";
  }
}

/**
 * Extracts display metadata from a remote HTML document without rendering it.
 * The page stays inside the sandboxed iframe; this parser only reads response text.
 */
export function parseAchernusWebMetadata(html, pageUrl) {
  const safeUrl = normalizeAchernusWebUrl(pageUrl);
  if (safeUrl.status !== "ok") return { title: "", faviconUrl: "" };
  const source = typeof html === "string" ? html.slice(0, 1_500_000) : "";

  const metaTags = source.match(/<meta\b[^>]*>/gi) ?? [];
  const metaTitle = metaTags.map((tag) => {
    const property = (readAttribute(tag, "property") || readAttribute(tag, "name")).toLowerCase();
    return ["og:title", "twitter:title"].includes(property) ? readAttribute(tag, "content") : "";
  }).find(Boolean) ?? "";
  const titleTag = source.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  const title = cleanText(metaTitle || titleTag?.[1] || "", 180);

  const linkTags = source.match(/<link\b[^>]*>/gi) ?? [];
  const iconTag = linkTags.find((tag) => {
    const rel = readAttribute(tag, "rel").toLowerCase().split(/\s+/);
    return rel.includes("icon") || (rel.includes("shortcut") && rel.includes("icon")) || rel.includes("apple-touch-icon");
  });
  const faviconUrl = iconTag
    ? safeFaviconUrl(readAttribute(iconTag, "href"), safeUrl.url)
    : getAchernusFallbackFaviconUrl(safeUrl.url);

  return { title, faviconUrl: faviconUrl || getAchernusFallbackFaviconUrl(safeUrl.url) };
}


function getHeader(headers, name) {
  if (!headers || typeof headers !== "object") return "";
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase());
  const value = entry?.[1];
  return Array.isArray(value) ? value.join(", ") : String(value ?? "");
}

function getFrameAncestorsPolicy(contentSecurityPolicy) {
  const policies = String(contentSecurityPolicy ?? "").split(",");
  for (const policy of policies) {
    const directive = policy.split(";").map((part) => part.trim())
      .find((part) => /^frame-ancestors(?:\s|$)/i.test(part));
    if (directive) return directive.replace(/^frame-ancestors\s*/i, "").trim();
  }
  return "";
}

/**
 * Reports embedding constraints from the HTTP response without changing them.
 * "restricted" means an allow-list exists but the app origin cannot be confirmed.
 */
export function diagnoseAchernusWebResponse(headers, statusCode, html, pageUrl, checkedAt = Date.now()) {
  const normalized = normalizeAchernusWebUrl(pageUrl);
  const safeStatus = Number.isFinite(Number(statusCode)) ? Number(statusCode) : 0;
  const contentType = getHeader(headers, "content-type").split(";")[0].trim().toLowerCase();
  const xFrameOptions = getHeader(headers, "x-frame-options").trim().toLowerCase();
  const contentSecurityPolicy = getHeader(headers, "content-security-policy");
  const frameAncestors = getFrameAncestorsPolicy(contentSecurityPolicy);
  const hasHtmlDocument = /(?:text\/html|application\/xhtml\+xml)/i.test(contentType)
    || /<!doctype\s+html|<html\b|<head\b/i.test(String(html ?? "").slice(0, 4096));
  let frameStatus = "unknown";
  let detail = "The response does not declare a frame policy. The browser will determine whether it can be embedded.";

  if (normalized.status !== "ok") {
    frameStatus = "unknown";
    detail = "The address is not a supported HTTPS URL.";
  } else if (safeStatus >= 400 || safeStatus < 200) {
    frameStatus = "http-error";
    detail = safeStatus ? "The website returned HTTP " + safeStatus + "." : "The HTTP response status could not be determined.";
  } else if (frameAncestors) {
    const sources = frameAncestors.toLowerCase().split(/\s+/).filter(Boolean);
    if (sources.includes("'none'")) {
      frameStatus = "blocked";
      detail = "Content-Security-Policy frame-ancestors 'none' blocks embedding.";
    } else if (sources.includes("*")) {
      frameStatus = "allowed";
      detail = "Content-Security-Policy explicitly permits any embedding origin.";
    } else {
      frameStatus = "restricted";
      detail = "Content-Security-Policy frame-ancestors only permits a specific origin list.";
    }
  } else if (xFrameOptions === "deny") {
    frameStatus = "blocked";
    detail = "X-Frame-Options: DENY blocks embedding.";
  } else if (xFrameOptions === "sameorigin") {
    frameStatus = "blocked";
    detail = "X-Frame-Options: SAMEORIGIN prevents embedding inside the Achernus workspace.";
  } else if (xFrameOptions.startsWith("allow-from")) {
    frameStatus = "restricted";
    detail = "X-Frame-Options contains a legacy origin allow-list.";
  } else if (xFrameOptions) {
    frameStatus = "restricted";
    detail = "The website returned an unrecognized X-Frame-Options policy.";
  } else if (!hasHtmlDocument) {
    frameStatus = "non-html";
    detail = "The address did not return an HTML document.";
  } else {
    frameStatus = "unknown";
    detail = "No explicit frame restriction was found in the response headers.";
  }

  return {
    frameStatus,
    statusCode: safeStatus,
    contentType: contentType || "unknown",
    detail,
    checkedAt: Number.isFinite(checkedAt) && checkedAt > 0 ? checkedAt : Date.now()
  };
}

export function restoreAchernusWebTabs(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const tabs = [];
  const frameStatuses = new Set(["blocked", "restricted", "allowed", "unknown", "http-error", "non-html"]);
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || seen.has(entry.id)) continue;
    const normalized = normalizeAchernusWebUrl(entry.url);
    if (normalized.status !== "ok") continue;
    seen.add(entry.id);
    const rawDiagnostics = entry.diagnostics;
    const diagnostics = rawDiagnostics && typeof rawDiagnostics === "object" && frameStatuses.has(rawDiagnostics.frameStatus)
      ? {
          frameStatus: rawDiagnostics.frameStatus,
          statusCode: Number.isFinite(Number(rawDiagnostics.statusCode)) ? Number(rawDiagnostics.statusCode) : 0,
          contentType: cleanText(rawDiagnostics.contentType || "unknown", 100),
          detail: cleanText(rawDiagnostics.detail || "", 260),
          checkedAt: Number.isFinite(Number(rawDiagnostics.checkedAt)) && Number(rawDiagnostics.checkedAt) > 0
            ? Number(rawDiagnostics.checkedAt) : 0
        }
      : undefined;
    const hasStoredDiagnostics = rawDiagnostics !== undefined && rawDiagnostics !== null;
    const validMetadataStatus = entry.metadataStatus === "ready" || entry.metadataStatus === "unavailable";
    const metadataStatus = validMetadataStatus && (!hasStoredDiagnostics || diagnostics)
      ? entry.metadataStatus : "pending";
    tabs.push({
      id: entry.id.slice(0, 100),
      url: normalized.url,
      title: cleanText(entry.title || normalized.host, 180) || normalized.host,
      faviconUrl: safeFaviconUrl(entry.faviconUrl || "", normalized.url) || getAchernusFallbackFaviconUrl(normalized.url),
      metadataStatus,
      ...(diagnostics ? { diagnostics } : {})
    });
    if (tabs.length >= ACHERNUS_WEB_MAX_TABS) break;
  }
  return tabs;
}

export function restoreAchernusWebHistory(value) {
  if (!Array.isArray(value)) return [];
  const byUrl = new Map();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const normalized = normalizeAchernusWebUrl(entry.url);
    if (normalized.status !== "ok") continue;
    const visitedAt = Number(entry.visitedAt);
    if (!Number.isFinite(visitedAt) || visitedAt <= 0) continue;
    const current = byUrl.get(normalized.url);
    if (!current || visitedAt > current.visitedAt) {
      byUrl.set(normalized.url, {
        id: typeof entry.id === "string" ? entry.id.slice(0, 120) : normalized.url + "|" + visitedAt,
        url: normalized.url,
        title: cleanText(entry.title || normalized.host, 180) || normalized.host,
        faviconUrl: safeFaviconUrl(entry.faviconUrl || "", normalized.url) || getAchernusFallbackFaviconUrl(normalized.url),
        visitedAt
      });
    }
  }
  return [...byUrl.values()].sort((a, b) => b.visitedAt - a.visitedAt).slice(0, ACHERNUS_WEB_MAX_HISTORY);
}

export function addAchernusWebHistory(history, tab, visitedAt = Date.now()) {
  if (!tab || typeof tab.url !== "string" || !Number.isFinite(visitedAt) || visitedAt <= 0) {
    return restoreAchernusWebHistory(history);
  }
  const normalized = normalizeAchernusWebUrl(tab.url);
  if (normalized.status !== "ok") return restoreAchernusWebHistory(history);
  const record = {
    id: normalized.url + "|" + visitedAt,
    url: normalized.url,
    title: cleanText(tab.title || normalized.host, 180) || normalized.host,
    faviconUrl: safeFaviconUrl(tab.faviconUrl || "", normalized.url) || getAchernusFallbackFaviconUrl(normalized.url),
    visitedAt
  };
  return [record, ...restoreAchernusWebHistory(history).filter((item) => item.url !== record.url)]
    .slice(0, ACHERNUS_WEB_MAX_HISTORY);
}
