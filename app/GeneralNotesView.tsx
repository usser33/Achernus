import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Project } from "../core/models/entities";
import type { VaultNote, VaultNotesService } from "../domain/notes/VaultNotesService";
import { filterGeneralNotes, getGeneralNotesStats, type GeneralNotesScope, type GeneralNotesSort } from "../domain/notes/general-notes.mjs";

interface Props {
  service: VaultNotesService;
  projects: Project[];
  onOpenProject: (projectId: string) => void;
}

interface NoteDraft {
  title: string;
  projectId: string;
  category: string;
  tags: string;
  content: string;
}

const CATEGORIES = ["General", "Decision", "Meeting", "Research", "Reference", "Risk"];

export function GeneralNotesView({ service, projects, onOpenProject }: Props) {
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<GeneralNotesScope>("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sort, setSort] = useState<GeneralNotesSort>("updated-desc");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editingNote, setEditingNote] = useState<VaultNote | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<VaultNote | null>(null);
  const [draft, setDraft] = useState<NoteDraft>({ title: "", projectId: "", category: "General", tags: "", content: "" });

  const projectById = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const notesWithProjects = useMemo(() => notes.map((note) => ({
    ...note,
    projectName: note.projectId ? projectById.get(note.projectId)?.name ?? "Project unavailable" : "General"
  })), [notes, projectById]);
  const categories = useMemo(() => Array.from(new Set(notes.map((note) => note.category.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b)), [notes]);
  const filteredNotes = useMemo(() => filterGeneralNotes(notesWithProjects, { query, scope, projectFilter, categoryFilter, sort }), [notesWithProjects, query, scope, projectFilter, categoryFilter, sort]);
  const stats = useMemo(() => getGeneralNotesStats(notes), [notes]);

  const refresh = async () => {
    try {
      setNotes(await service.refresh());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The notes library could not be refreshed.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const rows = await service.refresh();
        if (active) { setNotes(rows); setError(null); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "The notes library could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const unsubscribe = service.subscribe(() => {
      void service.listAllNotes().then((rows) => { if (active) setNotes(rows); }).catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "The notes index could not be synchronized.");
      });
    });
    return () => { active = false; unsubscribe(); };
  }, [service]);

  const openNote = async (note: VaultNote) => {
    try { await service.openNote(note); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The note could not be opened."); }
  };

  const createNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.title.trim() || busy) return;
    setBusy(true);
    try {
      const project = projects.find((item) => item.id === draft.projectId) ?? null;
      const note = await service.createNote({
        projectId: project?.id ?? null,
        projectName: project?.name,
        title: draft.title,
        category: draft.category,
        tags: splitTags(draft.tags),
        content: draft.content
      });
      setShowCreate(false);
      setDraft({ title: "", projectId: "", category: "General", tags: "", content: "" });
      await refresh();
      await service.openNote(note);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The note could not be created.");
    } finally { setBusy(false); }
  };

  const saveNoteDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingNote || busy) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const category = String(form.get("category") ?? "General");
    const tags = splitTags(String(form.get("tags") ?? ""));
    const pinned = form.get("pinned") === "on";
    if (!title) return;
    setBusy(true);
    try {
      let updated = editingNote;
      if (title !== editingNote.title) updated = await service.renameNote(editingNote, title);
      await service.updateNoteMetadata(updated, { category, tags, pinned });
      setEditingNote(null);
      await refresh();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The note details could not be saved.");
    } finally { setBusy(false); }
  };

  const togglePinned = async (note: VaultNote) => {
    try {
      await service.updateNoteMetadata(note, { pinned: !note.pinned });
      await refresh();
      setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The favorite state could not be changed."); }
  };

  const deleteNote = async () => {
    if (!deleteCandidate || busy) return;
    setBusy(true);
    try {
      await service.deleteNote(deleteCandidate);
      setDeleteCandidate(null);
      await refresh();
      setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The note could not be moved to Obsidian trash."); }
    finally { setBusy(false); }
  };

  return (
    <div className="tw-page tw-general-notes-page">
      <div className="tw-page-heading tw-general-notes-heading">
        <div>
          <div className="tw-eyebrow">WORKSPACE / KNOWLEDGE LIBRARY</div>
          <h1>General Notes</h1>
          <p>One library for every project document in this vault. Edit the original Markdown files directly in Obsidian.</p>
        </div>
        <div className="tw-general-notes-heading-actions">
          <button className="tw-secondary-button" onClick={() => void refresh()} disabled={loading}>↻ Refresh</button>
          <button className="tw-primary-button" onClick={() => setShowCreate(true)}>＋ New note</button>
        </div>
      </div>

      <div className="tw-general-notes-stats">
        <div className="tw-general-notes-stat"><span>ALL DOCUMENTS</span><strong>{stats.total.toLocaleString()}</strong><small>Markdown files indexed by Achernus</small></div>
        <div className="tw-general-notes-stat"><span>FAVORITES</span><strong>{stats.favorites.toLocaleString()}</strong><small>Pinned for quick access</small></div>
        <div className="tw-general-notes-stat"><span>PROJECTS</span><strong>{stats.projects.toLocaleString()}</strong><small>Projects represented in this library</small></div>
        <div className="tw-general-notes-stat"><span>UPDATED THIS WEEK</span><strong>{stats.recentlyUpdated.toLocaleString()}</strong><small>Based on file modification dates</small></div>
      </div>

      <div className="tw-general-notes-toolbar">
        <label className="tw-general-notes-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search titles, content, projects and tags…" aria-label="Search all notes" /></label>
        <select className="tw-field-input" value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)} aria-label="Filter notes by project">
          <option value="all">All projects</option><option value="unassigned">General / No project</option>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
        <select className="tw-field-input" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Filter notes by category">
          <option value="all">All categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}
        </select>
        <select className="tw-field-input tw-general-notes-sort" value={sort} onChange={(event) => setSort(event.target.value as GeneralNotesSort)} aria-label="Sort notes">
          <option value="updated-desc">Recently updated</option><option value="updated-asc">Least recently updated</option><option value="created-desc">Recently created</option><option value="title-asc">Title A–Z</option>
        </select>
      </div>

      <div className="tw-general-notes-subtoolbar">
        <div className="tw-general-notes-scopes" role="group" aria-label="Note collection">
          <button className={scope === "all" ? "is-active" : ""} onClick={() => setScope("all")}>All notes <span>{stats.total}</span></button>
          <button className={scope === "favorites" ? "is-active" : ""} onClick={() => setScope("favorites")}>★ Favorites <span>{stats.favorites}</span></button>
          <button className={scope === "unassigned" ? "is-active" : ""} onClick={() => setScope("unassigned")}>General</button>
        </div>
        <div className="tw-general-notes-view-tools">
          <span>{filteredNotes.length.toLocaleString()} {filteredNotes.length === 1 ? "note" : "notes"}</span>
          <button className={layout === "grid" ? "is-active" : ""} onClick={() => setLayout("grid")} aria-label="Grid view" title="Grid view">▦</button>
          <button className={layout === "list" ? "is-active" : ""} onClick={() => setLayout("list")} aria-label="List view" title="List view">☷</button>
        </div>
      </div>

      {error && <div className="tw-error" role="alert">{error}<button type="button" className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}

      {loading ? <div className="tw-general-notes-empty"><span>◷</span><strong>Loading notes library</strong><p>Indexing Markdown files in this vault.</p></div> : filteredNotes.length === 0 ? (
        <div className="tw-general-notes-empty"><span>▤</span><strong>{notes.length ? "No matching notes" : "Your notes library is empty"}</strong><p>{notes.length ? "Try a different search or remove one of the filters." : "Create a note and attach it to a project, or keep it in General."}</p>{notes.length === 0 && <button className="tw-primary-button" onClick={() => setShowCreate(true)}>＋ Create your first note</button>}</div>
      ) : (
        <div className={`tw-general-notes-grid ${layout === "list" ? "is-list" : ""}`}>
          {filteredNotes.map((note) => <article className="tw-general-note-card" key={note.id}>
            <div className="tw-general-note-card-top"><span className="tw-general-note-file-icon">▤</span><span className="tw-general-note-category">{note.category || "General"}</span>
              <button className={`tw-icon-button tw-general-note-pin ${note.pinned ? "is-pinned" : ""}`} onClick={() => void togglePinned(note)} aria-label={note.pinned ? "Remove favorite" : "Add favorite"} title={note.pinned ? "Remove favorite" : "Add favorite"}>{note.pinned ? "★" : "☆"}</button>
            </div>
            <button className="tw-general-note-open" onClick={() => void openNote(note)} title={note.title} aria-label={`Open note: ${note.title}`}><strong className="tw-general-note-title">{note.title}</strong><p>{makeExcerpt(note.content)}</p></button>
            <div className="tw-general-note-tags">{note.tags.slice(0, 4).map((tag) => <span key={tag}>#{tag}</span>)}{note.tags.length > 4 && <small>+{note.tags.length - 4}</small>}</div>
            <div className="tw-general-note-footer">
              {note.projectId && projectById.has(note.projectId)
                ? <button className="tw-general-note-project" onClick={() => onOpenProject(note.projectId!)}><i style={{ background: projectById.get(note.projectId)!.color ?? "var(--tw-accent)" }}/>{projectById.get(note.projectId)!.name}</button>
                : note.projectId
                  ? <span className="tw-general-note-project is-general">◇ Project unavailable</span>
                  : <span className="tw-general-note-project is-general">◇ General</span>}
              <time title={formatDateTime(note.updatedAt)}>{formatRelative(note.updatedAt)}</time>
            </div>
            <div className="tw-general-note-actions"><button onClick={() => void openNote(note)}>Open in Obsidian ↗</button><button onClick={() => setEditingNote(note)} aria-label={`Edit ${note.title}`}>Details</button><button onClick={() => setDeleteCandidate(note)} aria-label={`Move ${note.title} to trash`}>Trash</button></div>
          </article>)}
        </div>
      )}
      {!loading && notes.length > 0 && <div className="tw-general-notes-footnote">These are the original Markdown documents in your vault, not copies stored in Achernus. Changes made in Obsidian are indexed automatically.</div>}

      {showCreate && <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setShowCreate(false); }}><form className="tw-composer tw-general-note-dialog" onSubmit={(event) => void createNote(event)}>
        <div className="tw-composer-top"><span>MARKDOWN DOCUMENT</span><button type="button" className="tw-icon-button" onClick={() => setShowCreate(false)} aria-label="Close">×</button></div>
        <h2>Create a note</h2>
        <label className="tw-field-label">Title<input className="tw-field-input" value={draft.title} onChange={(event) => setDraft((value) => ({ ...value, title: event.target.value }))} placeholder="e.g. Product research" required autoFocus /></label>
        <label className="tw-field-label">Project<select className="tw-field-input" value={draft.projectId} onChange={(event) => setDraft((value) => ({ ...value, projectId: event.target.value }))}><option value="">General · No project</option>{projects.filter((project) => project.archivedAt === null).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        <div className="tw-modal-grid"><label className="tw-field-label">Category<select className="tw-field-input" value={draft.category} onChange={(event) => setDraft((value) => ({ ...value, category: event.target.value }))}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label><label className="tw-field-label">Tags<input className="tw-field-input" value={draft.tags} onChange={(event) => setDraft((value) => ({ ...value, tags: event.target.value }))} placeholder="research, planning" /></label></div>
        <label className="tw-field-label">Starting content<textarea className="tw-field-input tw-textarea" rows={4} value={draft.content} onChange={(event) => setDraft((value) => ({ ...value, content: event.target.value }))} placeholder="Optional. You can continue writing in the Obsidian editor." /></label>
        <div className="tw-composer-footer"><span>The note will be created as a real .md file in your vault.</span><button className="tw-primary-button" type="submit" disabled={busy || !draft.title.trim()}>{busy ? "Creating…" : "Create & open"}</button></div>
      </form></div>}

      {editingNote && <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setEditingNote(null); }}><form className="tw-composer tw-general-note-dialog" onSubmit={(event) => void saveNoteDetails(event)}>
        <div className="tw-composer-top"><span>DOCUMENT PROPERTIES</span><button type="button" className="tw-icon-button" onClick={() => setEditingNote(null)} aria-label="Close">×</button></div>
        <h2>Edit note details</h2>
        <label className="tw-field-label">Title<input className="tw-field-input" name="title" defaultValue={editingNote.title} required autoFocus /></label>
        <div className="tw-modal-grid"><label className="tw-field-label">Category<select className="tw-field-input" name="category" defaultValue={editingNote.category}>{Array.from(new Set([...CATEGORIES, editingNote.category])).map((category) => <option key={category}>{category}</option>)}</select></label><label className="tw-field-label">Tags<input className="tw-field-input" name="tags" defaultValue={editingNote.tags.join(", ")} placeholder="research, planning" /></label></div>
        <label className="tw-general-note-check"><input type="checkbox" name="pinned" defaultChecked={editingNote.pinned}/> Keep in Favorites</label>
        <p className="tw-modal-description">The document body remains in its Markdown file. Renaming here renames the original file.</p>
        <div className="tw-composer-footer"><button className="tw-secondary-button" type="button" onClick={() => setEditingNote(null)}>Cancel</button><button className="tw-primary-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save details"}</button></div>
      </form></div>}

      {deleteCandidate && <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDeleteCandidate(null); }}><div className="tw-composer tw-general-note-dialog">
        <div className="tw-composer-top"><span>MOVE TO OBSIDIAN TRASH</span><button type="button" className="tw-icon-button" onClick={() => setDeleteCandidate(null)} aria-label="Close">×</button></div>
        <h2>Move “{deleteCandidate.title}” to trash?</h2><p className="tw-modal-description">Achernus will use Obsidian’s vault trash. The file will no longer appear in the notes library, but you can restore it from Obsidian’s trash if needed.</p>
        <div className="tw-composer-footer"><button className="tw-secondary-button" onClick={() => setDeleteCandidate(null)}>Cancel</button><button className="tw-danger-button tw-general-note-confirm-delete" onClick={() => void deleteNote()} disabled={busy}>{busy ? "Moving…" : "Move to trash"}</button></div>
      </div></div>}
    </div>
  );
}

function splitTags(value: string): string[] { return Array.from(new Set(value.split(",").map((tag) => tag.trim().replace(/^#/, "")).filter(Boolean))); }
function makeExcerpt(content: string): string {
  const cleaned = String(content ?? "").replace(/```[\s\S]*?```/g, "Code block").replace(/^#{1,6}\s*/gm, "").replace(/[>*_`~]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
  return cleaned.length > 190 ? `${cleaned.slice(0, 187).trimEnd()}…` : cleaned || "No preview text yet. Open this document to start writing.";
}
function formatRelative(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return "Unknown date";
  const elapsed = Date.now() - timestamp;
  if (elapsed >= 0 && elapsed < 60_000) return "Just now";
  if (elapsed >= 0 && elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m ago`;
  if (elapsed >= 0 && elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)}h ago`;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: new Date(timestamp).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined }).format(new Date(timestamp));
}
function formatDateTime(timestamp: number): string { return Number.isFinite(timestamp) ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp)) : "Unknown modification date"; }
