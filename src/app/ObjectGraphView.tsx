import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ObjectGraphService } from "../domain/object-graph/ObjectGraphService";
import type { VaultGraphService, VaultGraphProgress } from "../domain/object-graph/VaultGraphService";
import { buildObjectGraphEdgePath, buildObjectGraphHullPath, buildObjectGraphLayout, getObjectGraphConnections, getObjectGraphLabelNodeIds, getObjectGraphTypeLabel, layoutGraphNodes } from "../domain/object-graph/object-graph.mjs";
import type { ObjectGraphNode, ObjectGraphNodeType, ObjectGraphSnapshot } from "../domain/object-graph/object-graph.mjs";
import { mergeObjectGraphSnapshots } from "../domain/object-graph/vault-graph.mjs";
import type { ObjectGraphSettings } from "../domain/object-graph/object-graph-settings.mjs";
import { findObjectGraphRelationshipPath } from "../domain/object-graph/object-graph-pathfinding.mjs";
import { analyzeObjectGraphIntelligence } from "../domain/object-graph/object-graph-intelligence.mjs";
import { analyzeObjectGraphImpact } from "../domain/object-graph/object-graph-impact.mjs";
import { simulateObjectGraphScenario } from "../domain/object-graph/object-graph-scenario.mjs";
import { analyzeObjectGraphStatistics } from "../domain/object-graph/object-graph-statistics.mjs";
import { appendObjectGraphAnalyticsSnapshot, buildObjectGraphAnalyticsTrend, compareObjectGraphAnalyticsSnapshots, createObjectGraphAnalyticsSnapshot, normalizeObjectGraphAnalyticsHistory, removeObjectGraphAnalyticsSnapshot } from "../domain/object-graph/object-graph-history.mjs";
import type { ObjectGraphAnalyticsHistory, ObjectGraphAnalyticsMetric } from "../domain/object-graph/object-graph-history.mjs";
import { buildObjectGraphDependencyFlow, buildObjectGraphStructuralHeatmap, rankObjectGraphCentrality } from "../domain/object-graph/object-graph-visual-analytics.mjs";
import { filterObjectGraphEdges, getObjectGraphNeighborhood, getObjectGraphRelationshipCategoryLabel, getObjectGraphRelationshipFilterOptions, getObjectGraphRelationshipLabel, getObjectGraphRelationshipOriginLabel, OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH } from "../domain/object-graph/object-graph-relationships.mjs";
import { centerGraphViewport, fitGraphViewport, panGraphViewport, zoomGraphViewportAtPoint } from "../domain/object-graph/object-graph-viewport.mjs";
import type { ObjectGraphViewport } from "../domain/object-graph/object-graph-viewport.mjs";

interface Props {
  service: ObjectGraphService;
  vaultService: VaultGraphService;
  settings: ObjectGraphSettings;
  onChangeSettings: (settings: ObjectGraphSettings) => Promise<void>;
  onOpenNode: (node: ObjectGraphNode) => void;
  graphAnalyticsHistory: ObjectGraphAnalyticsHistory;
  onSaveGraphAnalyticsHistory: (history: ObjectGraphAnalyticsHistory) => Promise<void>;
}

const GRAPH_FILTERS: Array<{ value: ObjectGraphNodeType | "all"; label: string }> = [
  { value: "all", label: "All objects" },
  { value: "task", label: "Tasks" },
  { value: "project", label: "Projects" },
  { value: "goal", label: "Global goals" },
  { value: "project-goal", label: "Project goals" },
  { value: "milestone", label: "Milestones" },
  { value: "crm-contact", label: "CRM contacts" },
  { value: "crm-company", label: "CRM companies" },
  { value: "crm-deal", label: "Opportunities" },
  { value: "crm-activity", label: "CRM activities" },
  { value: "habit", label: "Habits" },
  { value: "board", label: "Boards" },
  { value: "note", label: "Vault notes" }
];

const EMPTY_PROGRESS: VaultGraphProgress = { scannedFiles: 0, totalFiles: 0, indexedNodes: 0 };

function canvasViewBoxPoint(svg: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } | null {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  try {
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    return Number.isFinite(local.x) && Number.isFinite(local.y)
      ? { x: local.x, y: local.y }
      : null;
  } catch {
    return null;
  }
}

export function ObjectGraphView({ service, vaultService, settings, onChangeSettings, onOpenNode, graphAnalyticsHistory, onSaveGraphAnalyticsHistory }: Props) {
  const [nativeSnapshot, setNativeSnapshot] = useState<ObjectGraphSnapshot | null>(null);
  const [vaultSnapshot, setVaultSnapshot] = useState<ObjectGraphSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ObjectGraphNodeType | "all">("all");
  const [relationshipCategoryFilter, setRelationshipCategoryFilter] = useState("all");
  const [relationshipOriginFilter, setRelationshipOriginFilter] = useState("all");
  const [relationshipTypeFilter, setRelationshipTypeFilter] = useState("all");
  const [relationshipDirectionFilter, setRelationshipDirectionFilter] = useState<"both" | "incoming" | "outgoing">("both");
  const [explorationMode, setExplorationMode] = useState<"all" | "focus">("all");
  const [neighborhoodDepth, setNeighborhoodDepth] = useState(1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [pathStartId, setPathStartId] = useState<string>("");
  const [pathEndId, setPathEndId] = useState<string>("");
  const [pathDirection, setPathDirection] = useState<"directed" | "both">("directed");
  const [pathRequested, setPathRequested] = useState(false);
  const [impactRootId, setImpactRootId] = useState<string>("");
  const [impactFlow, setImpactFlow] = useState<"dependents" | "prerequisites">("dependents");
  const [impactDepth, setImpactDepth] = useState(3);
  const [impactRequested, setImpactRequested] = useState(false);
  const [scenarioKind, setScenarioKind] = useState<"add-relationship" | "remove-relationship" | "exclude-object">("add-relationship");
  const [scenarioSourceId, setScenarioSourceId] = useState<string>("");
  const [scenarioTargetId, setScenarioTargetId] = useState<string>("");
  const [scenarioRelation, setScenarioRelation] = useState("depends-on");
  const [scenarioEdgeId, setScenarioEdgeId] = useState<string>("");
  const [scenarioNodeId, setScenarioNodeId] = useState<string>("");
  const [scenarioRequested, setScenarioRequested] = useState(false);
  const [visualFlowRootId, setVisualFlowRootId] = useState<string>("");
  const [visualFlowDirection, setVisualFlowDirection] = useState<"dependents" | "prerequisites">("dependents");
  const [visualFlowDepth, setVisualFlowDepth] = useState(4);
  const [visualFlowRequested, setVisualFlowRequested] = useState(false);
  const [centralitySort, setCentralitySort] = useState<"degree" | "inDegree" | "outDegree" | "componentSize" | "degreeCentrality" | "relationshipCount">("degree");
  const [analyticsHistory, setAnalyticsHistory] = useState<ObjectGraphAnalyticsHistory>(() => normalizeObjectGraphAnalyticsHistory(graphAnalyticsHistory));
  const [historySaving, setHistorySaving] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyMetric, setHistoryMetric] = useState<ObjectGraphAnalyticsMetric>("objectCount");
  const [historyOlderId, setHistoryOlderId] = useState<string>("");
  const [historyNewerId, setHistoryNewerId] = useState<string>("");
  const [reloadToken, setReloadToken] = useState(0);
  const [folderChoices, setFolderChoices] = useState<string[]>([]);
  const [folderLoading, setFolderLoading] = useState(false);
  const [folderSearch, setFolderSearch] = useState("");
  const [vaultIndexing, setVaultIndexing] = useState(false);
  const [vaultProgress, setVaultProgress] = useState<VaultGraphProgress>(EMPTY_PROGRESS);
  const [vaultCompletedFiles, setVaultCompletedFiles] = useState<number | null>(null);
  const [viewport, setViewport] = useState<ObjectGraphViewport>({ x: 0, y: 0, scale: 1 });
  const [canvasDragging, setCanvasDragging] = useState(false);
  const canvasDragRef = useRef<{
    pointerId: number;
    startCanvasX: number;
    startCanvasY: number;
    startViewport: ObjectGraphViewport;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setAnalyticsHistory(normalizeObjectGraphAnalyticsHistory(graphAnalyticsHistory));
  }, [graphAnalyticsHistory]);

  useEffect(() => {
    if (!settings.enabled) {
      setNativeSnapshot(null);
      setSelectedNodeId(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void service.buildNativeGraph({ includeArchived: settings.includeArchived })
      .then((result) => {
        if (!active) return;
        setNativeSnapshot(result);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Qubit Graph could not read native workspace objects.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [service, settings.enabled, settings.includeArchived, reloadToken]);

  useEffect(() => {
    if (!settings.enabled || !settings.vaultEnabled) {
      abortRef.current?.abort();
      abortRef.current = null;
      setVaultIndexing(false);
      setVaultSnapshot(null);
      setVaultProgress(EMPTY_PROGRESS);
      setVaultCompletedFiles(null);
    }
  }, [settings.enabled, settings.vaultEnabled]);

  useEffect(() => () => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  useEffect(() => {
    const availableIds = new Set([...(nativeSnapshot?.nodes ?? []), ...(vaultSnapshot?.nodes ?? [])].map((node) => node.id));
    setSelectedNodeId((current) => current && availableIds.has(current) ? current : null);
  }, [nativeSnapshot, vaultSnapshot]);

  const combinedSnapshot = useMemo(
    () => nativeSnapshot ? mergeObjectGraphSnapshots(nativeSnapshot, vaultSnapshot) : null,
    [nativeSnapshot, vaultSnapshot]
  );
  const filteredNodes = useMemo(() => {
    if (!combinedSnapshot) return [];
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return combinedSnapshot.nodes.filter((node) => {
      if (filter !== "all" && node.type !== filter) return false;
      if (!normalizedQuery) return true;
      return `${node.title} ${node.subtitle} ${node.status} ${node.recordId}`.toLocaleLowerCase().includes(normalizedQuery);
    });
  }, [combinedSnapshot, filter, query]);

  const candidateVisibleNodes = useMemo(
    () => filteredNodes.slice(0, settings.visibleNodeLimit),
    [filteredNodes, settings.visibleNodeLimit]
  );
  const candidateVisibleNodeIds = useMemo(() => new Set(candidateVisibleNodes.map((node) => node.id)), [candidateVisibleNodes]);
  const relationshipOptions = useMemo(
    () => getObjectGraphRelationshipFilterOptions(combinedSnapshot?.edges ?? []),
    [combinedSnapshot]
  );
  const relationshipEdges = useMemo(
    () => filterObjectGraphEdges(combinedSnapshot?.edges ?? [], {
      category: relationshipCategoryFilter,
      origin: relationshipOriginFilter,
      relation: relationshipTypeFilter
    }),
    [combinedSnapshot, relationshipCategoryFilter, relationshipOriginFilter, relationshipTypeFilter]
  );
  const filteredRelationshipEdges = useMemo(
    () => filterObjectGraphEdges(combinedSnapshot?.edges ?? [], {
      category: relationshipCategoryFilter,
      origin: relationshipOriginFilter,
      relation: relationshipTypeFilter,
      direction: relationshipDirectionFilter,
      selectedNodeId
    }),
    [combinedSnapshot, relationshipCategoryFilter, relationshipOriginFilter, relationshipTypeFilter, relationshipDirectionFilter, selectedNodeId]
  );
  const hasActiveRelationshipFilters = relationshipCategoryFilter !== "all"
    || relationshipOriginFilter !== "all"
    || relationshipTypeFilter !== "all"
    || relationshipDirectionFilter !== "both";
  const allVisibleEdges = useMemo(
    () => filteredRelationshipEdges.filter((edge) => candidateVisibleNodeIds.has(edge.source) && candidateVisibleNodeIds.has(edge.target)),
    [filteredRelationshipEdges, candidateVisibleNodeIds]
  );
  const neighborhoodProjection = useMemo(
    () => explorationMode === "focus"
      ? getObjectGraphNeighborhood(candidateVisibleNodes, relationshipEdges, selectedNodeId, neighborhoodDepth, relationshipDirectionFilter)
      : { nodes: candidateVisibleNodes, edges: allVisibleEdges },
    [explorationMode, candidateVisibleNodes, relationshipEdges, allVisibleEdges, selectedNodeId, neighborhoodDepth, relationshipDirectionFilter]
  );
  const visibleNodes = neighborhoodProjection.nodes;
  const visibleEdges = neighborhoodProjection.edges;
  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((node) => node.id)), [visibleNodes]);
  const canFocusSelection = Boolean(selectedNodeId && candidateVisibleNodeIds.has(selectedNodeId));
  const isClusterLayout = settings.layoutMode === "cluster";
  const graphLayout = useMemo(
    () => isClusterLayout
      ? buildObjectGraphLayout(visibleNodes, 1000, 800, visibleEdges)
      : { positions: [], clusters: [] },
    [isClusterLayout, visibleNodes, visibleEdges]
  );
  const classicPositions = useMemo(
    () => isClusterLayout
      ? []
      : layoutGraphNodes(visibleNodes, 1000, 800).map((point) => ({
        ...point,
        clusterId: "classic",
        clusterName: "Classic Graph",
        clusterColor: point.node.color || "#8b78e3"
      })),
    [isClusterLayout, visibleNodes]
  );
  const positions = isClusterLayout ? graphLayout.positions : classicPositions;
  const clusters = graphLayout.clusters;
  useEffect(() => {
    setViewport(fitGraphViewport(positions));
  }, [positions]);
  const positionById = useMemo(() => new Map(positions.map((point) => [point.node.id, point])), [positions]);
  const clusterById = useMemo(() => new Map(clusters.map((cluster) => [cluster.id, cluster])), [clusters]);
  const clusterHullPaths = useMemo(
    () => new Map(clusters.map((cluster) => [cluster.id, buildObjectGraphHullPath(cluster.positions, 24)])),
    [clusters]
  );
  const visibleLabelNodeIds = useMemo(() => getObjectGraphLabelNodeIds(visibleNodes, selectedNodeId), [visibleNodes, selectedNodeId]);
  const selectedNode = combinedSnapshot?.nodes.find((node) => node.id === selectedNodeId) ?? null;
  const graphIntelligence = useMemo(
    () => analyzeObjectGraphIntelligence(
      candidateVisibleNodes,
      relationshipEdges.filter((edge) => candidateVisibleNodeIds.has(edge.source) && candidateVisibleNodeIds.has(edge.target))
    ),
    [candidateVisibleNodes, candidateVisibleNodeIds, relationshipEdges]
  );
  const visualFlowRoot = candidateVisibleNodeIds.has(visualFlowRootId)
    ? visualFlowRootId
    : selectedNodeId && candidateVisibleNodeIds.has(selectedNodeId)
      ? selectedNodeId
      : candidateVisibleNodes[0]?.id || "";
  const visualFlowEdges = useMemo(
    () => relationshipEdges.filter((edge) => candidateVisibleNodeIds.has(edge.source) && candidateVisibleNodeIds.has(edge.target)),
    [relationshipEdges, candidateVisibleNodeIds]
  );
  const visualFlowMap = useMemo(
    () => visualFlowRequested
      ? buildObjectGraphDependencyFlow(candidateVisibleNodes, visualFlowEdges, visualFlowRoot, visualFlowDirection, visualFlowDepth)
      : null,
    [visualFlowRequested, candidateVisibleNodes, visualFlowEdges, visualFlowRoot, visualFlowDirection, visualFlowDepth]
  );
  const graphStatistics = useMemo(
    () => analyzeObjectGraphStatistics(candidateVisibleNodes, relationshipEdges),
    [candidateVisibleNodes, relationshipEdges]
  );
  const statisticsMax = (items: Array<{ count:number }>) => Math.max(1, ...items.map((item) => item.count));
  const statisticsTypeMax = statisticsMax(graphStatistics.byObjectType);
  const statisticsCategoryMax = statisticsMax(graphStatistics.byRelationshipCategory);
  const statisticsRelationMax = statisticsMax(graphStatistics.byRelationshipType.slice(0,8));
  const statisticsSourceMax = statisticsMax(graphStatistics.bySource);
  const statisticsStatusMax = statisticsMax(graphStatistics.byStatus);
  const statisticsBarWidth = (count:number, maximum:number) => `${Math.max(0, Math.min(100, count / maximum * 100))}%`;

  const visualFlowLayout = useMemo(() => {
    if (!visualFlowMap?.found) return null;
    const largestLayer = Math.max(1, ...visualFlowMap.levels.map((level) => level.nodes.length));
    const height = Math.max(230, largestLayer * 42 + 52);
    const positions = new Map<string, { x:number; y:number }>();
    for (const level of visualFlowMap.levels) {
      level.nodes.forEach((item, index) => {
        const y = level.depth === 0
          ? (height - 30) / 2
          : (height - largestLayer * 42) / 2 + index * 42 + 6;
        positions.set(item.node.id, { x: 22 + level.depth * 232, y });
      });
    }
    return { width: Math.max(720, (visualFlowMap.levels.length - 1) * 232 + 218), height, positions };
  }, [visualFlowMap]);
  const structuralHeatmap = useMemo(
    () => buildObjectGraphStructuralHeatmap(graphIntelligence.nodeMetrics, 36),
    [graphIntelligence.nodeMetrics]
  );
  const centralityRanking = useMemo(
    () => rankObjectGraphCentrality(graphIntelligence.nodeMetrics, centralitySort, 16),
    [graphIntelligence.nodeMetrics, centralitySort]
  );
  const centralityMaximum = Math.max(1, ...centralityRanking.rows.map((row) => row.value));
  const historySnapshots = analyticsHistory.snapshots;
  const historyOlder = historySnapshots.find((item) => item.id === historyOlderId) ?? historySnapshots[Math.max(0, historySnapshots.length - 2)] ?? null;
  const historyNewer = historySnapshots.find((item) => item.id === historyNewerId) ?? historySnapshots.at(-1) ?? null;
  const historyComparison = useMemo(
    () => historyOlder && historyNewer ? compareObjectGraphAnalyticsSnapshots(historyOlder, historyNewer) : null,
    [historyOlder, historyNewer]
  );
  const historyTrend = useMemo(
    () => buildObjectGraphAnalyticsTrend(analyticsHistory, historyMetric),
    [analyticsHistory, historyMetric]
  );
  const historyTrendGeometry = useMemo(() => {
    const width = 680, height = 150, left = 20, right = 16, top = 15, bottom = 24;
    const values = historyTrend.points.map((point) => point.value);
    const minimum = values.length ? Math.min(...values) : 0;
    const maximum = values.length ? Math.max(...values) : 1;
    const range = maximum - minimum || 1;
    const points = historyTrend.points.map((point, index) => {
      const x = historyTrend.points.length <= 1 ? width / 2 : left + index * (width - left - right) / (historyTrend.points.length - 1);
      const y = top + (1 - (point.value - minimum) / range) * (height - top - bottom);
      return { ...point, x, y };
    });
    return { width, height, minimum, maximum, points, polyline: points.map((point) => `${point.x},${point.y}`).join(" ") };
  }, [historyTrend]);
  const historyScopeMatches = Boolean(historyOlder && historyNewer
    && JSON.stringify(historyOlder.scope) === JSON.stringify(historyNewer.scope));
  const saveGraphHistory = async (nextHistory: ObjectGraphAnalyticsHistory) => {
    setHistorySaving(true);
    setHistoryError(null);
    try {
      const normalized = normalizeObjectGraphAnalyticsHistory(nextHistory);
      await onSaveGraphAnalyticsHistory(normalized);
      setAnalyticsHistory(normalized);
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : "Could not save graph snapshot history.");
    } finally {
      setHistorySaving(false);
    }
  };
  const captureGraphSnapshot = async () => {
    const capturedAt = Date.now();
    const previous = historySnapshots.at(-1) ?? null;
    const snapshot = createObjectGraphAnalyticsSnapshot(candidateVisibleNodes, relationshipEdges, {
      id: `graph-${capturedAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      capturedAt,
      label: new Date(capturedAt).toLocaleString(),
      scope: {
        objectType: filter,
        relationshipCategory: relationshipCategoryFilter,
        relationshipOrigin: relationshipOriginFilter,
        relationshipType: relationshipTypeFilter,
        visibleNodeLimit: settings.visibleNodeLimit,
        includeArchived: settings.includeArchived,
        vaultEnabled: settings.vaultEnabled,
        vaultScope: settings.vaultScope
      }
    });
    if (!snapshot) {
      setHistoryError("A snapshot could not be created from the current graph projection.");
      return;
    }
    const next = appendObjectGraphAnalyticsSnapshot(analyticsHistory, snapshot);
    await saveGraphHistory(next);
    setHistoryOlderId(previous?.id ?? snapshot.id);
    setHistoryNewerId(snapshot.id);
  };
  const deleteGraphSnapshot = async (snapshotId: string) => {
    const next = removeObjectGraphAnalyticsSnapshot(analyticsHistory, snapshotId);
    await saveGraphHistory(next);
    if (historyOlderId === snapshotId) setHistoryOlderId(next.snapshots[Math.max(0, next.snapshots.length - 2)]?.id ?? "");
    if (historyNewerId === snapshotId) setHistoryNewerId(next.snapshots.at(-1)?.id ?? "");
  };
  const formatHistoryValue = (value: number, format: "count" | "decimal" | "percent") => {
    if (format === "percent") return `${(value * 100).toFixed(1)}%`;
    if (format === "decimal") return value.toFixed(2);
    return Math.round(value).toLocaleString();
  };

  const scenarioSource = candidateVisibleNodeIds.has(scenarioSourceId)
    ? scenarioSourceId
    : selectedNodeId && candidateVisibleNodeIds.has(selectedNodeId)
      ? selectedNodeId
      : candidateVisibleNodes[0]?.id || "";
  const scenarioTarget = candidateVisibleNodeIds.has(scenarioTargetId)
    ? scenarioTargetId
    : candidateVisibleNodes.find((node) => node.id !== scenarioSource)?.id || "";
  const scenarioEdgeOptions = useMemo(
    () => relationshipEdges.filter((edge) => candidateVisibleNodeIds.has(edge.source) && candidateVisibleNodeIds.has(edge.target)),
    [relationshipEdges, candidateVisibleNodeIds]
  );
  const scenarioEdge = scenarioEdgeOptions.find((edge) => edge.id === scenarioEdgeId) ?? scenarioEdgeOptions[0] ?? null;
  const scenarioNode = candidateVisibleNodes.find((node) => node.id === scenarioNodeId)
    ?? candidateVisibleNodes.find((node) => node.id === selectedNodeId)
    ?? candidateVisibleNodes[0]
    ?? null;
  const scenarioResult = useMemo(
    () => scenarioRequested
      ? simulateObjectGraphScenario(
        candidateVisibleNodes,
        scenarioEdgeOptions,
        scenarioKind === "add-relationship"
          ? { kind: scenarioKind, sourceId: scenarioSource, targetId: scenarioTarget, relation: scenarioRelation }
          : scenarioKind === "remove-relationship"
            ? { kind: scenarioKind, edgeId: scenarioEdge?.id }
            : { kind: scenarioKind, nodeId: scenarioNode?.id }
      )
      : null,
    [scenarioRequested, candidateVisibleNodes, scenarioEdgeOptions, scenarioKind, scenarioSource, scenarioTarget, scenarioRelation, scenarioEdge, scenarioNode]
  );
  const impactRoot = candidateVisibleNodeIds.has(impactRootId)
    ? impactRootId
    : selectedNodeId && candidateVisibleNodeIds.has(selectedNodeId)
      ? selectedNodeId
      : candidateVisibleNodes[0]?.id || "";
  const impactAnalysis = useMemo(
    () => impactRequested
      ? analyzeObjectGraphImpact(
        candidateVisibleNodes,
        relationshipEdges.filter((edge) => candidateVisibleNodeIds.has(edge.source) && candidateVisibleNodeIds.has(edge.target)),
        impactRoot,
        impactFlow,
        impactDepth
      )
      : null,
    [impactRequested, candidateVisibleNodes, candidateVisibleNodeIds, relationshipEdges, impactRoot, impactFlow, impactDepth]
  );
  const pathStart = pathStartId || selectedNodeId || candidateVisibleNodes[0]?.id || "";
  const pathEnd = pathEndId || candidateVisibleNodes.find((node) => node.id !== pathStart)?.id || pathStart;
  const relationshipPath = useMemo(
    () => pathRequested
      ? findObjectGraphRelationshipPath(candidateVisibleNodes, relationshipEdges, pathStart, pathEnd, pathDirection)
      : null,
    [pathRequested, candidateVisibleNodes, relationshipEdges, pathStart, pathEnd, pathDirection]
  );
  useEffect(() => {
    if (explorationMode === "focus" && !canFocusSelection) setExplorationMode("all");
  }, [explorationMode, canFocusSelection]);
  const selectedConnections = useMemo(
    () => getObjectGraphConnections(
      combinedSnapshot ? { ...combinedSnapshot, nodes: visibleNodes, edges: visibleEdges } : null,
      selectedNodeId
    ),
    [combinedSnapshot, visibleNodes, visibleEdges, selectedNodeId]
  );
  const visibleFolders = folderChoices.filter((folder) => folder.toLocaleLowerCase().includes(folderSearch.trim().toLocaleLowerCase()));
  const vaultScopeLabel = settings.vaultScope === "vault"
    ? "Entire Vault"
    : settings.vaultScope === "folders"
      ? `${settings.vaultFolders.length} selected folder(s)`
      : "No scope selected";
  const progressPercent = vaultProgress.totalFiles > 0
    ? Math.min(100, Math.round((vaultProgress.scannedFiles / vaultProgress.totalFiles) * 100))
    : vaultIndexing ? 0 : 100;

  const updateSettings = async (patch: Partial<ObjectGraphSettings>): Promise<void> => {
    await onChangeSettings({ ...settings, ...patch });
  };

  const zoomCanvas = (factor: number, anchor = { x: 500, y: 400 }): void => {
    setViewport((current) => zoomGraphViewportAtPoint(current, factor, anchor));
  };

  const fitCanvas = (): void => setViewport(fitGraphViewport(positions));
  const centerCanvas = (): void => setViewport(centerGraphViewport(positions));

  const handleCanvasWheel = (event: React.WheelEvent<SVGSVGElement>): void => {
    event.preventDefault();
    const anchor = canvasViewBoxPoint(event.currentTarget, event.clientX, event.clientY);
    if (!anchor) return;
    zoomCanvas(Math.exp(-event.deltaY * 0.0015), anchor);
  };

  const handleCanvasPointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0) return;
    const target = event.target as Element | null;
    if (target?.closest(".tw-object-graph-node")) return;
    const startPoint = canvasViewBoxPoint(event.currentTarget, event.clientX, event.clientY);
    if (!startPoint) return;
    canvasDragRef.current = {
      pointerId: event.pointerId,
      startCanvasX: startPoint.x,
      startCanvasY: startPoint.y,
      startViewport: viewport
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setCanvasDragging(true);
    event.preventDefault();
  };

  const handleCanvasPointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    const drag = canvasDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const currentPoint = canvasViewBoxPoint(event.currentTarget, event.clientX, event.clientY);
    if (!currentPoint) return;
    const deltaX = currentPoint.x - drag.startCanvasX;
    const deltaY = currentPoint.y - drag.startCanvasY;
    setViewport(panGraphViewport(drag.startViewport, deltaX, deltaY));
    event.preventDefault();
  };

  const finishCanvasPan = (event: React.PointerEvent<SVGSVGElement>): void => {
    const drag = canvasDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    canvasDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setCanvasDragging(false);
  };

  const loadFolders = async (): Promise<void> => {
    setFolderLoading(true);
    setVaultError(null);
    try {
      setFolderChoices(await vaultService.listFolders());
    } catch (cause) {
      setVaultError(cause instanceof Error ? cause.message : "Could not list Vault folders.");
    } finally {
      setFolderLoading(false);
    }
  };

  const chooseVaultScope = async (scope: "none" | "folders" | "vault"): Promise<void> => {
    abortRef.current?.abort();
    abortRef.current = null;
    setVaultSnapshot(null);
    setVaultCompletedFiles(null);
    setVaultIndexing(false);
    setVaultError(null);
    try {
      await updateSettings({
        vaultScope: scope,
        vaultEnabled: false,
        vaultFolders: scope === "folders" ? settings.vaultFolders : []
      });
      if (scope === "folders") await loadFolders();
    } catch (cause) {
      setVaultError(cause instanceof Error ? cause.message : "Could not save the Vault Graph scope.");
    }
  };

  const toggleVaultFolder = async (folder: string, checked: boolean): Promise<void> => {
    const folders = checked
      ? [...new Set([...settings.vaultFolders, folder])]
      : settings.vaultFolders.filter((item) => item !== folder);
    setVaultSnapshot(null);
    try {
      await updateSettings({ vaultFolders: folders, vaultEnabled: false });
    } catch (cause) {
      setVaultError(cause instanceof Error ? cause.message : "Could not save the selected folders.");
    }
  };

  const startVaultIndexing = async (): Promise<void> => {
    if (!settings.vaultEnabled || settings.vaultScope === "none") return;
    if (settings.vaultScope === "folders" && settings.vaultFolders.length === 0) {
      setVaultError("Select at least one folder before indexing.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setVaultSnapshot(null);
    setVaultError(null);
    setVaultProgress(EMPTY_PROGRESS);
    setVaultCompletedFiles(null);
    setVaultIndexing(true);

    try {
      const scope = settings.vaultScope === "vault"
        ? { mode: "vault" as const }
        : { mode: "folders" as const, folders: settings.vaultFolders };
      const result = await vaultService.scan({
        scope,
        batchSize: 32,
        signal: controller.signal,
        onProgress: setVaultProgress
      });
      if (result.cancelled) {
        setVaultError("Indexing cancelled. The incomplete projection was discarded.");
      } else {
        setVaultSnapshot(result.snapshot);
        setVaultCompletedFiles(result.scannedFiles);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setVaultError(cause instanceof Error ? cause.message : "Vault Graph indexing failed.");
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setVaultIndexing(false);
    }
  };

  const cancelVaultIndexing = (): void => {
    abortRef.current?.abort();
  };

  const disableVaultGraph = async (): Promise<void> => {
    abortRef.current?.abort();
    abortRef.current = null;
    setVaultIndexing(false);
    setVaultSnapshot(null);
    setVaultCompletedFiles(null);
    setVaultError(null);
    try {
      await updateSettings({ vaultEnabled: false });
    } catch (cause) {
      setVaultError(cause instanceof Error ? cause.message : "Could not disable Vault Graph.");
    }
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
          <div><strong>Vault Graph</strong><span>Markdown notes and Obsidian links, indexed only after separate opt-in.</span></div>
          <div><strong>Hybrid projection</strong><span>Connect both sources without moving or rewriting the original records.</span></div>
        </div>
        <div className="tw-object-graph-setup-footer">
          <div><span className="tw-object-graph-status-dot" /> OFF BY DEFAULT · NO GRAPH INDEX RUNNING</div>
          <button type="button" className="tw-object-graph-primary" onClick={() => { void updateSettings({ enabled: true }).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not enable Native Graph.")); }}>Enable Native Graph <span aria-hidden="true">↗</span></button>
        </div>
        <p className="tw-object-graph-footnote">Native Graph and Vault Graph have independent opt-ins. Enabling Native Graph never scans Markdown files.</p>
      </section>
    );
  }

  return (
    <section className="tw-object-graph">
      <header className="tw-object-graph-header">
        <div>
          <div className="tw-object-graph-eyebrow">ACHERNUS / HYBRID KNOWLEDGE GRAPH</div>
          <h1>Qubit Graph</h1>
          <p>Connect structured workspace objects with Obsidian's note graph.</p>
        </div>
        <div className="tw-object-graph-header-actions">
          <span className="tw-object-graph-layer-pill">{vaultSnapshot ? "HYBRID GRAPH" : "NATIVE LAYER"}</span>
          <button type="button" className="tw-object-graph-secondary" onClick={() => { abortRef.current?.abort(); void updateSettings({ enabled: false, vaultEnabled: false }).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not disable Qubit Graph.")); }}>Disable Graph</button>
          <button type="button" className="tw-object-graph-secondary" onClick={() => setReloadToken((value) => value + 1)} disabled={loading}>↻ Refresh Native</button>
        </div>
      </header>

      <section className="tw-object-graph-vault-panel" aria-label="Vault Graph indexing controls">
        <div className="tw-object-graph-vault-panel-header">
          <div>
            <div className="tw-object-graph-eyebrow">SECOND SOURCE / OBSIDIAN VAULT</div>
            <h2>Vault Graph</h2>
            <p>Index cached note links without reading or editing Markdown contents.</p>
          </div>
          <span className={`tw-object-graph-vault-state ${vaultSnapshot ? "is-ready" : settings.vaultEnabled ? "is-enabled" : ""}`}>
            {vaultSnapshot ? "INDEX READY" : settings.vaultEnabled ? "ENABLED · NOT INDEXED" : "OPT-IN REQUIRED"}
          </span>
        </div>

        <div className="tw-object-graph-vault-configuration">
          <label className="tw-object-graph-filter">
            <span>INDEX SCOPE</span>
            <select value={settings.vaultScope} disabled={vaultIndexing} onChange={(event) => { void chooseVaultScope(event.target.value as "none" | "folders" | "vault"); }}>
              <option value="none">Choose an index scope…</option>
              <option value="folders">Selected folders only</option>
              <option value="vault">Entire Vault</option>
            </select>
          </label>
          <div className="tw-object-graph-vault-scope-copy">
            <strong>{vaultScopeLabel}</strong>
            <span>{settings.vaultScope === "vault" ? "Every Markdown file in the Vault will be considered." : settings.vaultScope === "folders" ? "Only Markdown files inside the selected folders and their subfolders are considered. Links to notes outside this scope are kept out of the graph." : "Choose a scope before enabling the Vault layer."}</span>
          </div>
        </div>

        {settings.vaultScope === "folders" && (
          <div className="tw-object-graph-folder-picker">
            <div className="tw-object-graph-folder-picker-header">
              <strong>FOLDER SCOPE</strong>
              <span>{settings.vaultFolders.length} selected</span>
            </div>
            <label className="tw-object-graph-search">
              <span aria-hidden="true">⌕</span>
              <input value={folderSearch} onChange={(event) => setFolderSearch(event.target.value)} placeholder="Find a folder…" aria-label="Find Vault folder" />
              <button type="button" onClick={() => { void loadFolders(); }} disabled={folderLoading}>{folderLoading ? "…" : "↻"}</button>
            </label>
            <div className="tw-object-graph-folder-list">
              {folderLoading ? <span className="tw-object-graph-folder-empty">Loading folder names…</span> :
                visibleFolders.length ? visibleFolders.map((folder) => (
                  <label key={folder} className="tw-object-graph-folder-option">
                    <input type="checkbox" checked={settings.vaultFolders.includes(folder)} disabled={vaultIndexing} onChange={(event) => { void toggleVaultFolder(folder, event.target.checked); }} />
                    <span>{folder}</span>
                  </label>
                )) : <span className="tw-object-graph-folder-empty">{folderChoices.length ? "No folders match the search." : "No folders loaded. Refresh to list available folders."}</span>}
            </div>
            <p className="tw-object-graph-footnote">Folder listing reads the vault file-tree structure only. Markdown contents are not read until indexing starts.</p>
          </div>
        )}

        <div className="tw-object-graph-vault-actions">
          {!settings.vaultEnabled ? (
            <button type="button" className="tw-object-graph-primary" disabled={settings.vaultScope === "none" || (settings.vaultScope === "folders" && settings.vaultFolders.length === 0) || vaultIndexing} onClick={() => { void updateSettings({ vaultEnabled: true }).then(() => setVaultError(null)).catch((cause) => setVaultError(cause instanceof Error ? cause.message : "Could not enable Vault Graph.")); }}>
              Enable Vault Graph for this scope
            </button>
          ) : (
            <>
              <button type="button" className="tw-object-graph-primary" onClick={() => { void startVaultIndexing(); }} disabled={vaultIndexing || loading || !nativeSnapshot}>
                {vaultSnapshot ? "Rebuild Vault Index" : "Start Vault Indexing"}
              </button>
              <button type="button" className="tw-object-graph-secondary" onClick={() => { void disableVaultGraph(); }} disabled={vaultIndexing}>Disable Vault Graph</button>
            </>
          )}
          {vaultIndexing && <button type="button" className="tw-object-graph-secondary" onClick={cancelVaultIndexing}>Cancel indexing</button>}
        </div>

        {vaultIndexing && (
          <div className="tw-object-graph-vault-progress" role="status" aria-live="polite">
            <div className="tw-object-graph-vault-progress-label">
              <strong>Indexing Vault metadata</strong>
              <span>{vaultProgress.scannedFiles.toLocaleString()} / {vaultProgress.totalFiles.toLocaleString()} files</span>
            </div>
            <div className="tw-object-graph-progress-track"><span style={{ width: `${progressPercent}%` }} /></div>
            <span className="tw-object-graph-vault-progress-detail">{vaultProgress.indexedNodes.toLocaleString()} note nodes collected · batches of 32 · no Markdown body reads</span>
          </div>
        )}

        {vaultSnapshot && !vaultIndexing && (
          <div className="tw-object-graph-vault-complete">
            <span className="tw-object-graph-status-dot is-ready" />
            <span>Indexed {vaultCompletedFiles?.toLocaleString() ?? vaultSnapshot.counts.nodes.toLocaleString()} files · {vaultSnapshot.counts.nodes.toLocaleString()} note nodes · {vaultSnapshot.counts.edges.toLocaleString()} relationships.</span>
          </div>
        )}
        {vaultError && <div className="tw-object-graph-error" role="alert">{vaultError}</div>}
      </section>

      <div className="tw-object-graph-controls">
        <div className="tw-object-graph-layout-switch" role="group" aria-label="Graph layout">
          <span className="tw-object-graph-layout-switch-label">LAYOUT</span>
          <button
            type="button"
            className={`tw-object-graph-layout-option ${settings.layoutMode === "classic" ? "is-active" : ""}`}
            aria-pressed={settings.layoutMode === "classic"}
            onClick={() => { void updateSettings({ layoutMode: "classic" }).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not save the graph layout.")); }}
          >
            <strong>Classic Graph</strong>
            <span>Original radial view</span>
          </button>
          <button
            type="button"
            className={`tw-object-graph-layout-option ${settings.layoutMode === "cluster" ? "is-active" : ""}`}
            aria-pressed={settings.layoutMode === "cluster"}
            onClick={() => { void updateSettings({ layoutMode: "cluster" }).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not save the graph layout.")); }}
          >
            <strong>Cluster Graph</strong>
            <span>Relationship communities</span>
          </button>
        </div>
        <label className="tw-object-graph-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter objects..." aria-label="Filter graph objects" /></label>
        <label className="tw-object-graph-filter"><span>TYPE</span><select value={filter} onChange={(event) => setFilter(event.target.value as ObjectGraphNodeType | "all")}>{GRAPH_FILTERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label className="tw-object-graph-toggle"><input type="checkbox" checked={settings.includeArchived} onChange={(event) => { void updateSettings({ includeArchived: event.target.checked }); }} /><span>Include archived</span></label>
      </div>

      <section className="tw-object-graph-relationship-filters" aria-label="Advanced relationship filters">
        <div className="tw-object-graph-relationship-filter-header">
          <div className="tw-object-graph-relationship-filter-title">
            <span>EDGE CONTROL / HYBRID RELATIONSHIP LAYER</span>
            <strong>Advanced relationship filters</strong>
          </div>
          <div className="tw-object-graph-relationship-filter-meta">
            <span>{visibleEdges.length.toLocaleString()} visible / {(combinedSnapshot?.edges.length ?? 0).toLocaleString()} total</span>
            {hasActiveRelationshipFilters && (
              <button type="button" className="tw-object-graph-relationship-reset" onClick={() => {
                setRelationshipCategoryFilter("all");
                setRelationshipOriginFilter("all");
                setRelationshipTypeFilter("all");
                setRelationshipDirectionFilter("both");
              }}>Reset filters</button>
            )}
          </div>
        </div>
        <div className="tw-object-graph-relationship-filter-grid">
          <label className="tw-object-graph-filter">
            <span>RELATIONSHIP CATEGORY</span>
            <select aria-label="Relationship category" value={relationshipCategoryFilter} onChange={(event) => setRelationshipCategoryFilter(event.target.value)}>
              <option value="all">All categories</option>
              {relationshipOptions.categories.map((category) => <option key={category} value={category}>{getObjectGraphRelationshipCategoryLabel(category)}</option>)}
            </select>
          </label>
          <label className="tw-object-graph-filter">
            <span>RELATIONSHIP ORIGIN</span>
            <select aria-label="Relationship origin" value={relationshipOriginFilter} onChange={(event) => setRelationshipOriginFilter(event.target.value)}>
              <option value="all">All origins</option>
              {relationshipOptions.origins.map((origin) => <option key={origin} value={origin}>{getObjectGraphRelationshipOriginLabel(origin)}</option>)}
            </select>
          </label>
          <label className="tw-object-graph-filter">
            <span>RELATIONSHIP TYPE</span>
            <select aria-label="Relationship type" value={relationshipTypeFilter} onChange={(event) => setRelationshipTypeFilter(event.target.value)}>
              <option value="all">All relationship types</option>
              {relationshipOptions.relations.map((relation) => <option key={relation} value={relation}>{getObjectGraphRelationshipLabel(relation)}</option>)}
            </select>
          </label>
          <label className="tw-object-graph-filter">
            <span>CONNECTION DIRECTION</span>
            <select aria-label="Connection direction relative to selected object" value={relationshipDirectionFilter} disabled={!selectedNode} onChange={(event) => setRelationshipDirectionFilter(event.target.value as "both" | "incoming" | "outgoing")}>
              <option value="both">Incoming + outgoing</option>
              <option value="incoming">Incoming to selection</option>
              <option value="outgoing">Outgoing from selection</option>
            </select>
          </label>
        </div>
        <p className="tw-object-graph-relationship-hint">Direction is relative to the selected object. Filters hide connections only; Objects remain visible when relationships are hidden.</p>
      </section>

      <section className="tw-object-graph-neighborhood" aria-label="Neighborhood exploration">
        <div className="tw-object-graph-neighborhood-copy">
          <span>CONTEXTUAL TRAVERSAL / OBJECT NEIGHBORHOOD</span>
          <strong>Neighborhood exploration</strong>
          <p>{explorationMode === "focus" && selectedNode
            ? `Showing the ${neighborhoodDepth}-hop neighborhood around ${selectedNode.title}.`
            : "Focus on an object to explore its connected neighborhood without changing the full graph."}</p>
        </div>
        <div className="tw-object-graph-neighborhood-actions">
          <button
            type="button"
            className={`tw-object-graph-neighborhood-button ${explorationMode === "focus" ? "is-active" : ""}`}
            aria-pressed={explorationMode === "focus"}
            disabled={!canFocusSelection}
            onClick={() => { setExplorationMode("focus"); setNeighborhoodDepth(1); }}
          >Focus selection</button>
          {explorationMode === "focus" ? (
            <>
              <span className="tw-object-graph-neighborhood-depth">{neighborhoodDepth} / {OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH} hops</span>
              <button
                type="button"
                className="tw-object-graph-neighborhood-button"
                onClick={() => setNeighborhoodDepth((current) => Math.max(1, current - 1))}
                disabled={neighborhoodDepth <= 1}
                aria-label="Collapse neighborhood by one level"
              >−</button>
              <button
                type="button"
                className="tw-object-graph-neighborhood-button"
                onClick={() => setNeighborhoodDepth((current) => Math.min(OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH, current + 1))}
                disabled={neighborhoodDepth >= OBJECT_GRAPH_MAX_NEIGHBORHOOD_DEPTH}
              >Expand one level</button>
              <button
                type="button"
                className="tw-object-graph-neighborhood-button"
                onClick={() => { setExplorationMode("all"); setNeighborhoodDepth(1); }}
              >Show all objects</button>
            </>
          ) : (
            <span className="tw-object-graph-neighborhood-depth">{candidateVisibleNodes.length.toLocaleString()} objects available</span>
          )}
        </div>
      </section>



      <section className="tw-object-graph-intelligence" aria-label="Graph Intelligence">
        <div className="tw-object-graph-intelligence-header">
          <div><span>STRUCTURAL ANALYSIS / CURRENT FILTERED GRAPH</span><strong>Graph Intelligence</strong></div>
          <span className="tw-object-graph-intelligence-scope">Read-only analysis · {graphIntelligence.nodeCount.toLocaleString()} objects</span>
        </div>
        <div className="tw-object-graph-intelligence-metrics">
          <div className="tw-object-graph-intelligence-metric"><span>CONNECTED OBJECTS</span><strong>{graphIntelligence.connectedNodeCount.toLocaleString()}</strong></div>
          <div className="tw-object-graph-intelligence-metric"><span>STRUCTURAL GROUPS</span><strong>{graphIntelligence.componentCount.toLocaleString()}</strong></div>
          <div className="tw-object-graph-intelligence-metric"><span>ISOLATED</span><strong>{graphIntelligence.isolatedCount.toLocaleString()}</strong></div>
          <div className="tw-object-graph-intelligence-metric"><span>CRITICAL CONNECTORS</span><strong>{graphIntelligence.articulationCount.toLocaleString()}</strong></div>
          <div className="tw-object-graph-intelligence-metric"><span>NETWORK DENSITY</span><strong>{(graphIntelligence.density * 100).toFixed(1)}%</strong></div>
        </div>
        <div className="tw-object-graph-intelligence-grid">
          <div className="tw-object-graph-intelligence-card">
            <strong>Connection hubs</strong>
            <div className="tw-object-graph-intelligence-list">
              {graphIntelligence.hubs.length ? graphIntelligence.hubs.map((metric) => (
                <button key={metric.node.id} type="button" className="tw-object-graph-intelligence-item" onClick={() => setSelectedNodeId(metric.node.id)} title="Select object in the graph inspector">
                  <span>{metric.node.title}</span><small>{metric.degree} links · {metric.inDegree} in / {metric.outDegree} out</small>
                </button>
              )) : <span className="tw-object-graph-intelligence-empty">No connected objects.</span>}
            </div>
          </div>
          <div className="tw-object-graph-intelligence-card">
            <strong>Critical connectors</strong>
            <div className="tw-object-graph-intelligence-list">
              {graphIntelligence.articulationPoints.length ? graphIntelligence.articulationPoints.slice(0, 5).map((metric) => (
                <button key={metric.node.id} type="button" className="tw-object-graph-intelligence-item" onClick={() => setSelectedNodeId(metric.node.id)} title="Select structural connector">
                  <span>{metric.node.title}</span><small>cut vertex · {metric.degree} links</small>
                </button>
              )) : <span className="tw-object-graph-intelligence-empty">No articulation points detected.</span>}
            </div>
          </div>
          <div className="tw-object-graph-intelligence-card">
            <strong>Isolated objects</strong>
            <div className="tw-object-graph-intelligence-list">
              {graphIntelligence.isolatedNodes.length ? graphIntelligence.isolatedNodes.slice(0, 5).map((metric) => (
                <button key={metric.node.id} type="button" className="tw-object-graph-intelligence-item" onClick={() => setSelectedNodeId(metric.node.id)} title="Select isolated object">
                  <span>{metric.node.title}</span><small>0 links</small>
                </button>
              )) : <span className="tw-object-graph-intelligence-empty">No isolated objects.</span>}
            </div>
            {graphIntelligence.isolatedCount > 5 && <span className="tw-object-graph-intelligence-empty">And {graphIntelligence.isolatedCount - 5} more.</span>}
          </div>
          <div className="tw-object-graph-intelligence-card">
            <strong>Structural groups</strong>
            <div className="tw-object-graph-intelligence-groups">
              {graphIntelligence.components.slice(0, 5).map((component, index) => (
                <div key={component.id} className="tw-object-graph-intelligence-group"><div><span>Group {index + 1}</span><small>{component.nodeTitles.slice(0, 3).join(" · ")}{component.size > 3 ? " · …" : ""}</small></div><strong>{component.size} objects</strong></div>
              ))}
              {!graphIntelligence.components.length && <span className="tw-object-graph-intelligence-empty">No objects in this projection.</span>}
              {graphIntelligence.componentCount > 5 && <span className="tw-object-graph-intelligence-empty">And {graphIntelligence.componentCount - 5} more groups.</span>}
            </div>
          </div>
        </div>
      </section>





      <section className="tw-object-graph-statistics" aria-label="Graph Statistics">
        <div className="tw-object-graph-statistics-header">
          <div><span>QUANTITATIVE PROFILE / CURRENT FILTERED PROJECTION</span><strong>Graph Statistics</strong></div>
          <span>Read-only · Updates with graph filters</span>
        </div>
        <div className="tw-object-graph-statistics-kpis">
          <div className="tw-object-graph-statistics-kpi"><span>OBJECTS</span><strong>{graphStatistics.objectCount.toLocaleString()}</strong></div>
          <div className="tw-object-graph-statistics-kpi"><span>RELATIONSHIPS</span><strong>{graphStatistics.relationshipCount.toLocaleString()}</strong><small>{graphStatistics.uniqueRelationshipCount.toLocaleString()} unique signatures</small></div>
          <div className="tw-object-graph-statistics-kpi"><span>CONNECTED OBJECTS</span><strong>{graphStatistics.connectedObjectCount.toLocaleString()}</strong><small>{(graphStatistics.connectedObjectShare * 100).toFixed(1)}% of visible objects</small></div>
          <div className="tw-object-graph-statistics-kpi"><span>AVERAGE DEGREE</span><strong>{graphStatistics.averageDegree.toFixed(2)}</strong><small>Unique neighboring objects</small></div>
          <div className="tw-object-graph-statistics-kpi"><span>NETWORK DENSITY</span><strong>{(graphStatistics.density * 100).toFixed(1)}%</strong><small>{graphStatistics.componentCount} weak components</small></div>
          <div className="tw-object-graph-statistics-kpi"><span>LARGEST COMPONENT</span><strong>{graphStatistics.largestComponentSize.toLocaleString()}</strong><small>{(graphStatistics.largestComponentShare * 100).toFixed(1)}% of graph</small></div>
        </div>
        <div className="tw-object-graph-statistics-secondary">
          <div><span>MEDIAN DEGREE</span><strong>{graphStatistics.medianDegree}</strong></div>
          <div><span>95TH PERCENTILE</span><strong>{graphStatistics.p95Degree}</strong></div>
          <div><span>MAX DEGREE</span><strong>{graphStatistics.maxDegree}</strong></div>
          <div><span>AVG. INCOMING</span><strong>{graphStatistics.averageInDegree.toFixed(2)}</strong></div>
          <div><span>AVG. OUTGOING</span><strong>{graphStatistics.averageOutDegree.toFixed(2)}</strong></div>
          <div><span>ISOLATED</span><strong>{graphStatistics.isolatedObjectCount}</strong></div>
        </div>
        <div className="tw-object-graph-statistics-grid">
          <div className="tw-object-graph-statistics-card">
            <div className="tw-object-graph-statistics-card-header"><strong>Degree distribution</strong><span>Unique neighbors per object</span></div>
            <div className="tw-object-graph-statistics-bars">
              {graphStatistics.degreeBuckets.map((bucket) => (
                <div key={bucket.key} className="tw-object-graph-statistics-bar-row">
                  <span>{bucket.label} links</span>
                  <div className="tw-object-graph-statistics-track"><i style={{ width:statisticsBarWidth(bucket.count, statisticsMax(graphStatistics.degreeBuckets)) }} /></div>
                  <strong>{bucket.count}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="tw-object-graph-statistics-card">
            <div className="tw-object-graph-statistics-card-header"><strong>Objects by type</strong><span>{graphStatistics.byObjectType.length} categories</span></div>
            <div className="tw-object-graph-statistics-bars">
              {graphStatistics.byObjectType.slice(0,10).map((item) => (
                <div key={item.key} className="tw-object-graph-statistics-bar-row">
                  <span title={item.label}>{item.label}</span>
                  <div className="tw-object-graph-statistics-track"><i style={{ width:statisticsBarWidth(item.count,statisticsTypeMax) }} /></div>
                  <strong>{item.count}</strong>
                </div>
              ))}
              {graphStatistics.byObjectType.length > 10 && <small className="tw-object-graph-statistics-footnote">{graphStatistics.byObjectType.length - 10} more types.</small>}
            </div>
          </div>
          <div className="tw-object-graph-statistics-card">
            <div className="tw-object-graph-statistics-card-header"><strong>Relationships by category</strong><span>Taxonomy</span></div>
            <div className="tw-object-graph-statistics-bars">
              {graphStatistics.byRelationshipCategory.map((item) => (
                <div key={item.key} className="tw-object-graph-statistics-bar-row">
                  <span title={item.label}>{item.label}</span>
                  <div className="tw-object-graph-statistics-track"><i style={{ width:statisticsBarWidth(item.count,statisticsCategoryMax) }} /></div>
                  <strong>{item.count}</strong>
                </div>
              ))}
              {!graphStatistics.byRelationshipCategory.length && <span className="tw-object-graph-statistics-empty">No relationships in this projection.</span>}
            </div>
          </div>
          <div className="tw-object-graph-statistics-card">
            <div className="tw-object-graph-statistics-card-header"><strong>Most common relationship types</strong><span>Top 8</span></div>
            <div className="tw-object-graph-statistics-bars">
              {graphStatistics.byRelationshipType.slice(0,8).map((item) => (
                <div key={item.key} className="tw-object-graph-statistics-bar-row">
                  <span title={item.label}>{item.label}</span>
                  <div className="tw-object-graph-statistics-track"><i style={{ width:statisticsBarWidth(item.count,statisticsRelationMax) }} /></div>
                  <strong>{item.count}</strong>
                </div>
              ))}
              {!graphStatistics.byRelationshipType.length && <span className="tw-object-graph-statistics-empty">No relationships in this projection.</span>}
            </div>
          </div>
          <div className="tw-object-graph-statistics-card">
            <div className="tw-object-graph-statistics-card-header"><strong>Objects by source</strong><span>Native / Vault</span></div>
            <div className="tw-object-graph-statistics-bars">
              {graphStatistics.bySource.map((item) => (
                <div key={item.key} className="tw-object-graph-statistics-bar-row">
                  <span>{item.label}</span>
                  <div className="tw-object-graph-statistics-track"><i style={{ width:statisticsBarWidth(item.count,statisticsSourceMax) }} /></div>
                  <strong>{item.count}</strong>
                </div>
              ))}
              {!graphStatistics.bySource.length && <span className="tw-object-graph-statistics-empty">No objects in this projection.</span>}
            </div>
          </div>
          <div className="tw-object-graph-statistics-card">
            <div className="tw-object-graph-statistics-card-header"><strong>Objects by status</strong><span>Current snapshot</span></div>
            <div className="tw-object-graph-statistics-bars">
              {graphStatistics.byStatus.slice(0,8).map((item) => (
                <div key={item.key} className="tw-object-graph-statistics-bar-row">
                  <span title={item.label}>{item.label}</span>
                  <div className="tw-object-graph-statistics-track"><i style={{ width:statisticsBarWidth(item.count,statisticsStatusMax) }} /></div>
                  <strong>{item.count}</strong>
                </div>
              ))}
              {graphStatistics.byStatus.length > 8 && <small className="tw-object-graph-statistics-footnote">{graphStatistics.byStatus.length - 8} more statuses.</small>}
            </div>
          </div>
        </div>
        <div className="tw-object-graph-statistics-footer">
          <div><strong>Data quality & ranking</strong><span>Duplicate relationship signatures: {graphStatistics.duplicateRelationshipCount} · Self-loops: {graphStatistics.selfLoopCount} · Outside node scope: {graphStatistics.outOfScopeRelationshipCount}</span></div>
          <div className="tw-object-graph-statistics-top">
            <strong>Most connected objects</strong>
            {graphStatistics.topDegrees.slice(0,5).map((item,index) => (
              <button key={item.node.id} type="button" onClick={() => setSelectedNodeId(item.node.id)}>
                <span>{index + 1}. {item.node.title}</span><small>{item.degree} neighbors</small>
              </button>
            ))}
            {!graphStatistics.topDegrees.length && <span className="tw-object-graph-statistics-empty">No objects to rank.</span>}
          </div>
        </div>
        <div className="tw-object-graph-statistics-disclaimer">
          All values describe the current filtered projection. Degree counts unique neighboring objects; relationship totals count edge records. Density uses unique undirected pairs. "Outside projection" includes edges whose endpoints are excluded by the current object filters or visible-node limit; it does not automatically indicate corrupted data.
        </div>
      </section>


      <section className="tw-object-graph-analytics-dashboard" aria-label="Graph Analytics Dashboard">
        <div className="tw-object-graph-analytics-dashboard-header">
          <div><span>HISTORICAL INTELLIGENCE / LOCAL SNAPSHOT ARCHIVE</span><strong>Graph Analytics Dashboard</strong></div>
          <div className="tw-object-graph-analytics-dashboard-actions">
            <span>{historySnapshots.length}/120 snapshots</span>
            <button type="button" className="tw-object-graph-secondary" disabled={historySaving || candidateVisibleNodes.length === 0} onClick={() => { void captureGraphSnapshot(); }}>
              {historySaving ? "Saving…" : "Capture snapshot"}
            </button>
          </div>
        </div>
        <div className="tw-object-graph-analytics-dashboard-notice">
          Snapshots are manual and stored in local plugin data. Each capture saves aggregate metrics and distributions only; object names, record IDs, relationship IDs and Markdown content are not stored. Historical data begins with your first capture.
        </div>
        {historyError && <div className="tw-object-graph-analytics-dashboard-error" role="alert">{historyError}</div>}
        <div className="tw-object-graph-analytics-dashboard-kpis">
          <div><span>CAPTURES</span><strong>{historySnapshots.length}</strong></div>
          <div><span>OLDEST</span><strong>{historySnapshots[0] ? new Date(historySnapshots[0].capturedAt).toLocaleDateString() : "—"}</strong></div>
          <div><span>LATEST</span><strong>{historySnapshots.at(-1) ? new Date(historySnapshots.at(-1)!.capturedAt).toLocaleDateString() : "—"}</strong></div>
          <div><span>RETENTION</span><strong>120 max</strong></div>
        </div>
        <div className="tw-object-graph-analytics-dashboard-card">
          <div className="tw-object-graph-analytics-dashboard-card-header">
            <div><strong>Historical trend</strong><span>Chronological evolution across captured graph states</span></div>
            <label>METRIC
              <select value={historyMetric} onChange={(event) => setHistoryMetric(event.target.value as ObjectGraphAnalyticsMetric)}>
                <option value="objectCount">Objects</option>
                <option value="relationshipCount">Relationships</option>
                <option value="connectedObjectCount">Connected objects</option>
                <option value="averageDegree">Average degree</option>
                <option value="density">Network density</option>
                <option value="componentCount">Components</option>
                <option value="largestComponentSize">Largest component</option>
              </select>
            </label>
          </div>
          {historyTrend.points.length >= 2 ? (
            <>
              <div className="tw-object-graph-analytics-trend-scroll">
                <svg className="tw-object-graph-analytics-trend" viewBox={`0 0 ${historyTrendGeometry.width} ${historyTrendGeometry.height}`} role="img" aria-label={`Historical trend for ${historyMetric}`}>
                  {[0,1,2,3].map((line) => {
                    const y = 15 + line * 37;
                    return <line key={line} x1="20" x2="664" y1={y} y2={y} className="tw-object-graph-analytics-gridline" />;
                  })}
                  <polyline points={historyTrendGeometry.polyline} className="tw-object-graph-analytics-trend-line" />
                  {historyTrendGeometry.points.map((point) => (
                    <g key={point.id}>
                      <circle cx={point.x} cy={point.y} r="3.5" className="tw-object-graph-analytics-trend-point" />
                      <title>{new Date(point.capturedAt).toLocaleString()}: {point.value.toFixed(2)}</title>
                    </g>
                  ))}
                  <text x="20" y="143" className="tw-object-graph-analytics-axis-label">{new Date(historyTrend.points[0].capturedAt).toLocaleDateString()}</text>
                  <text x="664" y="143" textAnchor="end" className="tw-object-graph-analytics-axis-label">{new Date(historyTrend.points.at(-1)!.capturedAt).toLocaleDateString()}</text>
                  <text x="20" y="10" className="tw-object-graph-analytics-axis-label">MAX {historyTrendGeometry.maximum.toFixed(2)}</text>
                  <text x="664" y="10" textAnchor="end" className="tw-object-graph-analytics-axis-label">MIN {historyTrendGeometry.minimum.toFixed(2)}</text>
                </svg>
              </div>
              <div className="tw-object-graph-analytics-trend-footer">{historyTrend.points.length} captures · {historyTrendGeometry.minimum.toFixed(2)} to {historyTrendGeometry.maximum.toFixed(2)}</div>
            </>
          ) : (
            <div className="tw-object-graph-analytics-dashboard-empty">
              {historyTrend.points.length === 1 ? "Capture one more snapshot to begin a historical trend." : "No historical captures yet. Capture a snapshot to start tracking graph evolution."}
            </div>
          )}
        </div>
        <div className="tw-object-graph-analytics-dashboard-card">
          <div className="tw-object-graph-analytics-dashboard-card-header">
            <div><strong>Compare snapshots</strong><span>Review metric and distribution changes between two captures</span></div>
            <span>{historySnapshots.length >= 2 ? "PAIRWISE COMPARISON" : "NEEDS 2 CAPTURES"}</span>
          </div>
          {historySnapshots.length >= 2 && (
            <div className="tw-object-graph-analytics-compare-controls">
              <label>BASELINE SNAPSHOT
                <select value={historyOlder?.id ?? ""} onChange={(event) => setHistoryOlderId(event.target.value)}>
                  {historySnapshots.map((snapshot) => <option key={snapshot.id} value={snapshot.id}>{new Date(snapshot.capturedAt).toLocaleString()}</option>)}
                </select>
              </label>
              <label>COMPARISON SNAPSHOT
                <select value={historyNewer?.id ?? ""} onChange={(event) => setHistoryNewerId(event.target.value)}>
                  {historySnapshots.map((snapshot) => <option key={snapshot.id} value={snapshot.id}>{new Date(snapshot.capturedAt).toLocaleString()}</option>)}
                </select>
              </label>
            </div>
          )}
          {historySnapshots.length < 2 ? (
            <div className="tw-object-graph-analytics-dashboard-empty">A comparison becomes available after you have at least two snapshots.</div>
          ) : historyComparison?.valid ? (
            <>
              {!historyScopeMatches && <div className="tw-object-graph-analytics-dashboard-warning">These captures use different object or relationship filters. Their metric differences may reflect scope changes as well as graph evolution.</div>}
              <div className="tw-object-graph-analytics-comparison-table">
                <div className="tw-object-graph-analytics-comparison-row is-header"><span>METRIC</span><span>BASELINE</span><span>NEW</span><span>CHANGE</span></div>
                {historyComparison.metrics.map((metric) => (
                  <div key={metric.key} className="tw-object-graph-analytics-comparison-row">
                    <span>{metric.label}</span>
                    <strong>{formatHistoryValue(metric.before,metric.format)}</strong>
                    <strong>{formatHistoryValue(metric.after,metric.format)}</strong>
                    <b className={metric.delta > 0 ? "is-positive" : metric.delta < 0 ? "is-negative" : ""}>{metric.delta > 0 ? "+" : ""}{formatHistoryValue(metric.delta,metric.format)}</b>
                  </div>
                ))}
              </div>
              <div className="tw-object-graph-analytics-distribution-changes">
                {[
                  { key:"byObjectType", label:"Object types" },
                  { key:"byRelationshipCategory", label:"Relationship categories" },
                  { key:"byRelationshipType", label:"Relationship types" },
                  { key:"bySource", label:"Object sources" }
                ].map((section) => {
                  const distribution = historyComparison.distributions.find((item) => item.key === section.key);
                  return (
                    <div key={section.key} className="tw-object-graph-analytics-distribution-card">
                      <strong>{section.label}</strong>
                      {distribution?.rows.length ? distribution.rows.slice(0,6).map((row) => (
                        <div key={row.key}><span>{row.label}</span><b>{row.before} → {row.after}</b><small className={row.delta > 0 ? "is-positive" : "is-negative"}>{row.delta > 0 ? "+" : ""}{row.delta}</small></div>
                      )) : <span>No distribution changes.</span>}
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
        <div className="tw-object-graph-analytics-dashboard-card">
          <div className="tw-object-graph-analytics-dashboard-card-header">
            <div><strong>Snapshot history</strong><span>Newest captures first · Maximum 120 retained</span></div>
            <span>LOCAL ARCHIVE</span>
          </div>
          {historySnapshots.length ? (
            <div className="tw-object-graph-analytics-history-list">
              {[...historySnapshots].reverse().map((snapshot) => (
                <div key={snapshot.id} className="tw-object-graph-analytics-history-row">
                  <div><strong>{new Date(snapshot.capturedAt).toLocaleString()}</strong><span>{snapshot.metrics.objectCount} objects · {snapshot.metrics.relationshipCount} relationships · {snapshot.scope.objectType} filter</span></div>
                  <div>
                    <button type="button" className="tw-object-graph-secondary" onClick={() => { setHistoryNewerId(snapshot.id); if (historySnapshots.length > 1) setHistoryOlderId(historySnapshots.find((item) => item.id !== snapshot.id)?.id ?? snapshot.id); }}>Compare</button>
                    <button type="button" className="tw-object-graph-secondary" disabled={historySaving} onClick={() => { void deleteGraphSnapshot(snapshot.id); }}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          ) : <div className="tw-object-graph-analytics-dashboard-empty">The archive is empty. Your first manual capture will appear here.</div>}
        </div>
      </section>

      <section className="tw-object-graph-visual-analytics" aria-label="Graph Visual Analytics">
        <div className="tw-object-graph-visual-header">
          <div><span>TOPOLOGY EXPLORATION / READ-ONLY VISUAL LAYER</span><strong>Graph Visual Analytics</strong></div>
          <span>Filtered graph · Structural metrics only</span>
        </div>
        <div className="tw-object-graph-visual-grid">
          <div className="tw-object-graph-visual-card tw-object-graph-flow-card">
            <div className="tw-object-graph-visual-card-header">
              <div><strong>Dependency Flow Map</strong><span>Layered propagation from a selected object</span></div>
              <span>{visualFlowMap?.found ? `${visualFlowMap.nodes.length} objects` : "WHAT-IF / FLOW"}</span>
            </div>
            <div className="tw-object-graph-visual-controls">
              <label>FOCUS OBJECT
                <select value={visualFlowRoot} onChange={(event) => { setVisualFlowRootId(event.target.value); setVisualFlowRequested(false); }}>
                  {candidateVisibleNodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
                </select>
              </label>
              <label>FLOW DIRECTION
                <select value={visualFlowDirection} onChange={(event) => { setVisualFlowDirection(event.target.value as "dependents" | "prerequisites"); setVisualFlowRequested(false); }}>
                  <option value="dependents">Find dependents</option>
                  <option value="prerequisites">Find prerequisites</option>
                </select>
              </label>
              <label>DEPTH
                <select value={visualFlowDepth} onChange={(event) => { setVisualFlowDepth(Number(event.target.value)); setVisualFlowRequested(false); }}>
                  <option value={1}>1 hop</option><option value={2}>2 hops</option><option value={3}>3 hops</option><option value={4}>4 hops</option><option value={5}>5 hops</option>
                </select>
              </label>
              <button type="button" className="tw-object-graph-secondary" disabled={!visualFlowRoot || candidateVisibleNodes.length === 0} onClick={() => setVisualFlowRequested(true)}>Build flow map</button>
            </div>
            {visualFlowMap && (
              visualFlowMap.found && visualFlowLayout ? (
                <>
                  <div className="tw-object-graph-flow-scroll">
                    <svg
                      className="tw-object-graph-flow-svg"
                      width={visualFlowLayout.width}
                      height={visualFlowLayout.height}
                      viewBox={`0 0 ${visualFlowLayout.width} ${visualFlowLayout.height}`}
                      role="img"
                      aria-label={`Dependency flow with ${visualFlowMap.nodes.length} displayed objects`}
                    >
                      <defs>
                        <marker id="tw-object-graph-flow-arrow" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto">
                          <path d="M0,0 L6,3 L0,6 Z" className="tw-object-graph-flow-arrowhead" />
                        </marker>
                      </defs>
                      {visualFlowMap.levels.map((level) => {
                        const first = visualFlowLayout.positions.get(level.nodes[0]?.node.id);
                        return first ? <text key={level.depth} x={first.x} y="17" className="tw-object-graph-flow-layer-label">{level.depth === 0 ? "FOCUS" : `LAYER ${level.depth}`}</text> : null;
                      })}
                      {visualFlowMap.links.map((link) => {
                        const from = visualFlowLayout.positions.get(link.source);
                        const to = visualFlowLayout.positions.get(link.target);
                        return from && to ? (
                          <path
                            key={`${link.source}-${link.target}`}
                            d={`M ${from.x + 190} ${from.y + 15} C ${from.x + 214} ${from.y + 15}, ${to.x - 24} ${to.y + 15}, ${to.x} ${to.y + 15}`}
                            className="tw-object-graph-flow-link"
                            markerEnd="url(#tw-object-graph-flow-arrow)"
                          />
                        ) : null;
                      })}
                      {visualFlowMap.nodes.map((item) => {
                        const point = visualFlowLayout.positions.get(item.node.id);
                        if (!point) return null;
                        return (
                          <g
                            key={item.node.id}
                            className={item.depth === 0 ? "tw-object-graph-flow-node is-root" : "tw-object-graph-flow-node"}
                            role="button"
                            tabIndex={0}
                            aria-label={`Select ${item.node.title}`}
                            onClick={() => setSelectedNodeId(item.node.id)}
                            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedNodeId(item.node.id); } }}
                          >
                            <rect x={point.x} y={point.y} width="190" height="30" rx="6" />
                            <text x={point.x + 9} y={point.y + 19}>{item.node.title.length > 25 ? `${item.node.title.slice(0, 24)}…` : item.node.title}</text>
                            <title>{item.node.title}{item.edge ? ` · ${getObjectGraphRelationshipLabel(item.edge.relation)}` : " · Focus object"}</title>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                  <div className="tw-object-graph-visual-footnote">
                    {visualFlowMap.totalImpacts} reachable dependency objects within selected depth · showing {visualFlowMap.nodes.length - 1}
                    {visualFlowMap.hiddenCount > 0 ? ` · ${visualFlowMap.hiddenCount} omitted for readability` : ""}
                    {visualFlowMap.hasMore ? " · additional branches/depth remain" : ""}
                  </div>
                </>
              ) : <div className="tw-object-graph-visual-empty">No dependency flow found for this object in the current filtered graph.</div>
            )}
          </div>

          <div className="tw-object-graph-visual-card">
            <div className="tw-object-graph-visual-card-header">
              <div><strong>Structural Impact Heatmap</strong><span>Relative connection concentration · not task risk</span></div>
              <span>{structuralHeatmap.total.toLocaleString()} OBJECTS</span>
            </div>
            <div className="tw-object-graph-heat-legend">
              <span>LOW</span>
              {[0,1,2,3,4].map((level) => <i key={level} className={`is-heat-${level}`} />)}
              <span>HIGH</span>
            </div>
            <div className="tw-object-graph-heat-grid">
              {structuralHeatmap.tiles.map((tile) => (
                <button
                  key={tile.node.id}
                  type="button"
                  className={`tw-object-graph-heat-tile is-heat-${tile.level}`}
                  onClick={() => setSelectedNodeId(tile.node.id)}
                  title={`${tile.node.title} · ${tile.degree} links · structural score ${(tile.score * 100).toFixed(0)}%${tile.isArticulationPoint ? " · critical connector" : ""}`}
                >
                  <span>{tile.node.title}</span><small>{tile.degree} links{tile.isArticulationPoint ? " · connector" : ""}</small>
                </button>
              ))}
              {!structuralHeatmap.tiles.length && <span className="tw-object-graph-visual-empty">No structural metrics available.</span>}
            </div>
            {structuralHeatmap.hiddenCount > 0 && <div className="tw-object-graph-visual-footnote">Showing the 36 highest relative structural scores; {structuralHeatmap.hiddenCount} more objects remain in the graph.</div>}
            <div className="tw-object-graph-visual-footnote">Score combines degree, component size, relationship count and articulation status. It describes topology, not urgency, priority or real-world impact.</div>
          </div>

          <div className="tw-object-graph-visual-card tw-object-graph-centrality-card">
            <div className="tw-object-graph-visual-card-header">
              <div><strong>Object Centrality Explorer</strong><span>Ranked structural importance</span></div>
              <label className="tw-object-graph-centrality-sort">RANK BY
                <select value={centralitySort} onChange={(event) => setCentralitySort(event.target.value as typeof centralitySort)}>
                  <option value="degree">Total degree</option>
                  <option value="inDegree">Incoming links</option>
                  <option value="outDegree">Outgoing links</option>
                  <option value="componentSize">Component size</option>
                  <option value="degreeCentrality">Degree centrality</option>
                  <option value="relationshipCount">Relationship count</option>
                </select>
              </label>
            </div>
            <div className="tw-object-graph-centrality-list">
              {centralityRanking.rows.map((row) => (
                <div key={row.node.id} className="tw-object-graph-centrality-row">
                  <span className="tw-object-graph-centrality-rank">{String(row.rank).padStart(2, "0")}</span>
                  <button type="button" className="tw-object-graph-centrality-name" onClick={() => setSelectedNodeId(row.node.id)} title="Open object in inspector">{row.node.title}</button>
                  <div className="tw-object-graph-centrality-track"><i style={{ width: `${Math.max(0, row.value / centralityMaximum * 100)}%` }} /></div>
                  <strong>{centralitySort === "degreeCentrality" ? `${(row.value * 100).toFixed(1)}%` : row.value.toLocaleString()}</strong>
                </div>
              ))}
              {!centralityRanking.rows.length && <span className="tw-object-graph-visual-empty">No objects to rank.</span>}
            </div>
            {centralityRanking.hiddenCount > 0 && <div className="tw-object-graph-visual-footnote">Showing 16 of {centralityRanking.total} objects. Rankings are descriptive, not priority assignments.</div>}
          </div>
        </div>
      </section>

      <section className="tw-object-graph-scenario" aria-label="Graph Scenario Simulation">
        <div className="tw-object-graph-scenario-header">
          <div><span>WHAT-IF ENVIRONMENT / TEMPORARY PROJECTION</span><strong>Graph Scenario Simulation</strong></div>
          <span>Hypothetical only · Never persisted</span>
        </div>
        <div className="tw-object-graph-scenario-controls">
          <label>SCENARIO OPERATION
            <select value={scenarioKind} onChange={(event) => { setScenarioKind(event.target.value as typeof scenarioKind); setScenarioRequested(false); }}>
              <option value="add-relationship">Add relationship</option>
              <option value="remove-relationship">Remove relationship</option>
              <option value="exclude-object">Exclude object</option>
            </select>
          </label>
          {scenarioKind === "add-relationship" ? (
            <>
              <label>FROM OBJECT
                <select value={scenarioSource} onChange={(event) => { setScenarioSourceId(event.target.value); setScenarioRequested(false); }}>
                  {candidateVisibleNodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
                </select>
              </label>
              <label>TO OBJECT
                <select value={scenarioTarget} onChange={(event) => { setScenarioTargetId(event.target.value); setScenarioRequested(false); }}>
                  {candidateVisibleNodes.filter((node) => node.id !== scenarioSource).map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
                </select>
              </label>
              <label>RELATIONSHIP
                <select value={scenarioRelation} onChange={(event) => { setScenarioRelation(event.target.value); setScenarioRequested(false); }}>
                  <option value="depends-on">Depends on</option>
                  <option value="supports-task">Supports task</option>
                  <option value="belongs-to">Belongs to</option>
                  <option value="related-task">Related to</option>
                  <option value="links-to">Links to</option>
                </select>
              </label>
            </>
          ) : scenarioKind === "remove-relationship" ? (
            <label>EXISTING RELATIONSHIP
              <select value={scenarioEdge?.id ?? ""} onChange={(event) => { setScenarioEdgeId(event.target.value); setScenarioRequested(false); }}>
                {scenarioEdgeOptions.map((edge) => (
                  <option key={edge.id} value={edge.id}>{candidateVisibleNodes.find((node) => node.id === edge.source)?.title ?? edge.source} → {candidateVisibleNodes.find((node) => node.id === edge.target)?.title ?? edge.target} · {edge.relation}</option>
                ))}
              </select>
            </label>
          ) : (
            <label>OBJECT TO EXCLUDE
              <select value={scenarioNode?.id ?? ""} onChange={(event) => { setScenarioNodeId(event.target.value); setScenarioRequested(false); }}>
                {candidateVisibleNodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
              </select>
            </label>
          )}
          <button type="button" className="tw-object-graph-secondary" disabled={candidateVisibleNodes.length === 0 || (scenarioKind === "add-relationship" && (!scenarioSource || !scenarioTarget)) || (scenarioKind === "remove-relationship" && scenarioEdgeOptions.length === 0)} onClick={() => setScenarioRequested(true)}>Run scenario</button>
        </div>
        <div className="tw-object-graph-scenario-notice">
          The baseline is the current filtered graph. Scenario changes exist only in this comparison; they do not alter the canvas, source records, or Vault.
        </div>
        {scenarioResult && (
          scenarioResult.valid ? (
            <>
              <div className="tw-object-graph-scenario-metrics">
                <div className="tw-object-graph-scenario-metric"><span>OBJECTS</span><strong>{scenarioResult.before.nodeCount} → {scenarioResult.after.nodeCount}</strong></div>
                <div className="tw-object-graph-scenario-metric"><span>RELATIONSHIPS</span><strong>{scenarioResult.before.relationshipCount} → {scenarioResult.after.relationshipCount}</strong></div>
                <div className="tw-object-graph-scenario-metric"><span>CONNECTED</span><strong>{scenarioResult.before.connectedNodeCount} → {scenarioResult.after.connectedNodeCount}</strong></div>
                <div className="tw-object-graph-scenario-metric"><span>GROUPS</span><strong>{scenarioResult.before.componentCount} → {scenarioResult.after.componentCount}</strong></div>
                <div className="tw-object-graph-scenario-metric"><span>ISOLATED</span><strong>{scenarioResult.before.isolatedCount} → {scenarioResult.after.isolatedCount}</strong></div>
                <div className="tw-object-graph-scenario-metric"><span>CONNECTORS</span><strong>{scenarioResult.before.articulationCount} → {scenarioResult.after.articulationCount}</strong></div>
                <div className="tw-object-graph-scenario-metric"><span>DENSITY</span><strong>{(scenarioResult.before.density * 100).toFixed(1)} → {(scenarioResult.after.density * 100).toFixed(1)}%</strong></div>
              </div>
              <div className="tw-object-graph-scenario-comparison">
                <div className="tw-object-graph-scenario-side">
                  <strong>Before scenario</strong>
                  <div><span>Components</span><b>{scenarioResult.before.componentCount}</b></div>
                  <div><span>Relationships</span><b>{scenarioResult.before.relationshipCount}</b></div>
                  <div><span>Isolated objects</span><b>{scenarioResult.before.isolatedCount}</b></div>
                </div>
                <div className="tw-object-graph-scenario-side">
                  <strong>After scenario</strong>
                  <div><span>Components</span><b>{scenarioResult.after.componentCount}</b></div>
                  <div><span>Relationships</span><b>{scenarioResult.after.relationshipCount}</b></div>
                  <div><span>Isolated objects</span><b>{scenarioResult.after.isolatedCount}</b></div>
                </div>
              </div>
              <div className="tw-object-graph-scenario-delta">
                <div className="tw-object-graph-scenario-delta-header"><strong>Scenario Comparison View</strong><span>BEFORE / AFTER</span></div>
                {[
                  { label: "Relationships", before: scenarioResult.before.relationshipCount, after: scenarioResult.after.relationshipCount },
                  { label: "Connected objects", before: scenarioResult.before.connectedNodeCount, after: scenarioResult.after.connectedNodeCount },
                  { label: "Components", before: scenarioResult.before.componentCount, after: scenarioResult.after.componentCount },
                  { label: "Isolated objects", before: scenarioResult.before.isolatedCount, after: scenarioResult.after.isolatedCount },
                  { label: "Critical connectors", before: scenarioResult.before.articulationCount, after: scenarioResult.after.articulationCount },
                  { label: "Network density", before: scenarioResult.before.density * 100, after: scenarioResult.after.density * 100, suffix: "%" }
                ].map((metric) => {
                  const maximum = Math.max(1, metric.before, metric.after);
                  const change = metric.after - metric.before;
                  const display = (value: number) => `${metric.suffix === "%" ? value.toFixed(1) : value.toLocaleString()}${metric.suffix ?? ""}`;
                  return (
                    <div key={metric.label} className="tw-object-graph-scenario-delta-row">
                      <div><span>{metric.label}</span><small>{display(metric.before)} → {display(metric.after)} <b className={change > 0 ? "is-up" : change < 0 ? "is-down" : ""}>{change > 0 ? "+" : ""}{metric.suffix === "%" ? change.toFixed(1) : change.toLocaleString()}{metric.suffix ?? ""}</b></small></div>
                      <div className="tw-object-graph-scenario-delta-bars">
                        <i className="is-before" style={{ width: `${Math.max(0, metric.before / maximum * 100)}%` }} />
                        <i className="is-after" style={{ width: `${Math.max(0, metric.after / maximum * 100)}%` }} />
                      </div>
                    </div>
                  );
                })}
                <div className="tw-object-graph-scenario-delta-legend"><span><i className="is-before" /> Before</span><span><i className="is-after" /> After</span></div>
              </div>
              <div className="tw-object-graph-scenario-changes">
                <div className="tw-object-graph-scenario-change-list">
                  <strong>Added connections</strong>
                  {scenarioResult.addedEdges.length ? scenarioResult.addedEdges.map((edge) => (
                    <span key={edge.id}>＋ {candidateVisibleNodes.find((node) => node.id === edge.source)?.title} → {candidateVisibleNodes.find((node) => node.id === edge.target)?.title} · {edge.relation} (scenario)</span>
                  )) : <span>None</span>}
                </div>
                <div className="tw-object-graph-scenario-change-list">
                  <strong>Removed structure</strong>
                  {scenarioResult.removedNodes.map((node) => <span key={node.id}>− Object: {node.title}</span>)}
                  {scenarioResult.removedEdges.map((edge) => <span key={edge.id}>− {candidateVisibleNodes.find((node) => node.id === edge.source)?.title} → {candidateVisibleNodes.find((node) => node.id === edge.target)?.title} · {edge.relation}</span>)}
                  {!scenarioResult.removedNodes.length && !scenarioResult.removedEdges.length && <span>None</span>}
                </div>
                <div className="tw-object-graph-scenario-change-list">
                  <strong>Structurally affected objects ({scenarioResult.changedNodes.length})</strong>
                  {scenarioResult.changedNodes.length ? scenarioResult.changedNodes.slice(0, 12).map((item) => (
                    <button key={item.node.id} type="button" className="tw-object-graph-scenario-change-item" onClick={() => setSelectedNodeId(item.node.id)}>
                      <span>{item.node.title}</span><small>{item.changes.join(", ")}</small>
                    </button>
                  )) : <span>No existing object's structural metrics changed.</span>}
                  {scenarioResult.changedNodes.length > 12 && <span>And {scenarioResult.changedNodes.length - 12} more objects.</span>}
                </div>
              </div>
              <div className="tw-object-graph-scenario-notice">"Structurally affected" means one or more graph metrics changed in the hypothetical projection. It is not a prediction of real-world task or business outcomes.</div>
            </>
          ) : <div className="tw-object-graph-scenario-notice is-error">{scenarioResult.reason}</div>
        )}
      </section>

      <section className="tw-object-graph-impact" aria-label="Graph Impact Analysis">
        <div className="tw-object-graph-impact-header">
          <div><span>DEPENDENCY PROPAGATION / CHANGE SCOPE</span><strong>Graph Impact Analysis</strong></div>
          <span className="tw-object-graph-impact-scope">Dependency-only traversal · Context shown separately</span>
        </div>
        <div className="tw-object-graph-impact-controls">
          <label>FOCUS OBJECT
            <select value={impactRoot} onChange={(event) => { setImpactRootId(event.target.value); setImpactRequested(false); }}>
              {candidateVisibleNodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
            </select>
          </label>
          <label>IMPACT DIRECTION
            <select value={impactFlow} onChange={(event) => { setImpactFlow(event.target.value as "dependents" | "prerequisites"); setImpactRequested(false); }}>
              <option value="dependents">Find dependents</option>
              <option value="prerequisites">Find prerequisites</option>
            </select>
          </label>
          <label>MAX DEPTH
            <select value={impactDepth} onChange={(event) => { setImpactDepth(Number(event.target.value)); setImpactRequested(false); }}>
              <option value={1}>1 hop</option><option value={2}>2 hops</option><option value={3}>3 hops</option><option value={4}>4 hops</option><option value={5}>5 hops</option>
            </select>
          </label>
          <button type="button" className="tw-object-graph-secondary" disabled={!impactRoot || candidateVisibleNodes.length === 0} onClick={() => setImpactRequested(true)}>Analyze impact</button>
        </div>
        {impactAnalysis && (
          <>
            <div className="tw-object-graph-impact-metrics">
              <div className="tw-object-graph-impact-metric"><span>DIRECT {impactFlow.toUpperCase()}</span><strong>{impactAnalysis.direct.length}</strong></div>
              <div className="tw-object-graph-impact-metric"><span>INDIRECT {impactFlow.toUpperCase()}</span><strong>{impactAnalysis.indirect.length}</strong></div>
              <div className="tw-object-graph-impact-metric"><span>RELATED CONTEXT</span><strong>{impactAnalysis.relatedContext.length}</strong></div>
              <div className="tw-object-graph-impact-metric"><span>DEPENDENCY EDGES</span><strong>{impactAnalysis.dependencyEdgeCount}</strong></div>
            </div>
            <div className="tw-object-graph-impact-columns">
              <div className="tw-object-graph-impact-card">
                <strong>{impactFlow === "dependents" ? "Direct dependents" : "Direct prerequisites"}</strong>
                <div className="tw-object-graph-impact-list">
                  {impactAnalysis.direct.length ? impactAnalysis.direct.map((item) => (
                    <button key={item.node.id} type="button" className="tw-object-graph-impact-item" onClick={() => setSelectedNodeId(item.node.id)} title={`Connected through ${item.edge.relation}`}>
                      <span>{item.node.title}</span><small>{getObjectGraphRelationshipLabel(item.edge.relation)}</small>
                    </button>
                  )) : <span className="tw-object-graph-impact-empty">No direct dependency links in this direction.</span>}
                </div>
              </div>
              <div className="tw-object-graph-impact-card">
                <strong>{impactFlow === "dependents" ? "Indirect dependents" : "Indirect prerequisites"}</strong>
                <div className="tw-object-graph-impact-list">
                  {impactAnalysis.indirect.length ? impactAnalysis.indirect.map((item) => (
                    <button key={item.node.id} type="button" className="tw-object-graph-impact-item" onClick={() => setSelectedNodeId(item.node.id)} title={`Reached through ${item.viaNodeId} at depth ${item.depth}`}>
                      <span>{item.node.title}</span><small>{item.depth} hops</small>
                    </button>
                  )) : <span className="tw-object-graph-impact-empty">No indirect dependency chain found.</span>}
                </div>
                {impactAnalysis.hasMore && <span className="tw-object-graph-impact-note">More dependency impact exists beyond this depth. Increase Max depth to continue.</span>}
              </div>
              <div className="tw-object-graph-impact-card">
                <strong>Related context</strong>
                <div className="tw-object-graph-impact-list">
                  {impactAnalysis.relatedContext.length ? impactAnalysis.relatedContext.slice(0, 12).map((item) => (
                    <button key={item.node.id} type="button" className="tw-object-graph-impact-item" onClick={() => setSelectedNodeId(item.node.id)} title={item.relationships.map((entry) => entry.edge.relation).join(", ")}>
                      <span>{item.node.title}</span><small>{getObjectGraphTypeLabel(item.node.type)}</small>
                    </button>
                  )) : <span className="tw-object-graph-impact-empty">No non-dependency context links found.</span>}
                </div>
                {impactAnalysis.relatedContext.length > 12 && <span className="tw-object-graph-impact-note">Showing 12 of {impactAnalysis.relatedContext.length} contextual objects.</span>}
              </div>
            </div>
            <p className="tw-object-graph-impact-note">
              {impactFlow === "dependents"
                ? "Dependents are traced backwards from objects they depend on. Contextual links are not counted as propagated impact."
                : "Prerequisites follow the stored dependency direction. Contextual links are not counted as propagated impact."}
            </p>
          </>
        )}
      </section>

      <section className="tw-object-graph-pathfinding" aria-label="Relationship pathfinding">
        <div className="tw-object-graph-pathfinding-header">
          <div><span>ROUTE ANALYSIS / SHORTEST CONNECTION</span><strong>Relationship Pathfinding</strong></div>
          <span>{relationshipPath?.found ? `${relationshipPath.distance} HOPS` : "OBJECT TO OBJECT"}</span>
        </div>
        <div className="tw-object-graph-pathfinding-controls">
          <label>START OBJECT
            <select value={pathStart} onChange={(event) => { setPathStartId(event.target.value); setPathRequested(false); }}>
              {candidateVisibleNodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
            </select>
          </label>
          <label>DESTINATION
            <select value={pathEnd} onChange={(event) => { setPathEndId(event.target.value); setPathRequested(false); }}>
              {candidateVisibleNodes.map((node) => <option key={node.id} value={node.id}>{node.title}</option>)}
            </select>
          </label>
          <label>TRAVERSAL
            <select value={pathDirection} onChange={(event) => { setPathDirection(event.target.value as "directed" | "both"); setPathRequested(false); }}>
              <option value="directed">Directed</option>
              <option value="both">Bidirectional</option>
            </select>
          </label>
          <button type="button" className="tw-object-graph-secondary" disabled={candidateVisibleNodes.length < 1} onClick={() => setPathRequested(true)}>Find path</button>
        </div>
        {relationshipPath && (
          <div className="tw-object-graph-pathfinding-result" aria-live="polite">
            {relationshipPath.found ? (
              <>
                <div className="tw-object-graph-pathfinding-chain">
                  {relationshipPath.nodes.map((node, index) => (
                    <React.Fragment key={node.id}>
                      {index > 0 && <span className="tw-object-graph-pathfinding-arrow">→</span>}
                      <button type="button" className="tw-object-graph-pathfinding-node" onClick={() => setSelectedNodeId(node.id)}>{node.title}</button>
                    </React.Fragment>
                  ))}
                </div>
                <div className="tw-object-graph-pathfinding-detail">
                  {relationshipPath.edges.map((edge, index) => `${relationshipPath.nodes[index]?.title} —${getObjectGraphRelationshipLabel(edge.relation)}→ ${relationshipPath.nodes[index + 1]?.title}`).join(" · ")}
                </div>
              </>
            ) : <div className="tw-object-graph-pathfinding-detail">No connection found in the current filtered graph. Try bidirectional traversal or adjust relationship filters.</div>}
          </div>
        )}
      </section>

      <div className="tw-object-graph-metrics">
        <div><span>NODES</span><strong>{combinedSnapshot?.counts.nodes ?? "—"}</strong></div>
        <div><span>RELATIONSHIPS</span><strong>{combinedSnapshot?.counts.edges ?? "—"}</strong></div>
        <div><span>VISIBLE</span><strong>{visibleNodes.length}{filteredNodes.length > visibleNodes.length ? ` / ${filteredNodes.length}` : ""}</strong></div>
        <div className="tw-object-graph-limit"><label htmlFor="tw-object-graph-limit">VISIBLE NODE LIMIT <strong>{settings.visibleNodeLimit}</strong></label><input id="tw-object-graph-limit" type="range" min="60" max="300" step="20" value={settings.visibleNodeLimit} onChange={(event) => { void updateSettings({ visibleNodeLimit: Number(event.target.value) }); }} /></div>
      </div>

      {error && <div className="tw-object-graph-error" role="alert">{error}</div>}
      {loading && <div className="tw-object-graph-loading"><span className="tw-object-graph-spinner" />Building native graph projection…</div>}

      {!loading && combinedSnapshot && (
        <div className={`tw-object-graph-workspace is-${settings.layoutMode}`}>
          <div className={`tw-object-graph-canvas is-${settings.layoutMode}`}>
            {visibleNodes.length === 0 ? (
              <div className="tw-object-graph-empty">{query || filter !== "all" ? "No objects match this filter." : "No native objects are available yet."}</div>
            ) : (
              <>
                <div className="tw-object-graph-viewport-controls" role="group" aria-label="Canvas navigation">
                  <button type="button" className="tw-object-graph-viewport-button" aria-label="Zoom out" title="Zoom out" onClick={() => zoomCanvas(1 / 1.2)} disabled={viewport.scale <= 0.25}>−</button>
                  <span className="tw-object-graph-zoom-level" aria-live="polite">{Math.round(viewport.scale * 100)}%</span>
                  <button type="button" className="tw-object-graph-viewport-button" aria-label="Zoom in" title="Zoom in" onClick={() => zoomCanvas(1.2)} disabled={viewport.scale >= 3}>+</button>
                  <span className="tw-object-graph-viewport-divider" />
                  <button type="button" className="tw-object-graph-viewport-text-button" onClick={fitCanvas} title="Fit all visible nodes">Fit</button>
                  <button type="button" className="tw-object-graph-viewport-text-button" onClick={centerCanvas} title="Center graph at 100%">Center</button>
                </div>
                <svg
                  viewBox="0 0 1000 800"
                  role="img"
                  aria-label={`Graph with ${visibleNodes.length} visible objects and ${visibleEdges.length} relationships`}
                  className={canvasDragging ? "is-panning" : ""}
                  onWheel={handleCanvasWheel}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={finishCanvasPan}
                  onPointerCancel={finishCanvasPan}
                >
                <defs><pattern id="tw-object-graph-grid" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" className="tw-object-graph-grid-dot" /></pattern></defs>
                <rect width="1000" height="800" fill="url(#tw-object-graph-grid)" />
                <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
                {isClusterLayout && clusters.map((cluster) => (
                  <g key={cluster.id} className="tw-object-graph-cluster">
                    <path
                      d={clusterHullPaths.get(cluster.id) ?? ""}
                      className="tw-object-graph-cluster-hull"
                      style={{ color: cluster.color, fill: cluster.color, stroke: cluster.color }}
                    />
                    <text
                      x={cluster.centerX}
                      y={cluster.centerY - cluster.radius - 11}
                      textAnchor="middle"
                      className="tw-object-graph-cluster-label"
                    >{cluster.name}</text>
                  </g>
                ))}
                {visibleEdges.map((edge) => {
                  const from = positionById.get(edge.source);
                  const to = positionById.get(edge.target);
                  if (!from || !to) return null;
                  if (!isClusterLayout) {
                    return <line key={edge.id} x1={from.x} y1={from.y} x2={to.x} y2={to.y} className={`tw-object-graph-edge is-${edge.type}`} />;
                  }
                  const isInternal = from.clusterId === to.clusterId;
                  return (
                    <path
                      key={edge.id}
                      d={buildObjectGraphEdgePath(edge, positionById, clusterById)}
                      className={`tw-object-graph-edge is-${edge.type} ${isInternal ? "is-internal" : "is-bridge"}`}
                    />
                  );
                })}
                {positions.map(({ node, x, y, clusterColor, clusterName }) => {
                  const nodeColor = node.color || clusterColor;
                  const selected = selectedNodeId === node.id;
                  return (
                    <g key={node.id} style={isClusterLayout ? { color: nodeColor } : undefined} className={`tw-object-graph-node is-${node.type} ${selected ? "is-selected" : ""}`} role="button" tabIndex={0} aria-label={`${getObjectGraphTypeLabel(node.type)}: ${node.title}`} aria-pressed={selected} onClick={() => setSelectedNodeId(node.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedNodeId(node.id); } }}>
                      {isClusterLayout ? (
                        <>
                          <circle className="tw-object-graph-node-aura" cx={x} cy={y} r={selected ? 18 : 14} style={{ fill: nodeColor }} />
                          <circle className="tw-object-graph-node-core" cx={x} cy={y} r={selected ? 10 : 7} style={{ fill: nodeColor }} />
                          {selected && <circle className="tw-object-graph-node-selection" cx={x} cy={y} r="14" />}
                        </>
                      ) : (
                        <circle cx={x} cy={y} r={selected ? 10 : 7} style={node.color ? { fill: node.color } : undefined} />
                      )}
                      {visibleLabelNodeIds.has(node.id) && <text x={x} y={y + 23} textAnchor="middle">{node.title.length > 20 ? `${node.title.slice(0, 18)}…` : node.title}</text>}
                      <title>{`${node.title} · ${node.subtitle} · ${node.status}${isClusterLayout ? ` · ${clusterName}` : ""}`}</title>
                    </g>
                  );
                })}
                </g>
                </svg>
              </>
            )}
          </div>
          <aside className="tw-object-graph-inspector">
            <div className="tw-object-graph-inspector-title">OBJECT INSPECTOR</div>
            {selectedNode ? (
              <>
                <span className={`tw-object-graph-type is-${selectedNode.type}`}>{selectedNode.type.toUpperCase()}</span>
                <h2>{selectedNode.title}</h2><p>{selectedNode.subtitle}</p>
                <div className="tw-object-graph-inspector-row"><span>SOURCE</span><strong>{selectedNode.source === "vault" ? "OBSIDIAN VAULT" : "ACHERNUS NATIVE"}</strong></div>
                <div className="tw-object-graph-inspector-row"><span>STATUS</span><strong>{selectedNode.status || "—"}</strong></div>
                <div className="tw-object-graph-inspector-row"><span>RECORD / PATH</span><code>{selectedNode.recordId}</code></div>
                <div className="tw-object-graph-inspector-row"><span>NAMESPACE</span><code>{selectedNode.id.split(":").slice(0, 2).join(":")}</code></div>
                <section className="tw-object-graph-connections" aria-label="Connected objects">
                  <div className="tw-object-graph-connections-heading"><span>CONNECTED OBJECTS</span><strong>{selectedConnections.length}</strong></div>
                  {selectedConnections.length ? (
                    <div className="tw-object-graph-connections-list">
                      {selectedConnections.map(({ edge, node, direction }) => (
                        <button type="button" className="tw-object-graph-connection" key={edge.id} onClick={() => setSelectedNodeId(node.id)}>
                          <i className={`is-${node.type}`} aria-hidden="true" />
                          <span><strong>{node.title}</strong><small>{direction.toUpperCase()} · {edge.relation.replace(/-/g, " ")}</small></span>
                          <b aria-hidden="true">↗</b>
                        </button>
                      ))}
                    </div>
                  ) : <p className="tw-object-graph-connections-empty">No connected objects in the current projection.</p>}
                </section>
                <button type="button" className="tw-object-graph-secondary tw-object-graph-open-source" onClick={() => onOpenNode(selectedNode)}>Open source object <span aria-hidden="true">↗</span></button>
              </>
            ) : <div className="tw-object-graph-inspector-empty">Select a node to inspect its source object.</div>}
            <div className="tw-object-graph-legend">{GRAPH_FILTERS.filter((item) => item.value !== "all").map((item) => <div key={item.value}><i className={`is-${item.value}`} /><span>{item.label}</span></div>)}</div>
          </aside>
        </div>
      )}

      <footer className="tw-object-graph-footer">READ-ONLY PROJECTION <span>·</span> ORIGINAL FILES ARE NEVER MODIFIED <span>·</span> BATCHED INDEXING · NO FORCE SIMULATION</footer>
    </section>
  );
}
