import { analyzeObjectGraphStatistics } from "./object-graph-statistics.mjs";

export const OBJECT_GRAPH_ANALYTICS_HISTORY_LIMIT = 120;

const list = (value) => Array.isArray(value) ? value : [];
const object = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const nonNegative = (value) => Math.max(0, finite(value));
const text = (value, fallback = "") => typeof value === "string" ? value.slice(0, 180) : fallback;
const DISTRIBUTION_KEYS = [
  "degreeBuckets", "byObjectType", "bySource", "byStatus",
  "byRelationshipCategory", "byRelationshipOrigin", "byRelationshipType"
];
const METRIC_KEYS = [
  "objectCount", "relationshipCount", "uniqueRelationshipCount", "duplicateRelationshipCount",
  "outOfScopeRelationshipCount", "selfLoopCount", "connectedObjectCount", "isolatedObjectCount",
  "connectedObjectShare", "averageDegree", "medianDegree", "p95Degree", "maxDegree",
  "averageInDegree", "averageOutDegree", "density", "componentCount",
  "largestComponentSize", "largestComponentShare"
];

function normalizeDistribution(value) {
  return list(value).slice(0, 80).map((item) => ({
    key: text(item?.key),
    label: text(item?.label, text(item?.key, "Other")),
    count: nonNegative(item?.count),
    share: Math.max(0, Math.min(1, finite(item?.share)))
  })).filter((item) => item.key.length > 0);
}

function normalizeSnapshot(value) {
  const source = object(value);
  const id = text(source.id);
  const capturedAt = finite(source.capturedAt, NaN);
  if (!id || !Number.isFinite(capturedAt) || capturedAt <= 0) return null;
  const rawMetrics = object(source.metrics);
  const metrics = {};
  for (const key of METRIC_KEYS) {
    const number = finite(rawMetrics[key], NaN);
    if (!Number.isFinite(number)) return null;
    metrics[key] = number;
  }
  const rawDistributions = object(source.distributions);
  const distributions = {};
  for (const key of DISTRIBUTION_KEYS) distributions[key] = normalizeDistribution(rawDistributions[key]);
  const rawScope = object(source.scope);
  return {
    id,
    capturedAt,
    label: text(source.label, "Graph snapshot") || "Graph snapshot",
    scope: {
      objectType: text(rawScope.objectType, "all"),
      relationshipCategory: text(rawScope.relationshipCategory, "all"),
      relationshipOrigin: text(rawScope.relationshipOrigin, "all"),
      relationshipType: text(rawScope.relationshipType, "all"),
      visibleNodeLimit: Math.max(1, Math.min(1000, Math.floor(finite(rawScope.visibleNodeLimit, 180)))),
      includeArchived: rawScope.includeArchived === true,
      vaultEnabled: rawScope.vaultEnabled === true,
      vaultScope: text(rawScope.vaultScope, "none")
    },
    metrics,
    distributions
  };
}

/** Sanitize local, summary-only graph history. No node names or record payloads are retained. */
export function normalizeObjectGraphAnalyticsHistory(value) {
  const source = object(value);
  const byId = new Map();
  for (const raw of list(source.snapshots)) {
    const snapshot = normalizeSnapshot(raw);
    if (snapshot) byId.set(snapshot.id, snapshot);
  }
  const snapshots = [...byId.values()]
    .sort((a, b) => a.capturedAt - b.capturedAt || a.id.localeCompare(b.id))
    .slice(-OBJECT_GRAPH_ANALYTICS_HISTORY_LIMIT);
  return { version: 1, snapshots };
}

/** Capture aggregate graph metrics and distributions without persisting object records or titles. */
export function createObjectGraphAnalyticsSnapshot(nodes, edges, options = {}) {
  const capturedAt = finite(options.capturedAt, Date.now());
  const id = text(options.id, `graph-${capturedAt.toString(36)}`);
  const statistics = analyzeObjectGraphStatistics(nodes, edges);
  const metrics = {};
  for (const key of METRIC_KEYS) metrics[key] = statistics[key];
  const distributions = {};
  for (const key of DISTRIBUTION_KEYS) {
    distributions[key] = statistics[key].map((item) => ({
      key: item.key,
      label: item.label,
      count: item.count,
      share: item.share
    }));
  }
  return normalizeSnapshot({
    id,
    capturedAt,
    label: text(options.label, "Graph snapshot"),
    scope: object(options.scope),
    metrics,
    distributions
  });
}

/** Append and retain the newest bounded set of snapshots. */
export function appendObjectGraphAnalyticsSnapshot(history, snapshot) {
  const current = normalizeObjectGraphAnalyticsHistory(history);
  const safeSnapshot = normalizeSnapshot(snapshot);
  if (!safeSnapshot) return current;
  const snapshots = current.snapshots.filter((item) => item.id !== safeSnapshot.id);
  snapshots.push(safeSnapshot);
  snapshots.sort((a, b) => a.capturedAt - b.capturedAt || a.id.localeCompare(b.id));
  return { version: 1, snapshots: snapshots.slice(-OBJECT_GRAPH_ANALYTICS_HISTORY_LIMIT) };
}

export function removeObjectGraphAnalyticsSnapshot(history, snapshotId) {
  const current = normalizeObjectGraphAnalyticsHistory(history);
  return { version: 1, snapshots: current.snapshots.filter((item) => item.id !== snapshotId) };
}

const COMPARISON_METRICS = [
  ["objectCount", "Objects", "count"],
  ["relationshipCount", "Relationships", "count"],
  ["uniqueRelationshipCount", "Unique relationships", "count"],
  ["connectedObjectCount", "Connected objects", "count"],
  ["isolatedObjectCount", "Isolated objects", "count"],
  ["averageDegree", "Average degree", "decimal"],
  ["density", "Network density", "percent"],
  ["componentCount", "Components", "count"],
  ["largestComponentSize", "Largest component", "count"],
  ["largestComponentShare", "Largest component share", "percent"],
  ["averageInDegree", "Average incoming degree", "decimal"],
  ["averageOutDegree", "Average outgoing degree", "decimal"]
];

export function compareObjectGraphAnalyticsSnapshots(olderSnapshot, newerSnapshot) {
  const older = normalizeSnapshot(olderSnapshot);
  const newer = normalizeSnapshot(newerSnapshot);
  if (!older || !newer) return { valid: false, older: null, newer: null, metrics: [], distributions: [] };
  const metrics = COMPARISON_METRICS.map(([key, label, format]) => {
    const before = older.metrics[key];
    const after = newer.metrics[key];
    return { key, label, format, before, after, delta: after - before, percentChange: before === 0 ? null : (after - before) / Math.abs(before) };
  });
  const distributions = DISTRIBUTION_KEYS.map((key) => {
    const beforeRows = new Map(older.distributions[key].map((row) => [row.key, row]));
    const afterRows = new Map(newer.distributions[key].map((row) => [row.key, row]));
    const keys = new Set([...beforeRows.keys(), ...afterRows.keys()]);
    const rows = [...keys].map((id) => {
      const before = beforeRows.get(id);
      const after = afterRows.get(id);
      return {
        key: id,
        label: after?.label ?? before?.label ?? id,
        before: before?.count ?? 0,
        after: after?.count ?? 0,
        delta: (after?.count ?? 0) - (before?.count ?? 0)
      };
    }).filter((row) => row.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.label.localeCompare(b.label));
    return { key, rows };
  });
  return { valid: true, older, newer, metrics, distributions };
}

/** Build historical values in chronological order for a supported numeric metric. */
export function buildObjectGraphAnalyticsTrend(history, metric = "objectCount") {
  const key = METRIC_KEYS.includes(metric) ? metric : "objectCount";
  const snapshots = normalizeObjectGraphAnalyticsHistory(history).snapshots;
  return {
    metric: key,
    points: snapshots.map((snapshot) => ({
      id: snapshot.id,
      capturedAt: snapshot.capturedAt,
      label: snapshot.label,
      value: snapshot.metrics[key]
    }))
  };
}
