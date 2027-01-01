/**
 * Resolver for the internal Achernus page address space.
 * This module intentionally does not resolve or open external URLs.
 */
export function getAchernusPageSlug(name) {
  return String(name ?? "").trim().toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "page";
}

export function getAchernusPageAddress(name) {
  return `achernus://workspace/${getAchernusPageSlug(name)}`;
}

export function resolveAchernusPageAddress(input, pages) {
  if (typeof input !== "string") return { status: "invalid" };
  const raw = input.trim();
  if (!raw) return { status: "empty" };
  if (/^https?:\/\//i.test(raw)) return { status: "external" };

  let token = raw;
  if (/^achernus:\/\//i.test(token)) {
    const match = token.match(/^achernus:\/\/workspace\/?(.*)$/i);
    if (!match) return { status: "invalid" };
    token = match[1];
  } else if (token.includes("://")) {
    return { status: "invalid" };
  }

  try {
    token = decodeURIComponent(token.split(/[?#]/, 1)[0]).replace(/^\/+|\/+$/g, "");
  } catch {
    return { status: "invalid" };
  }

  if (!token) {
    const first = pages[0];
    return first ? { status: "found", pageId: first.id } : { status: "not-found" };
  }

  const normalized = token.toLowerCase();
  const matches = pages.filter((page) =>
    page.id.toLowerCase() === normalized ||
    page.name.toLowerCase() === normalized ||
    getAchernusPageSlug(page.name) === getAchernusPageSlug(token)
  );
  if (matches.length > 1) return { status: "ambiguous" };
  if (!matches.length) return { status: "not-found" };
  return { status: "found", pageId: matches[0].id };
}
