/** Pure filtering/sorting helpers for the General Notes library. */
export function filterGeneralNotes(notes, options = {}) {
  const query = normalize(options.query);
  const projectFilter = options.projectFilter ?? "all";
  const categoryFilter = options.categoryFilter ?? "all";
  const scope = options.scope ?? "all";
  const sort = options.sort ?? "updated-desc";

  const rows = (Array.isArray(notes) ? notes : []).filter((note) => {
    if (scope === "favorites" && note.pinned !== true) return false;
    if (scope === "unassigned" && note.projectId !== null) return false;
    if (projectFilter === "unassigned" && note.projectId !== null) return false;
    if (projectFilter !== "all" && projectFilter !== "unassigned" && note.projectId !== projectFilter) return false;
    if (categoryFilter !== "all" && note.category !== categoryFilter) return false;
    if (!query) return true;
    const searchable = [note.title, note.content, note.category, note.projectName, ...(note.tags ?? [])]
      .filter((value) => value !== undefined && value !== null)
      .join(" ");
    return normalize(searchable).includes(query);
  });

  return rows.sort((a, b) => {
    if (sort === "updated-asc") return a.updatedAt - b.updatedAt || compareTitle(a, b);
    if (sort === "title-asc") return compareTitle(a, b);
    if (sort === "created-desc") return b.createdAt - a.createdAt || compareTitle(a, b);
    return b.updatedAt - a.updatedAt || compareTitle(a, b);
  });
}

export function getGeneralNotesStats(notes, now = Date.now()) {
  const rows = Array.isArray(notes) ? notes : [];
  const recentBoundary = now - 7 * 24 * 60 * 60 * 1000;
  return {
    total: rows.length,
    favorites: rows.filter((note) => note.pinned === true).length,
    projects: new Set(rows.map((note) => note.projectId).filter((id) => typeof id === "string" && id)).size,
    recentlyUpdated: rows.filter((note) => Number.isFinite(note.updatedAt) && note.updatedAt >= recentBoundary && note.updatedAt <= now).length
  };
}

function normalize(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase().trim();
}

function compareTitle(a, b) {
  return String(a.title ?? "").localeCompare(String(b.title ?? ""), undefined, { sensitivity: "base" });
}
