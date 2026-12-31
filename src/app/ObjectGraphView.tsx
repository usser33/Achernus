import React, { useEffect, useMemo, useState } from "react";
import type { ObjectGraphService } from "../domain/object-graph/ObjectGraphService";
import { getObjectGraphTypeLabel, layoutGraphNodes } from "../domain/object-graph/object-graph.mjs";
import type { ObjectGraphNodeType, ObjectGraphSnapshot } from "../domain/object-graph/object-graph.mjs";
import type { ObjectGraphSettings } from "../domain/object-graph/object-graph-settings.mjs";

interface Props {
  service: ObjectGraphService;
  settings: ObjectGraphSettings;
  onChangeSettings: (settings: ObjectGraphSettings) => Promise<void>;
}

const GRAPH_FILTERS: Array<{ value: ObjectGraphNodeType | "all"; label: string }> = [
  { value: "all", label: "All objects" },
  { value: "task", label: "Tasks" },
  { value: "project", label: "Projects" },
  { value: "goal", label: "Goals" },
  { value: "habit", label: "Habits" },
  { value: "board", label: "Boards" }
];

export function ObjectGraphView({ service, settings, onChangeSettings }: Props) {
  const [snapshot, setSnapshot] = useState<ObjectGraphSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ObjectGraphNodeType | "all">("all");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!settings.enabled) {
      setSnapshot(null);
      setSelectedNodeId(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void service.buildNativeGraph({ includeArchived: settings.includeArchived })
      .then((result) => {
        if (!active) return;
        setSnapshot(result);
        setSelectedNodeId(null);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Qubit Graph could not read native workspace objects.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [service, settings.enabled, settings.includeArchived, reloadToken]);

  const filteredNodes = useMemo(() => {
    if (!snapshot) return [];
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return snapshot.nodes.filter((node) => {
      if (filter !== "all" && node.type !== filter) return false;
      if (!normalizedQuery) return true;
      return `${node.title} ${node.subtitle} ${node.status} ${node.recordId}`.toLocaleLowerCase().includes(normalizedQuery);
    });
  }, [snapshot, filter, query]);

  const visibleNodes = filteredNodes.slice(0, settings.visibleNodeLimit);
  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((node) => node.id)), [visibleNodes]);
  const positions = useMemo(() => layoutGraphNodes(visibleNodes), [visibleNodes]);
  const positionById = useMemo(() => new Map(positions.map((point) => [point.node.id, point])), [positions]);
  const visibleEdges = (snapshot?.edges ?? []).filter((edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target));
  const selectedNode = snapshot?.nodes.find((node) => node.id === selectedNodeId) ?? null;

  const updateSettings = (patch: Partial<ObjectGraphSettings>) => {
    void onChangeSettings({ ...settings, ...patch });
  };

  if (!settings.enabled) {
    return (
      <section className="tw-object-graph tw-object-graph-setup">
        <div className="tw-object-graph-setup-mark" aria-hidden="true">Q</div>
        <div className="tw-object-graph-eyebrow">ACHERNUS / RELATIONSHIP ENGINE</div>
        <h1>Qubit Graph</h1>
        <p className="tw-object-graph-lead">A unified relationship layer for structured Achernus objects and the Obsidian Vault.</p>
        <div className="tw-object-graph-setup-grid">
          <div><strong>Native Graph</strong><span>Tasks, projects, goals, habits and boards.</span></div>
          <div><strong>Vault Graph</strong><span>Markdown notes, wikilinks and backlinks — not indexed in this first stage.</span></div>
          <div><strong>Hybrid projection</strong><span>Connect both sources without moving or rewriting the original records.</span></div>
        </div>
        <div className="tw-object-graph-setup-footer">
          <div><span className="tw-object-graph-status-dot" /> OFF BY DEFAULT · NO GRAPH INDEX RUNNING</div>
          <button type="button" className="tw-object-graph-primary" onClick={() => updateSettings({ enabled: true })}>Enable Native Graph <span aria-hidden="true">↗</span></button>
        </div>
        <p className="tw-object-graph-footnote">Enabling this stage reads native Achernus records only. Vault indexing will require a separate scope choice and explicit start action.</p>
      </section>
    );
  }

  return (
    <section className="tw-object-graph">
      <header className="tw-object-graph-header">
        <div>
          <div className="tw-object-graph-eyebrow">ACHERNUS / HYBRID KNOWLEDGE GRAPH</div>
          <h1>Qubit Graph</h1>
          <p>Explore relationships between your native workspace objects.</p>
        </div>
        <div className="tw-object-graph-header-actions">
          <span className="tw-object-graph-layer-pill">NATIVE LAYER</span>
          <button type="button" className="tw-object-graph-secondary" onClick={() => updateSettings({ enabled: false })}>Disable Native Graph</button>
          <button type="button" className="tw-object-graph-secondary" onClick={() => setReloadToken((value) => value + 1)} disabled={loading}>↻ Refresh</button>
        </div>
      </header>

      <div className="tw-object-graph-controls">
        <label className="tw-object-graph-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter objects..." aria-label="Filter graph objects" /></label>
        <label className="tw-object-graph-filter"><span>TYPE</span><select value={filter} onChange={(event) => setFilter(event.target.value as ObjectGraphNodeType | "all")}>{GRAPH_FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label className="tw-object-graph-toggle"><input type="checkbox" checked={settings.includeArchived} onChange={(event) => updateSettings({ includeArchived: event.target.checked })} /><span>Include archived</span></label>
      </div>

      <div className="tw-object-graph-metrics">
        <div><span>NODES</span><strong>{snapshot?.counts.nodes ?? "—"}</strong></div>
        <div><span>RELATIONSHIPS</span><strong>{snapshot?.counts.edges ?? "—"}</strong></div>
        <div><span>VISIBLE</span><strong>{visibleNodes.length}{filteredNodes.length > visibleNodes.length ? ` / ${filteredNodes.length}` : ""}</strong></div>
        <div className="tw-object-graph-limit"><label htmlFor="tw-object-graph-limit">VISIBLE NODE LIMIT <strong>{settings.visibleNodeLimit}</strong></label><input id="tw-object-graph-limit" type="range" min="60" max="300" step="20" value={settings.visibleNodeLimit} onChange={(event) => updateSettings({ visibleNodeLimit: Number(event.target.value) })} /></div>
      </div>

      <div className="tw-object-graph-vault-note">
        <span className="tw-object-graph-status-dot is-muted" />
        <div><strong>Vault Graph is not indexed</strong><span>This graph view has not scanned your Markdown files. Vault indexing remains a separate, explicit opt-in step.</span></div>
      </div>

      {error && <div className="tw-object-graph-error" role="alert">{error}</div>}
      {loading && <div className="tw-object-graph-loading"><span className="tw-object-graph-spinner" />Building native graph projection…</div>}

      {!loading && snapshot && (
        <div className="tw-object-graph-workspace">
          <div className="tw-object-graph-canvas">
            {visibleNodes.length === 0 ? (
              <div className="tw-object-graph-empty">{query || filter !== "all" ? "No objects match this filter." : "No native objects are available yet."}</div>
            ) : (
              <svg viewBox="0 0 1000 640" role="img" aria-label={`Graph with ${visibleNodes.length} visible objects and ${visibleEdges.length} relationships`}>
                <defs><pattern id="tw-object-graph-grid" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" className="tw-object-graph-grid-dot" /></pattern></defs>
                <rect width="1000" height="640" fill="url(#tw-object-graph-grid)" />
                {visibleEdges.map((edge) => {
                  const from = positionById.get(edge.source);
                  const to = positionById.get(edge.target);
                  if (!from || !to) return null;
                  return <line key={edge.id} x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="tw-object-graph-edge" />;
                })}
                {positions.map(({ node, x, y }) => (
                  <g key={node.id} className={`tw-object-graph-node is-${node.type} ${selectedNodeId === node.id ? "is-selected" : ""}`} role="button" tabIndex={0} aria-label={`${node.type}: ${node.title}`} aria-pressed={selectedNodeId === node.id} onClick={() => setSelectedNodeId(node.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedNodeId(node.id); } }}>
                    <circle cx={x} cy={y} r={selectedNodeId === node.id ? 10 : 7} style={node.color ? { fill: node.color } : undefined} />
                    <text x={x} y={y + 23} textAnchor="middle">{node.title.length > 20 ? `${node.title.slice(0, 18)}…` : node.title}</text>
                    <title>{`${node.title} · ${node.subtitle} · ${node.status}`}</title>
                  </g>
                ))}
              </svg>
            )}
          </div>
          <aside className="tw-object-graph-inspector">
            <div className="tw-object-graph-inspector-title">OBJECT INSPECTOR</div>
            {selectedNode ? (
              <>
                <span className={`tw-object-graph-type is-${selectedNode.type}`}>{selectedNode.type.toUpperCase()}</span>
                <h2>{selectedNode.title}</h2><p>{selectedNode.subtitle}</p>
                <div className="tw-object-graph-inspector-row"><span>STATUS</span><strong>{selectedNode.status || "—"}</strong></div>
                <div className="tw-object-graph-inspector-row"><span>RECORD ID</span><code>{selectedNode.recordId}</code></div>
                <div className="tw-object-graph-inspector-row"><span>NAMESPACE</span><code>{selectedNode.id.split(":").slice(0, 2).join(":")}</code></div>
              </>
            ) : <div className="tw-object-graph-inspector-empty">Select a node to inspect its source object.</div>}
            <div className="tw-object-graph-legend">{GRAPH_FILTERS.filter((item) => item.value !== "all").map((item) => <div key={item.value}><i className={`is-${item.value}`} /><span>{item.label}</span></div>)}</div>
          </aside>
        </div>
      )}

      <footer className="tw-object-graph-footer">READ-ONLY PROJECTION <span>·</span> SOURCE RECORDS ARE NOT MODIFIED <span>·</span> NO CONTINUOUS FORCE SIMULATION</footer>
    </section>
  );
}
