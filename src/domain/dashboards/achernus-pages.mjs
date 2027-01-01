/**
 * Canonical internal address resolver for Achernus Workspaces.
 * External URLs are deliberately never resolved as internal pages.
 */
const ENTITY_ROUTES = Object.freeze({
  companies: Object.freeze({ pageKind: "company", entityType: "crm-company" }),
  projects: Object.freeze({ pageKind: "project", entityType: "project" }),
  teams: Object.freeze({ pageKind: "team", entityType: "project-team" }),
  people: Object.freeze({ pageKind: "person", entityType: "crm-contact" })
});

const ENTITY_COLLECTION_BY_TYPE = Object.freeze(Object.fromEntries(
  Object.entries(ENTITY_ROUTES).map(([collection, route]) => [route.entityType, collection])
));

/** Convert a visible name into a stable, accent-insensitive route slug. */
export function getAchernusPageSlug(name) {
  return String(name ?? "").trim().toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "page";
}

/** Address for a general, standalone custom page. */
export function getAchernusPageAddress(name) {
  return `achernus://workspace/${getAchernusPageSlug(name)}`;
}

/** Address for an entity-bound workspace page. Entity IDs, not display names, are canonical. */
export function getAchernusEntityAddress(collection, entityId) {
  const route = ENTITY_ROUTES[String(collection ?? "").toLowerCase()];
  const id = String(entityId ?? "").trim();
  if (!route || !id) throw new Error("A supported workspace collection and entity ID are required.");
  return `achernus://workspace/${String(collection).toLowerCase()}/${encodeURIComponent(id)}`;
}

/** Return the canonical route for a stored page, preserving legacy page URLs. */
export function getAchernusWorkspaceAddressForPage(page) {
  const entityRef = page?.entityRef;
  const collection = entityRef?.type ? ENTITY_COLLECTION_BY_TYPE[entityRef.type] : null;
  if (collection && String(entityRef.id ?? "").trim()) return getAchernusEntityAddress(collection, entityRef.id);
  return getAchernusPageAddress(page?.name);
}

function resolveEntityRoute(segments, pages) {
  if (segments.length !== 2) return { status: "invalid" };
  const collection = segments[0].toLowerCase();
  const route = ENTITY_ROUTES[collection];
  if (!route) return { status: "invalid" };
  const entityId = segments[1].toLowerCase();
  if (!entityId) return { status: "invalid" };
  const matches = pages.filter((page) =>
    page.pageKind === route.pageKind &&
    page.entityRef?.type === route.entityType &&
    String(page.entityRef.id ?? "").toLowerCase() === entityId
  );
  if (matches.length > 1) return { status: "ambiguous" };
  if (!matches.length) return { status: "not-found" };
  return { status: "found", pageId: matches[0].id };
}

/**
 * Resolve a browser address to a stored Workspace page.
 * Legacy achernus://workspace/<page-slug> addresses remain supported.
 * Entity-bound routes use stable IDs: companies/<id>, projects/<id>, teams/<id>, people/<id>.
 */
export function resolveAchernusPageAddress(input, pages = []) {
  if (typeof input !== "string") return { status: "invalid" };
  const raw = input.trim();
  if (!raw) return { status: "empty" };
  if (/^https?:\/\//i.test(raw)) return { status: "external" };

  let path = raw;
  if (/^achernus:\/\//i.test(path)) {
    const match = path.match(/^achernus:\/\/workspace\/?(.*)$/i);
    if (!match) return { status: "invalid" };
    path = match[1];
  } else if (path.includes("://")) {
    return { status: "invalid" };
  }

  const rawPath = path.split(/[?#]/, 1)[0].replace(/^\/+|\/+$/g, "");
  let segments;
  try {
    segments = rawPath ? rawPath.split("/").map((segment) => decodeURIComponent(segment)) : [];
  } catch {
    return { status: "invalid" };
  }

  if (segments.length > 1) return resolveEntityRoute(segments, pages);

  const token = segments[0] ?? "";
  if (!token) {
    const first = pages.find((page) => !page.pageKind || page.pageKind === "general");
    return first ? { status: "found", pageId: first.id } : { status: "not-found" };
  }

  const normalized = token.toLowerCase();
  const matches = pages.filter((page) =>
    String(page.id ?? "").toLowerCase() === normalized ||
    String(page.name ?? "").toLowerCase() === normalized ||
    getAchernusPageSlug(page.name) === getAchernusPageSlug(token)
  );
  if (matches.length > 1) return { status: "ambiguous" };
  if (!matches.length) return { status: "not-found" };
  return { status: "found", pageId: matches[0].id };
}
