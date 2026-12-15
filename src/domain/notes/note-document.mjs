export const ACHERNUS_NOTES_ROOT = "Achernus/Notes";
export const ACHERNUS_NOTE_ID_KEY = "achernus_note_id";

/**
 * Creates a plain Markdown document. JSON scalar/flow values are valid YAML,
 * which keeps frontmatter readable to Obsidian without adding a YAML runtime dependency.
 */
export function serializeNoteDocument(note) {
  const lines = [
    "---",
    `${ACHERNUS_NOTE_ID_KEY}: ${JSON.stringify(String(note.id))}`,
    `achernus_project_id: ${JSON.stringify(note.projectId ?? null)}`,
    `achernus_category: ${JSON.stringify(normalizeText(note.category, "General"))}`,
    `achernus_pinned: ${note.pinned === true ? "true" : "false"}`,
    `achernus_created_at: ${toFiniteTimestamp(note.createdAt)}`,
    `tags: ${JSON.stringify(normalizeStringArray(note.tags))}`,
    `achernus_related_task_ids: ${JSON.stringify(normalizeStringArray(note.relatedTaskIds))}`,
    "---",
    "",
    String(note.content ?? "").replace(/^\uFEFF/, "")
  ];
  return lines.join("\n");
}

/** Parses the simple frontmatter subset written by serializeNoteDocument. */
export function parseNoteDocumentFrontmatter(markdown) {
  if (typeof markdown !== "string") return null;
  const normalized = markdown.replace(/^\uFEFF/, "");
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(normalized);
  if (!match) return null;

  const values = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!field) continue;
    const [, key, raw] = field;
    values[key] = parseYamlScalar(raw);
  }
  return values;
}

export function extractNoteDocumentBody(markdown) {
  if (typeof markdown !== "string") return "";
  const normalized = markdown.replace(/^\uFEFF/, "");
  const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(normalized);
  return match ? normalized.slice(match[0].length).replace(/^\r?\n/, "") : normalized;
}

export function createNoteFileName(value, fallback = "Untitled note") {
  const source = normalizeText(value, fallback).normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const slug = source
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/[\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "")
    .slice(0, 90)
    .trim();
  return slug || fallback;
}

export function createProjectNotesFolder(projectName, projectId) {
  const name = createNoteFileName(projectName, "Project");
  const idSuffix = String(projectId ?? "unassigned").replace(/[^a-zA-Z0-9]/g, "").slice(-8) || "project";
  return `${ACHERNUS_NOTES_ROOT}/Projects/${name}--${idSuffix}`;
}

function parseYamlScalar(value) {
  const raw = String(value ?? "").trim();
  if (raw === "") return "";
  try { return JSON.parse(raw); } catch { /* accept hand-edited plain YAML strings */ }
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null" || raw === "~") return null;
  return raw.replace(/^(['"])(.*)\1$/, "$2");
}

function normalizeText(value, fallback) {
  const text = typeof value === "string" ? value.trim() : "";
  return text || fallback;
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim())));
}

function toFiniteTimestamp(value) {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : Date.now();
}
