import React, { useEffect, useMemo, useState } from "react";
import type { ActivityRecord } from "../core/models/entities";
import type { ActivityHistoryService } from "../domain/activity/ActivityHistoryService";

interface Props { service: ActivityHistoryService; }

const ACTION_LABELS: Record<string, string> = {
  "task.created": "Task created", "task.updated": "Task updated", "task.status-changed": "Status changed",
  "task.archived": "Task archived", "task.restored": "Task restored", "task.deleted": "Task deleted",
  "task.tags-updated": "Task tags updated", "task.dependencies-updated": "Dependencies updated",
  "task.recurrence-created": "Recurrence added", "task.recurrence-updated": "Recurrence updated", "task.recurrence-removed": "Recurrence removed",
  "project.created": "Project created", "project.updated": "Project updated", "project.archived": "Project archived",
  "project.restored": "Project restored", "project.deleted": "Project deleted", "project.workspace-updated": "Project workspace updated",
  "board.created": "Board created", "board.updated": "Board updated", "board.deleted": "Board deleted",
  "time-entry.started": "Timer started", "time-entry.stopped": "Timer stopped", "time-entry.created": "Time entry added",
  "time-entry.updated": "Time entry updated", "time-entry.deleted": "Time entry deleted",
  "dashboard.created": "Dashboard created", "dashboard.updated": "Dashboard updated", "dashboard.deleted": "Dashboard deleted",
  "dashboard.widget-created": "Dashboard widget added", "dashboard.widget-updated": "Dashboard widget updated", "dashboard.widget-removed": "Dashboard widget removed",
  "tag.created": "Tag created", "saved-view.saved": "Saved view stored", "saved-view.deleted": "Saved view deleted",
  "note.created": "Note created", "note.content-modified": "Note content modified", "note.metadata-updated": "Note properties updated",
  "note.renamed": "Note renamed", "note.deleted": "Note moved to trash", "note.restored": "Note restored", "note.migrated": "Legacy note migrated"
};

export function ActivityHistoryView({ service }: Props) {
  const [entries, setEntries] = useState<ActivityRecord[]>([]);
  const [query, setQuery] = useState("");
  const [entityFilter, setEntityFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setEntries(await service.list(2000));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Activity history could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [service]);

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (entityFilter !== "all" && entry.entityType !== entityFilter) return false;
      if (!normalizedQuery) return true;
      const metadataText = Object.entries(entry.metadata ?? {}).map(([key, value]) => `${key} ${String(value)}`).join(" ");
      return `${entry.action} ${entry.entityId} ${metadataText}`.toLowerCase().includes(normalizedQuery);
    });
  }, [entries, query, entityFilter]);

  const todayCount = entries.filter((entry) => isSameDay(entry.timestamp, Date.now())).length;
  const latestTimestamp = entries[0]?.timestamp;

  return (
    <div className="tw-page tw-activity-page">
      <div className="tw-page-heading tw-activity-heading">
        <div><div className="tw-eyebrow">SYSTEM / AUDIT TRAIL</div><h1>Activity History</h1><p>A chronological record of meaningful changes across your workspace.</p></div>
        <button className="tw-secondary-button" onClick={() => void load()} disabled={loading}>↻ Refresh</button>
      </div>

      <div className="tw-health-metrics tw-activity-metrics">
        <div className="tw-health-metric"><span>RECORDED EVENTS</span><strong>{entries.length.toLocaleString()}</strong><small>Latest 2,000 records</small></div>
        <div className="tw-health-metric"><span>EVENTS TODAY</span><strong>{todayCount.toLocaleString()}</strong><small>Local calendar day</small></div>
        <div className="tw-health-metric"><span>LAST ACTIVITY</span><strong>{latestTimestamp ? formatRelative(latestTimestamp) : "—"}</strong><small>{latestTimestamp ? formatDateTime(latestTimestamp) : "No events recorded"}</small></div>
      </div>

      <div className="tw-activity-toolbar">
        <label className="tw-activity-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search events, names or details…" /></label>
        <select className="tw-field-input" value={entityFilter} onChange={(event) => setEntityFilter(event.target.value)} aria-label="Filter activity by record type">
          <option value="all">All activity</option><option value="task">Tasks</option><option value="project">Projects</option><option value="board">Boards</option><option value="time-entry">Time tracking</option><option value="dashboard">Dashboards</option><option value="note">Notes</option><option value="system">System</option>
        </select>
      </div>

      {error && <div className="tw-error" role="alert">{error}</div>}
      {loading ? <div className="tw-health-empty"><span className="tw-health-empty-icon">◷</span><strong>Loading activity</strong><p>Reading the local activity log.</p></div> : filtered.length === 0 ? (
        <div className="tw-health-empty"><span className="tw-health-empty-icon">⌁</span><strong>{entries.length ? "No matching activity" : "No activity recorded yet"}</strong><p>{entries.length ? "Try another search or filter." : "Achernus will record task, project, board, dashboard, note and time-tracking changes from this version onward. Existing activity is not reconstructed retroactively."}</p></div>
      ) : (
        <div className="tw-activity-list">
          {filtered.map((entry) => {
            const expanded = expandedId === entry.id;
            const title = activityTitle(entry);
            return <article className={`tw-activity-row ${expanded ? "is-expanded" : ""}`} key={entry.id}>
              <span className={`tw-activity-kind kind-${entry.entityType}`}>{entityGlyph(entry.entityType)}</span>
              <button className="tw-activity-main" onClick={() => setExpandedId(expanded ? null : entry.id)} aria-expanded={expanded}>
                <span className="tw-activity-title">{title}</span>
                <span className="tw-activity-description">{entityLabel(entry.entityType)} · {entry.metadata?.title ? String(entry.metadata.title) : entry.metadata?.name ? String(entry.metadata.name) : entry.entityId}</span>
              </button>
              <time className="tw-activity-time" dateTime={Number.isFinite(entry.timestamp) ? new Date(entry.timestamp).toISOString() : undefined}>{formatRelative(entry.timestamp)}</time>
              {expanded && <div className="tw-activity-detail"><div><span>RECORD ID</span><code>{entry.entityId}</code></div><div><span>EXACT TIME</span><strong>{formatDateTime(entry.timestamp)}</strong></div>
                {Object.entries(entry.metadata ?? {}).length > 0 && <div className="tw-activity-meta"><span>EVENT DETAILS</span><dl>{Object.entries(entry.metadata).map(([key, value]) => <React.Fragment key={key}><dt>{humanizeKey(key)}</dt><dd>{formatMetadata(value)}</dd></React.Fragment>)}</dl></div>}
              </div>}
            </article>;
          })}
        </div>
      )}
      {!loading && filtered.length > 0 && <div className="tw-activity-footer">Showing {filtered.length.toLocaleString()} of {entries.length.toLocaleString()} loaded events. The activity log is stored locally in this vault.</div>}
    </div>
  );
}

function activityTitle(entry: ActivityRecord): string { return ACTION_LABELS[entry.action] ?? entry.action.split(".").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" · "); }
function entityLabel(type: string): string { return ({ task: "Task", project: "Project", board: "Board", "time-entry": "Time entry", dashboard: "Dashboard", note: "Note", system: "System" } as Record<string, string>)[type] ?? type; }
function entityGlyph(type: string): string { return ({ task: "✓", project: "▦", board: "▤", "time-entry": "◷", dashboard: "▣", note: "▤", system: "⌘" } as Record<string, string>)[type] ?? "•"; }
function humanizeKey(key: string): string { return key.replace(/([A-Z])/g, " $1").replace(/[-_]/g, " ").replace(/^./, (value) => value.toUpperCase()); }
function formatMetadata(value: unknown): string { return Array.isArray(value) ? value.map(String).join(", ") : typeof value === "object" && value !== null ? JSON.stringify(value) : String(value); }
function formatDateTime(timestamp: number): string { return Number.isFinite(timestamp) ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp)) : "Invalid timestamp"; }
function formatRelative(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return "Invalid date";
  const elapsed = Date.now() - timestamp;
  if (elapsed < 60_000 && elapsed >= 0) return "Just now";
  if (elapsed < 3_600_000 && elapsed >= 0) return `${Math.floor(elapsed / 60_000)}m ago`;
  if (elapsed < 86_400_000 && elapsed >= 0) return `${Math.floor(elapsed / 3_600_000)}h ago`;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(timestamp));
}
function isSameDay(timestamp: number, now: number): boolean {
  if (!Number.isFinite(timestamp)) return false;
  const left = new Date(timestamp); const right = new Date(now);
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate();
}
