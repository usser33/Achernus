import React, { useEffect, useMemo, useState } from "react";
import type { Project } from "../core/models/entities";
import { VaultNotesService, type VaultNote } from "../domain/notes/VaultNotesService";
import {
  buildProjectNotesDashboard,
  formatNotesBytes,
  layoutNotesTreemap,
  selectProjectNotes
} from "../domain/notes/notes-dashboard.mjs";

type ChartMode = "treemap" | "sunburst" | "donut" | "bar";
type NotesChartGroup = { id: string; name: string; color: string; sizeBytes: number; noteCount: number; notes: VaultNote[] };
type NotesTreemapItem = { id: string; name: string; sizeBytes: number; noteCount: number; color: string; unresolved: boolean; note: VaultNote | null };
interface Props {
  service: VaultNotesService;
  projects: Project[];
  onOpenProject: (projectId: string) => void;
}

const CHART_MODES: Array<{ id: ChartMode; label: string }> = [
  { id: "treemap", label: "Treemap" },
  { id: "sunburst", label: "Sunburst" },
  { id: "donut", label: "Donut" },
  { id: "bar", label: "Bar" }
];

export function NotesDashboardView({ service, projects, onOpenProject }: Props) {
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState("all");
  const [chartMode, setChartMode] = useState<ChartMode>("treemap");
  const [tableLimit, setTableLimit] = useState<10 | 20 | 50>(10);
  const [tableSort, setTableSort] = useState<"size" | "updated">("size");
  const [search, setSearch] = useState("");

  const projectNotes = useMemo(() => selectProjectNotes(notes), [notes]);
  const filteredNotes = useMemo(() => projectFilter === "all" ? projectNotes : projectNotes.filter((note) => note.projectId === projectFilter), [projectNotes, projectFilter]);
  const dashboard = useMemo(() => buildProjectNotesDashboard(filteredNotes, projects), [filteredNotes, projects]);
  const allDashboard = useMemo(() => buildProjectNotesDashboard(projectNotes, projects), [projectNotes, projects]);
  const projectById = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const largestNotes = useMemo(() => {
    const query = search.trim().toLowerCase();
    const rows = [...dashboard.largestNotes].sort((a, b) => tableSort === "size"
      ? b.sizeBytes - a.sizeBytes || b.updatedAt - a.updatedAt
      : b.updatedAt - a.updatedAt || b.sizeBytes - a.sizeBytes);
    return (query ? rows.filter((note) => `${note.title} ${note.category} ${note.filePath} ${projectById.get(note.projectId ?? "")?.name ?? ""}`.toLowerCase().includes(query)) : rows).slice(0, tableLimit);
  }, [dashboard.largestNotes, projectById, search, tableLimit, tableSort]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      setNotes(await service.refresh());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The project notes dashboard could not be refreshed.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const rows = await service.refresh();
        if (active) { setNotes(rows); setError(null); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "The project notes dashboard could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const unsubscribe = service.subscribe(() => {
      void service.listAllNotes().then((rows) => { if (active) setNotes(rows); });
    });
    return () => { active = false; unsubscribe(); };
  }, [service]);

  const openNote = async (note: VaultNote) => {
    try { await service.openNote(note); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The note could not be opened."); }
  };

  const selectedProject = projectFilter === "all" ? null : projects.find((project) => project.id === projectFilter) ?? null;
  const currentProjectGroup = dashboard.projectBreakdown.find((group) => group.id === projectFilter) ?? null;
  const treemapItems: NotesTreemapItem[] = projectFilter === "all"
    ? dashboard.projectBreakdown.map((group) => ({ id: group.id, name: group.name, sizeBytes: group.sizeBytes, noteCount: group.noteCount, color: group.color, unresolved: group.unresolved, note: null }))
    : (currentProjectGroup?.notes ?? []).map((note, index) => ({ id: note.id, name: note.title, sizeBytes: note.sizeBytes, noteCount: 1, color: colorVariant(currentProjectGroup?.color ?? "#827aff", index), unresolved: false, note }));
  const treemap = useMemo(() => layoutNotesTreemap(treemapItems), [treemapItems]);
  const visualizationGroups: NotesChartGroup[] = projectFilter === "all"
    ? dashboard.projectBreakdown
    : (currentProjectGroup?.notes ?? []).map((note, index) => ({ id: note.id, name: note.title, color: colorVariant(currentProjectGroup?.color ?? "#827aff", index), sizeBytes: note.sizeBytes, noteCount: 1, notes: [] }));
  const topProject = dashboard.projectBreakdown[0] ?? null;
  const largest = dashboard.largestNotes[0] ?? null;
  const maxMonthBytes = Math.max(1, ...dashboard.growthMonths.map((month) => month.cumulativeBytes));
  const maxCategoryBytes = Math.max(1, ...dashboard.categoryBreakdown.map((item) => item.sizeBytes));

  return (
    <div className="tw-notes-dashboard-page">
      <section className="tw-notes-dashboard-hero">
        <div className="tw-notes-dashboard-hero-copy">
          <span className="tw-notes-dashboard-eyebrow">DOCUMENT INTELLIGENCE · PROJECT STORAGE</span>
          <h1>Notes Dashboard</h1>
          <p>A focused view of the Markdown documents connected to your Achernus projects.</p>
          <div className="tw-notes-dashboard-scope"><span className="tw-live-dot" /> PROJECT-LINKED DOCUMENTS ONLY <i /> {allDashboard.stats.totalNotes.toLocaleString()} indexed notes</div>
        </div>
        <div className="tw-notes-dashboard-hero-actions">
          <button type="button" className="tw-secondary-button" onClick={() => void refresh()} disabled={refreshing}>{refreshing ? "Refreshing…" : "↻ Refresh index"}</button>
          <button type="button" className="tw-primary-button" onClick={() => setProjectFilter("all")}>View all projects</button>
        </div>
        <div className="tw-notes-dashboard-hero-glow" aria-hidden="true" />
      </section>

      <div className="tw-notes-dashboard-toolbar">
        <div className="tw-notes-dashboard-filter-label"><span>◈</span><div><strong>Storage scope</strong><small>Limit analytics to one project or the full project library.</small></div></div>
        <label className="tw-notes-dashboard-select-wrap"><span>PROJECT</span><select value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)}><option value="all">All project notes</option>{allDashboard.projectBreakdown.map((group) => <option value={group.id} key={group.id}>{group.name}{group.unresolved ? " · unavailable" : group.archived ? " · archived" : ""}</option>)}</select></label>
        {selectedProject && <button type="button" className="tw-notes-dashboard-clear-filter" onClick={() => setProjectFilter("all")}>Clear filter ×</button>}
        <span className="tw-notes-dashboard-toolbar-note">{projectFilter === "all" ? "Entire Achernus project library" : selectedProject?.name ?? "Project relationship unavailable"}</span>
      </div>

      {error && <div className="tw-error" role="alert">{error}<button type="button" className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}

      {loading ? <div className="tw-notes-dashboard-empty"><span>◌</span><strong>Indexing project documents</strong><p>Reading the current Markdown files and their project metadata.</p></div> : dashboard.stats.totalNotes === 0 ? (
        <div className="tw-notes-dashboard-empty"><span>▤</span><strong>No project notes in this scope</strong><p>Notes Dashboard only measures Markdown files that carry an Achernus project ID. General notes and unrelated vault files are excluded.</p><button type="button" className="tw-secondary-button" onClick={() => setProjectFilter("all")}>Show all project notes</button></div>
      ) : <>
        <section className="tw-notes-dashboard-kpis">
          <Kpi label="PROJECT NOTES" value={dashboard.stats.totalNotes.toLocaleString()} detail={`${dashboard.stats.favorites} favorites`} glyph="▤" tone="accent" />
          <Kpi label="STORAGE USED" value={formatNotesBytes(dashboard.stats.totalSizeBytes)} detail={`Average ${formatNotesBytes(dashboard.stats.averageSizeBytes)} per note`} glyph="◫" tone="blue" />
          <Kpi label="DOCUMENTED PROJECTS" value={String(dashboard.stats.projectCount)} detail={`${dashboard.stats.representedProjectCount} represented IDs`} glyph="▦" tone="green" />
          <Kpi label="UPDATED · 7 DAYS" value={String(dashboard.stats.recentlyUpdated)} detail={`${dashboard.stats.recentlyCreated} created in this period`} glyph="◷" tone="amber" />
        </section>

        <section className="tw-notes-dashboard-primary-grid">
          <div className="tw-notes-dashboard-panel tw-notes-dashboard-storage-panel">
            <PanelHeading eyebrow="STORAGE COMPOSITION" title={projectFilter === "all" ? "Where your notes live" : `${selectedProject?.name ?? "Project"} storage`} detail={projectFilter === "all" ? "Compare the current Markdown footprint across projects." : "Explore the documents that make up this project's storage."} />
            <div className="tw-notes-dashboard-chart-toolbar">
              <div className="tw-notes-dashboard-chart-tabs">{CHART_MODES.map((mode) => <button type="button" key={mode.id} className={chartMode === mode.id ? "is-active" : ""} onClick={() => setChartMode(mode.id)}>{mode.label}</button>)}</div>
              {projectFilter !== "all" && <button type="button" className="tw-notes-dashboard-back" onClick={() => setProjectFilter("all")}>← All projects</button>}
            </div>
            {chartMode === "treemap" && <div className="tw-notes-treemap" role="group" aria-label="Project note storage treemap">{treemap.map((tile) => <button type="button" key={tile.id} className="tw-notes-treemap-tile" style={{ left: `${tile.x}%`, top: `${tile.y}%`, width: `${tile.width}%`, height: `${tile.height}%`, background: tile.color }} title={`${tile.name} · ${tile.noteCount} note${tile.noteCount === 1 ? "" : "s"} · ${formatNotesBytes(tile.sizeBytes)}`} onClick={() => { if (projectFilter === "all") setProjectFilter(tile.id); else if (tile.note) void openNote(tile.note); }}><span>{tile.name}</span><small>{formatNotesBytes(tile.sizeBytes)}</small><i>{tile.noteCount} {tile.noteCount === 1 ? "note" : "notes"}</i></button>)}</div>}
            {chartMode === "donut" && <DonutChart groups={visualizationGroups} total={dashboard.stats.totalSizeBytes} centerLabel={projectFilter === "all" ? "PROJECT STORAGE" : "NOTE STORAGE"} />}
            {chartMode === "sunburst" && <SunburstChart groups={visualizationGroups} total={dashboard.stats.totalSizeBytes} centerLabel={projectFilter === "all" ? "PROJECT NOTES" : "DOCUMENTS"} />}
            {chartMode === "bar" && <ProjectBars groups={visualizationGroups} total={dashboard.stats.totalSizeBytes} onSelect={(id) => { if (projectFilter === "all") setProjectFilter(id); else { const note = currentProjectGroup?.notes.find((item) => item.id === id); if (note) void openNote(note); } }} />}
            <div className="tw-notes-dashboard-chart-footnote">{projectFilter === "all" ? "Select a project block to inspect its individual notes." : "Select a document block to open its Markdown file in Obsidian."} Areas represent current file size.</div>
          </div>

          <aside className="tw-notes-dashboard-side-stack">
            <div className="tw-notes-dashboard-panel tw-notes-dashboard-insight-panel">
              <PanelHeading eyebrow="STORAGE LEADER" title="Largest project" detail="The project occupying the most note storage." />
              {topProject ? <button type="button" className="tw-notes-dashboard-leader" onClick={() => topProject.unresolved ? undefined : onOpenProject(topProject.id)}>
                <span className="tw-notes-dashboard-leader-dot" style={{ background: topProject.color }} />
                <span className="tw-notes-dashboard-leader-copy"><strong>{topProject.name}</strong><small>{topProject.noteCount} documents · {topProject.unresolved ? "project unavailable" : topProject.archived ? "archived project" : "open project"}</small></span>
                <b>{formatNotesBytes(topProject.sizeBytes)}</b>
              </button> : <p className="tw-notes-dashboard-muted">No project storage data.</p>}
              {topProject && <div className="tw-notes-dashboard-share-track"><span style={{ width: `${Math.max(1, topProject.sizeBytes / Math.max(1, dashboard.stats.totalSizeBytes) * 100)}%`, background: topProject.color }} /></div>}
            </div>

            <div className="tw-notes-dashboard-panel tw-notes-dashboard-health-panel">
              <PanelHeading eyebrow="DOCUMENT HEALTH" title="Relationship integrity" detail="Project links are read from each Markdown file's stable ID." />
              <div className="tw-notes-dashboard-health-row"><span className={dashboard.stats.unresolvedProjectNotes ? "is-warning" : "is-good"}>{dashboard.stats.unresolvedProjectNotes ? "!" : "✓"}</span><div><strong>{dashboard.stats.unresolvedProjectNotes} unresolved project links</strong><small>Notes whose project ID is not present in Achernus.</small></div></div>
              <div className="tw-notes-dashboard-health-row"><span className={dashboard.stats.duplicateNoteIds ? "is-warning" : "is-good"}>{dashboard.stats.duplicateNoteIds ? "!" : "✓"}</span><div><strong>{dashboard.stats.duplicateNoteIds} duplicate note IDs</strong><small>Multiple files carrying the same note identity.</small></div></div>
              <div className="tw-notes-dashboard-health-foot">General notes and unrelated vault files are intentionally outside these checks.</div>
            </div>

            <div className="tw-notes-dashboard-panel tw-notes-dashboard-category-panel">
              <PanelHeading eyebrow="DOCUMENT CATEGORIES" title="Storage by category" detail="Only project-linked documents are included." />
              {dashboard.categoryBreakdown.slice(0, 5).map((category, index) => <div className="tw-notes-dashboard-category-row" key={category.name}><div><span>{category.name}</span><small>{category.noteCount} notes</small></div><b>{formatNotesBytes(category.sizeBytes)}</b><div className="tw-notes-dashboard-category-track"><span style={{ width: `${category.sizeBytes / maxCategoryBytes * 100}%` }} /></div></div>)}
            </div>
          </aside>
        </section>

        <section className="tw-notes-dashboard-secondary-grid">
          <div className="tw-notes-dashboard-panel tw-notes-dashboard-growth-panel">
            <PanelHeading eyebrow="DOCUMENT GROWTH" title="Storage by creation month" detail="Current file sizes grouped by the month each surviving note was created." />
            <GrowthChart months={dashboard.growthMonths} maxBytes={maxMonthBytes} />
            <div className="tw-notes-dashboard-chart-footnote">This is a current-file view, not a historical storage snapshot. Deleted documents are not reconstructed.</div>
          </div>
          <div className="tw-notes-dashboard-panel tw-notes-dashboard-activity-panel">
            <PanelHeading eyebrow="DOCUMENT ACTIVITY" title="Last 13 weeks" detail="Current notes grouped by their last-modified date." />
            <ActivityHeatmap days={dashboard.activityDays} />
            <div className="tw-notes-dashboard-heatmap-legend"><span>Less</span>{[0, 1, 2, 3, 4].map((level) => <i key={level} className={`level-${level}`} />)}<span>More</span></div>
            <div className="tw-notes-dashboard-activity-summary"><strong>{dashboard.stats.recentlyUpdated}</strong><span>documents updated in the last 7 days</span></div>
          </div>
        </section>

        <section className="tw-notes-dashboard-lower-grid">
          <div className="tw-notes-dashboard-panel tw-notes-dashboard-largest-panel">
            <div className="tw-notes-dashboard-panel-heading tw-notes-dashboard-table-heading"><PanelHeading eyebrow="SPACE CONSUMPTION" title="Largest documents" detail="Find the Markdown notes using the most storage." /><div className="tw-notes-dashboard-table-tools"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search documents…" aria-label="Search largest documents"/><select value={tableSort} onChange={(event) => setTableSort(event.target.value as "size" | "updated")} aria-label="Sort documents"><option value="size">By size</option><option value="updated">By modified</option></select><select value={tableLimit} onChange={(event) => setTableLimit(Number(event.target.value) as 10 | 20 | 50)} aria-label="Number of documents"><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option></select></div></div>
            <div className="tw-notes-dashboard-document-list">{largestNotes.map((note, index) => {
              const projectName = projectById.get(note.projectId ?? "")?.name ?? "Unavailable project";
              return <button type="button" className="tw-notes-dashboard-document-row" key={`${note.id}-${note.filePath}-${index}`} onClick={() => void openNote(note)}><span className="tw-notes-dashboard-document-rank">{String(index + 1).padStart(2, "0")}</span><span className="tw-notes-dashboard-document-icon">▤</span><span className="tw-notes-dashboard-document-copy"><strong>{note.title}</strong><small>{projectName} · {note.category}</small></span><span className="tw-notes-dashboard-document-date">{formatDate(note.updatedAt)}</span><b>{formatNotesBytes(note.sizeBytes)}</b></button>;
            })}{largestNotes.length === 0 && <div className="tw-notes-dashboard-inline-empty">No documents match this search.</div>}</div>
          </div>
          <div className="tw-notes-dashboard-panel tw-notes-dashboard-recent-panel">
            <PanelHeading eyebrow="RECENT DOCUMENT ACTIVITY" title="Recently modified" detail="Open a document directly in Obsidian." />
            <div className="tw-notes-dashboard-recent-list">{dashboard.recentNotes.slice(0, 7).map((note) => <button type="button" className="tw-notes-dashboard-recent-row" key={`${note.id}-${note.filePath}`} onClick={() => void openNote(note)}><span className="tw-notes-dashboard-recent-icon">▤</span><span><strong>{note.title}</strong><small>{projectById.get(note.projectId ?? "")?.name ?? "Unavailable project"}</small></span><time>{formatRelative(note.updatedAt)}</time></button>)}</div>
            {largest && <div className="tw-notes-dashboard-largest-highlight"><span>Largest individual file</span><strong>{largest.title}</strong><b>{formatNotesBytes(largest.sizeBytes)}</b></div>}
          </div>
        </section>

        {dashboard.stats.unresolvedProjectNotes > 0 && <div className="tw-notes-dashboard-warning"><span>!</span><div><strong>{dashboard.stats.unresolvedProjectNotes} project-linked notes refer to unavailable projects.</strong><p>They remain included in storage totals because their Markdown files still contain a project ID. Review the project relationship before moving or deleting them.</p></div></div>}
      </>}
      <div className="tw-notes-dashboard-footnote">Indexed scope: Markdown files carrying <code>achernus_project_id</code>. File sizes are read from the vault's current file stats. Attachments, general notes and unrelated vault files are excluded.</div>
    </div>
  );
}

function Kpi({ label, value, detail, glyph, tone }: { label: string; value: string; detail: string; glyph: string; tone: string }) {
  return <article className={`tw-notes-dashboard-kpi tone-${tone}`}><div><span>{label}</span><i>{glyph}</i></div><strong>{value}</strong><small>{detail}</small><b /></article>;
}

function PanelHeading({ eyebrow, title, detail }: { eyebrow: string; title: string; detail: string }) {
  return <div className="tw-notes-dashboard-panel-heading"><span>{eyebrow}</span><h2>{title}</h2><p>{detail}</p></div>;
}

function DonutChart({ groups, total, centerLabel }: { groups: Array<{ id: string; name: string; color: string; sizeBytes: number; noteCount: number }>; total: number; centerLabel: string }) {
  let cursor = 0;
  const items = groups.map((group) => {
    const weight = group.sizeBytes > 0 ? group.sizeBytes : Math.max(1, group.noteCount);
    const angle = groups.reduce((sum, item) => sum + (item.sizeBytes > 0 ? item.sizeBytes : Math.max(1, item.noteCount)), 0) ? weight / groups.reduce((sum, item) => sum + (item.sizeBytes > 0 ? item.sizeBytes : Math.max(1, item.noteCount)), 0) * 359.8 : 0;
    const segment = { ...group, start: cursor, end: cursor + angle };
    cursor += angle;
    return segment;
  });
  return <div className="tw-notes-dashboard-donut-layout"><svg viewBox="0 0 220 220" role="img" aria-label="Storage distribution by project">{items.map((item) => <path key={item.id} d={ringPath(item.start, item.end, 90, 58, 110, 110)} fill={item.color}><title>{item.name}: {formatNotesBytes(item.sizeBytes)}</title></path>)}</svg><div className="tw-notes-dashboard-donut-center"><strong>{formatNotesBytes(total)}</strong><span>{centerLabel}</span></div><div className="tw-notes-dashboard-legend">{groups.slice(0, 8).map((group) => <div key={group.id}><i style={{ background: group.color }}/><span>{group.name}</span><b>{formatNotesBytes(group.sizeBytes)}</b></div>)}</div></div>;
}

function SunburstChart({ groups, total, centerLabel }: { groups: NotesChartGroup[]; total: number; centerLabel: string }) {
  const totalWeight = groups.reduce((sum, group) => sum + groupWeight(group), 0) || 1;
  let cursor = 0;
  const segments: Array<{ key: string; path: string; color: string; label: string; size: number }> = [];
  for (const group of groups) {
    const projectAngle = groupWeight(group) / totalWeight * 359.8;
    const projectStart = cursor;
    const projectEnd = cursor + projectAngle;
    segments.push({ key: `project-${group.id}`, path: ringPath(projectStart, projectEnd, 62, 34, 110, 110), color: group.color, label: group.name, size: group.sizeBytes });
    const noteWeights = group.notes.reduce((sum, note) => sum + Math.max(1, note.sizeBytes ?? 0), 0) || 1;
    let noteCursor = projectStart;
    for (const note of group.notes) {
      const noteAngle = projectAngle * (Math.max(1, note.sizeBytes ?? 0) / noteWeights);
      segments.push({ key: `note-${group.id}-${note.id}-${noteCursor}`, path: ringPath(noteCursor, noteCursor + noteAngle, 96, 65, 110, 110), color: group.color, label: note.title, size: note.sizeBytes ?? 0 });
      noteCursor += noteAngle;
    }
    cursor = projectEnd;
  }
  return <div className="tw-notes-dashboard-sunburst-layout"><svg viewBox="0 0 220 220" role="img" aria-label="Project and note storage sunburst">{segments.map((segment) => <path key={segment.key} d={segment.path} fill={segment.color} fillOpacity={segment.key.startsWith("note-") ? 0.58 : 0.96} stroke="var(--tw-surface)" strokeWidth="1.3"><title>{segment.label}: {formatNotesBytes(segment.size)}</title></path>)}</svg><div className="tw-notes-dashboard-donut-center"><strong>{formatNotesBytes(total)}</strong><span>{centerLabel}</span></div><div className="tw-notes-dashboard-chart-footnote">Inner ring: projects · Outer ring: individual notes</div></div>;
}

function ProjectBars({ groups, total, onSelect }: { groups: Array<{ id: string; name: string; color: string; sizeBytes: number; noteCount: number }>; total: number; onSelect: (id: string) => void }) {
  const max = Math.max(1, ...groups.map((group) => group.sizeBytes));
  return <div className="tw-notes-dashboard-project-bars">{groups.map((group) => <button type="button" key={group.id} className="tw-notes-dashboard-project-bar" onClick={() => onSelect(group.id)}><span className="tw-notes-dashboard-project-bar-head"><strong>{group.name}</strong><small>{group.noteCount} notes · {formatNotesBytes(group.sizeBytes)} · {total > 0 ? (group.sizeBytes / total * 100).toFixed(1) : "0.0"}%</small></span><span className="tw-notes-dashboard-project-bar-track"><i style={{ width: `${Math.max(group.sizeBytes > 0 ? 1 : 0, group.sizeBytes / max * 100)}%`, background: group.color }}/></span></button>)}</div>;
}

function GrowthChart({ months, maxBytes }: { months: Array<{ key: string; label: string; noteCount: number; createdBytes: number; cumulativeBytes: number; cumulativeNotes: number }>; maxBytes: number }) {
  const width = 720;
  const height = 150;
  const points = months.map((month, index) => ({ x: months.length <= 1 ? width / 2 : index / (months.length - 1) * (width - 24) + 12, y: height - 16 - month.cumulativeBytes / maxBytes * (height - 34), month }));
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = points.length ? `12,${height - 16} ${line} ${points[points.length - 1].x},${height - 16}` : "";
  return <div className="tw-notes-dashboard-growth-chart"><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Current storage by note creation month"><defs><linearGradient id="tw-notes-growth-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--tw-accent)" stopOpacity=".32"/><stop offset="100%" stopColor="var(--tw-accent)" stopOpacity="0"/></linearGradient></defs><line x1="12" y1="36" x2={width - 12} y2="36"/><line x1="12" y1="90" x2={width - 12} y2="90"/><line x1="12" y1={height - 16} x2={width - 12} y2={height - 16}/><polygon points={area} fill="url(#tw-notes-growth-fill)"/><polyline points={line} fill="none" stroke="var(--tw-accent-light)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{points.map((point) => <g key={point.month.key}><circle cx={point.x} cy={point.y} r="3.5" fill="var(--tw-accent-light)"><title>{point.month.label}: {formatNotesBytes(point.month.cumulativeBytes)} cumulative current file size</title></circle></g>)}</svg><div className="tw-notes-dashboard-growth-labels">{months.map((month) => <span key={month.key}>{month.label}</span>)}</div><div className="tw-notes-dashboard-growth-current"><strong>{formatNotesBytes(months[months.length - 1]?.cumulativeBytes ?? 0)}</strong><span>Current size of notes created in the last 12 months</span></div></div>;
}

function ActivityHeatmap({ days }: { days: Array<{ date: string; count: number; isFuture: boolean }> }) {
  const max = Math.max(1, ...days.map((day) => day.count));
  return <div className="tw-notes-dashboard-heatmap-wrap"><div className="tw-notes-dashboard-weekdays"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div><div className="tw-notes-dashboard-heatmap-grid">{days.map((day) => {
    const level = day.count === 0 ? 0 : Math.min(4, Math.max(1, Math.ceil(day.count / max * 4)));
    return <i key={day.date} className={`level-${level} ${day.isFuture ? "is-future" : ""}`} title={`${day.date}: ${day.count} document${day.count === 1 ? "" : "s"} last modified`} />;
  })}</div></div>;
}

function ringPath(start: number, end: number, outer: number, inner: number, cx: number, cy: number): string {
  const safeEnd = Math.min(end, start + 359.8);
  const largeArc = safeEnd - start > 180 ? 1 : 0;
  const point = (radius: number, angle: number) => {
    const radians = (angle - 90) * Math.PI / 180;
    return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
  };
  const a = point(outer, start); const b = point(outer, safeEnd);
  const c = point(inner, safeEnd); const d = point(inner, start);
  return `M ${a.x} ${a.y} A ${outer} ${outer} 0 ${largeArc} 1 ${b.x} ${b.y} L ${c.x} ${c.y} A ${inner} ${inner} 0 ${largeArc} 0 ${d.x} ${d.y} Z`;
}

function groupWeight(group: { sizeBytes: number; noteCount: number }): number {
  return group.sizeBytes > 0 ? group.sizeBytes : Math.max(1, group.noteCount);
}

function colorVariant(color: string, index: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  if (!match) return color;
  const hex = match[1];
  const channels = [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
  const target = index % 2 === 0 ? 255 : 16;
  const amount = 0.12 + (index % 5) * 0.075;
  return `#${channels.map((channel) => Math.round(channel + (target - channel) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function formatDate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatRelative(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "—";
  const days = Math.max(0, Math.floor((Date.now() - value) / 86400000));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return formatDate(value);
}
