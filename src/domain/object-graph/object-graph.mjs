const NODE_TYPES = ["task", "project", "goal", "project-goal", "milestone", "habit", "board", "crm-contact", "crm-company", "crm-deal", "crm-activity", "note"];

function list(value) { return Array.isArray(value) ? value : []; }
function text(value, fallback = "") { return typeof value === "string" && value.trim() ? value.trim() : fallback; }
function isArchived(record) { return record?.archivedAt !== null && record?.archivedAt !== undefined; }

/** Read-only projection: canonical records stay in their current domain stores. */
export function buildNativeObjectGraph(input = {}, options = {}) {
  const includeArchived = options.includeArchived === true;
  const tasks = list(input.tasks).filter((item) => includeArchived || !isArchived(item));
  const projects = list(input.projects).filter((item) => includeArchived || !isArchived(item));
  const habits = list(input.habits).filter((item) => includeArchived || item?.status !== "archived");
  const goals = list(input.goals);
  const boards = list(input.boards);
  const dependencies = list(input.dependencies);
  const taskTags = list(input.taskTags);
  const projectGoals = list(input.projectGoals);
  const milestones = list(input.milestones);
  const crmContacts = list(input.crmContacts);
  const crmCompanies = list(input.crmCompanies);
  const crmDeals = list(input.crmDeals);
  const crmActivities = list(input.crmActivities);
  const nodes = [];
  const nodeIds = new Set();
  const edges = [];
  const edgeIds = new Set();

  const addNode = (type, record, title, subtitle, status, color = null, contextId = null) => {
    if (!record || typeof record.id !== "string" || !record.id.trim()) return null;
    const id = `achernus:${type}:${record.id}`;
    if (nodeIds.has(id)) return id;
    nodeIds.add(id);
    nodes.push({
      id, recordId: record.id, type, source: "native", contextId: typeof contextId === "string" ? contextId : null,
      title: text(title, type), subtitle: text(subtitle), status: text(status),
      color: typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : null,
      updatedAt: Number.isFinite(record.updatedAt) ? record.updatedAt : null
    });
    return id;
  };

  for (const task of tasks) addNode("task", task, task.title, task.issueKey ?? "Task", task.status);
  for (const project of projects) addNode("project", project, project.name, "Project", project.status, project.color);
  for (const habit of habits) addNode("habit", habit, habit.name, habit.category || "Habit", habit.status, habit.color);
  for (const goal of goals) addNode("goal", goal, goal.title, goal.category || "Global goal", goal.status);
  for (const goal of projectGoals) addNode("project-goal", goal, goal.title, "Project goal", goal.status, null, goal.projectId);
  for (const milestone of milestones) addNode("milestone", milestone, milestone.title, "Project milestone", milestone.status, null, milestone.projectId);
  for (const contact of crmContacts) addNode("crm-contact", contact, contact.name, contact.role || "CRM contact", contact.lifecycleStage);
  for (const company of crmCompanies) addNode("crm-company", company, company.name, company.industry || company.domain || "CRM company", "company");
  for (const deal of crmDeals) addNode("crm-deal", deal, deal.title, deal.currency ? `${deal.currency} ${deal.value}` : "Opportunity", deal.stage);
  for (const activity of crmActivities) addNode("crm-activity", activity, activity.title, activity.type || "CRM activity", activity.type);
  for (const board of boards) addNode("board", board, board.name, "Board", "active");

  const addEdge = (fromType, fromId, toType, toId, relation) => {
    if (!fromId || !toId) return;
    const source = `achernus:${fromType}:${fromId}`;
    const target = `achernus:${toType}:${toId}`;
    if (!nodeIds.has(source) || !nodeIds.has(target) || source === target) return;
    const id = `${source}|${relation}|${target}`;
    if (edgeIds.has(id)) return;
    edgeIds.add(id);
    edges.push({ id, source, target, type: "native", relation });
  };

  for (const task of tasks) {
    if (task.projectId) addEdge("task", task.id, "project", task.projectId, "belongs-to");
    if (task.parentId) addEdge("task", task.id, "task", task.parentId, "subtask-of");
  }
  for (const dependency of dependencies) {
    addEdge("task", dependency.taskId, "task", dependency.dependsOnTaskId, dependency.relationType || "depends-on");
  }
  for (const goal of goals) {
    for (const projectId of list(goal.linkedProjectIds)) addEdge("goal", goal.id, "project", projectId, "supports-project");
    for (const projectGoalId of list(goal.linkedProjectGoalIds)) addEdge("goal", goal.id, "project-goal", projectGoalId, "supports-project-goal");
    for (const taskId of list(goal.linkedTaskIds)) addEdge("goal", goal.id, "task", taskId, "supports-task");
  }
  for (const goal of projectGoals) {
    addEdge("project-goal", goal.id, "project", goal.projectId, "belongs-to");
    for (const taskId of list(goal.linkedTaskIds)) addEdge("project-goal", goal.id, "task", taskId, "supports-task");
  }
  for (const milestone of milestones) {
    addEdge("milestone", milestone.id, "project", milestone.projectId, "belongs-to");
    for (const taskId of list(milestone.linkedTaskIds)) addEdge("milestone", milestone.id, "task", taskId, "tracks-task");
    for (const prerequisiteId of list(milestone.dependsOnMilestoneIds)) addEdge("milestone", milestone.id, "milestone", prerequisiteId, "depends-on-milestone");
  }
  for (const contact of crmContacts) {
    if (contact.companyId) addEdge("crm-contact", contact.id, "crm-company", contact.companyId, "works-with");
    for (const projectId of list(contact.projectIds)) addEdge("crm-contact", contact.id, "project", projectId, "involved-in");
    for (const taskId of list(contact.linkedTaskIds)) addEdge("crm-contact", contact.id, "task", taskId, "related-task");
  }
  for (const company of crmCompanies) {
    for (const projectId of list(company.projectIds)) addEdge("crm-company", company.id, "project", projectId, "linked-project");
  }
  for (const deal of crmDeals) {
    if (deal.companyId) addEdge("crm-deal", deal.id, "crm-company", deal.companyId, "belongs-to-company");
    if (deal.contactId) addEdge("crm-deal", deal.id, "crm-contact", deal.contactId, "owned-by-contact");
    if (deal.projectId) addEdge("crm-deal", deal.id, "project", deal.projectId, "linked-project");
    for (const taskId of list(deal.linkedTaskIds)) addEdge("crm-deal", deal.id, "task", taskId, "supports-deal");
  }
  for (const activity of crmActivities) {
    if (activity.contactId) addEdge("crm-activity", activity.id, "crm-contact", activity.contactId, "about-contact");
    if (activity.companyId) addEdge("crm-activity", activity.id, "crm-company", activity.companyId, "about-company");
    if (activity.dealId) addEdge("crm-activity", activity.id, "crm-deal", activity.dealId, "about-deal");
    if (activity.projectId) addEdge("crm-activity", activity.id, "project", activity.projectId, "about-project");
    if (activity.taskId) addEdge("crm-activity", activity.id, "task", activity.taskId, "about-task");
  }
  for (const habit of habits) {
    for (const projectId of list(habit.linkedProjectIds)) addEdge("habit", habit.id, "project", projectId, "contributes-to");
    for (const goalId of list(habit.linkedGlobalGoalIds)) addEdge("habit", habit.id, "goal", goalId, "supports-goal");
  }
  for (const board of boards) {
    const filters = board?.filters ?? {};
    const projectId = filters.projectId;
    if (projectId && projectId !== "unassigned") addEdge("board", board.id, "project", projectId, "filters-project");
    // A board is a filtered view over canonical tasks, not a container that owns copies.
    // Only active tasks matching its persistent filters become relationships.
    for (const task of tasks) {
      if (isArchived(task)) continue;
      if (projectId === "unassigned" && task.projectId !== null) continue;
      if (projectId && projectId !== "unassigned" && task.projectId !== projectId) continue;
      if (filters.priority !== null && filters.priority !== undefined && task.priority !== filters.priority) continue;
      if (filters.tagId && !taskTags.some((link) => link.taskId === task.id && link.tagId === filters.tagId)) continue;
      addEdge("board", board.id, "task", task.id, "filters-task");
    }
  }

  const typeCounts = Object.fromEntries(NODE_TYPES.map((type) => [type, 0]));
  for (const node of nodes) typeCounts[node.type] = (typeCounts[node.type] || 0) + 1;
  nodes.sort((a, b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title));
  edges.sort((a, b) => a.relation.localeCompare(b.relation) || a.id.localeCompare(b.id));

  return { version: 1, source: "native", generatedAt: Date.now(), nodes, edges, counts: { nodes: nodes.length, edges: edges.length, byType: typeCounts } };
}

const OBJECT_GRAPH_CLUSTER_PALETTE = [
  "#62b786", "#e0a15e", "#d77bac", "#7898e8",
  "#dc777f", "#70b6b0", "#a58adf", "#d2b866"
];

function stableHash(value) {
  let hash = 2166136261;
  for (let index = 0; index < String(value).length; index++) {
    hash ^= String(value).charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function graphEdgeWeight(edge) {
  if (edge.type === "explicit") return 1.35;
  if (edge.type === "vault") return 0.72;
  const relation = text(edge.relation).toLowerCase();
  if (relation.startsWith("filters-")) return 0.38;
  if (relation.includes("depends")) return 1.12;
  if (relation.startsWith("supports") || relation.startsWith("belongs")) return 1.05;
  return 0.9;
}

function noteFolder(node) {
  const path = text(node.recordId);
  const separator = path.lastIndexOf("/");
  if (separator < 0) return text(node.subtitle, "Vault root");
  return path.slice(0, separator) || "Vault root";
}

/**
 * Build stable visual communities from the existing relationship projection.
 * This is a bounded, deterministic Louvain-style local-moving pass: it changes
 * only presentation groups and never adds, removes or rewrites graph edges.
 */
export function buildObjectGraphClusters(nodes, edges) {
  const safeNodes = list(nodes);
  const nodeIds = new Set(safeNodes.map((node) => node.id));
  const adjacency = new Map(safeNodes.map((node) => [node.id, new Map()]));

  for (const edge of list(edges)) {
    const source = edge.source;
    const target = edge.target;
    if (!nodeIds.has(source) || !nodeIds.has(target) || source === target) continue;
    const weight = graphEdgeWeight(edge);
    const sourceRow = adjacency.get(source);
    const targetRow = adjacency.get(target);
    sourceRow.set(target, (sourceRow.get(target) ?? 0) + weight);
    targetRow.set(source, (targetRow.get(source) ?? 0) + weight);
  }

  const degrees = new Map();
  let degreeTotal = 0;
  for (const node of safeNodes) {
    const degree = [...adjacency.get(node.id).values()].reduce((sum, weight) => sum + weight, 0);
    degrees.set(node.id, degree);
    degreeTotal += degree;
  }
  const totalWeight = degreeTotal / 2;

  const communityByNode = new Map();
  const communityTotals = new Map();
  for (const node of safeNodes) {
    const degree = degrees.get(node.id) ?? 0;
    let communityId;
    if (degree === 0) {
      communityId = node.type === "note"
        ? "orphan:note:" + noteFolder(node)
        : "orphan:" + node.type;
    } else {
      communityId = "node:" + node.id;
    }
    communityByNode.set(node.id, communityId);
    communityTotals.set(communityId, (communityTotals.get(communityId) ?? 0) + degree);
  }

  if (totalWeight > 0) {
    const orderedNodes = [...safeNodes].sort((a, b) =>
      (degrees.get(b.id) ?? 0) - (degrees.get(a.id) ?? 0) || a.id.localeCompare(b.id)
    );
    const denominator = 2 * totalWeight * totalWeight;
    const epsilon = 1e-10;

    for (let pass = 0; pass < 16; pass++) {
      let moved = false;
      for (const node of orderedNodes) {
        const degree = degrees.get(node.id) ?? 0;
        if (degree === 0) continue;

        const current = communityByNode.get(node.id);
        communityTotals.set(current, (communityTotals.get(current) ?? 0) - degree);

        const neighborWeights = new Map();
        for (const [neighborId, weight] of adjacency.get(node.id)) {
          const community = communityByNode.get(neighborId);
          neighborWeights.set(community, (neighborWeights.get(community) ?? 0) + weight);
        }

        let bestCommunity = current;
        let bestGain = (neighborWeights.get(current) ?? 0) / totalWeight
          - ((communityTotals.get(current) ?? 0) * degree) / denominator;

        const candidates = [...neighborWeights.keys()].filter((key) => key !== current).sort();
        for (const candidate of candidates) {
          const gain = (neighborWeights.get(candidate) ?? 0) / totalWeight
            - ((communityTotals.get(candidate) ?? 0) * degree) / denominator;
          if (gain > bestGain + epsilon) {
            bestGain = gain;
            bestCommunity = candidate;
          }
        }

        communityByNode.set(node.id, bestCommunity);
        communityTotals.set(bestCommunity, (communityTotals.get(bestCommunity) ?? 0) + degree);
        if (bestCommunity !== current) moved = true;
      }
      if (!moved) break;
    }
  }

  const membersByCommunity = new Map();
  for (const node of safeNodes) {
    const key = communityByNode.get(node.id);
    if (!membersByCommunity.has(key)) membersByCommunity.set(key, []);
    membersByCommunity.get(key).push(node);
  }

  const nodeDegree = (node) => degrees.get(node.id) ?? 0;
  const paletteSlot = (key) => stableHash(key) % OBJECT_GRAPH_CLUSTER_PALETTE.length;
  const clusters = [...membersByCommunity.entries()].map(([key, members]) => {
    members.sort((a, b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
    const anchors = members
      .filter((node) => ["project", "crm-company", "goal", "board"].includes(node.type))
      .sort((a, b) => nodeDegree(b) - nodeDegree(a) || a.title.localeCompare(b.title));
    const typeCounts = new Map();
    for (const node of members) typeCounts.set(node.type, (typeCounts.get(node.type) ?? 0) + 1);
    const dominantType = [...typeCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "objects";
    const folderName = members.every((node) => node.type === "note") ? noteFolder(members[0]) : "";
    const name = anchors[0]?.title || (folderName ? folderName.split("/").pop() : key.startsWith("orphan:") ? "Unlinked " + getObjectGraphTypeLabel(dominantType).toLowerCase() : getObjectGraphTypeLabel(dominantType) + " network");
    const stableKey = members.map((node) => node.id).sort()[0] ?? key;
    return {
      id: "cluster:" + stableKey,
      name: text(name, "Object cluster"),
      color: OBJECT_GRAPH_CLUSTER_PALETTE[paletteSlot(stableKey)],
      nodeIds: members.map((node) => node.id),
      size: members.length,
      typeCounts: Object.fromEntries(typeCounts)
    };
  });

  return clusters.sort((a, b) => b.size - a.size || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Pack each relationship community as a separate deterministic visual island. */
export function buildObjectGraphLayout(nodes, width = 1000, height = 800, edges = []) {
  const safeNodes = list(nodes);
  const clusters = buildObjectGraphClusters(safeNodes, edges);
  if (clusters.length === 0) return { positions: [], clusters: [] };

  const safeWidth = Math.max(320, Number(width) || 1000);
  const safeHeight = Math.max(280, Number(height) || 800);
  const columns = clusters.length === 1 ? 1 : Math.max(1, Math.ceil(Math.sqrt(clusters.length * safeWidth / safeHeight)));
  const rows = Math.max(1, Math.ceil(clusters.length / columns));
  const cellWidth = safeWidth / columns;
  const cellHeight = safeHeight / rows;
  const nodesById = new Map(safeNodes.map((node) => [node.id, node]));
  const positions = [];
  const laidOutClusters = [];

  clusters.forEach((cluster, clusterIndex) => {
    const column = clusterIndex % columns;
    const row = Math.floor(clusterIndex / columns);
    const centerX = cellWidth * (column + 0.5);
    const centerY = cellHeight * (row + 0.5);
    const members = cluster.nodeIds.map((id) => nodesById.get(id)).filter(Boolean);
    const cellRadius = Math.min(cellWidth, cellHeight) * 0.38;
    const spread = members.length <= 1
      ? 0
      : Math.min(cellRadius, 30 + Math.sqrt(members.length) * 11);
    const clusterPositions = [];

    members.forEach((node, index) => {
      const angle = index * GOLDEN_ANGLE + stableHash(node.id) % 31 * 0.013;
      const radius = members.length <= 1 ? 0 : spread * Math.sqrt((index + 0.5) / members.length);
      const point = {
        node,
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius * 0.84,
        clusterId: cluster.id,
        clusterName: cluster.name,
        clusterColor: cluster.color
      };
      positions.push(point);
      clusterPositions.push(point);
    });

    laidOutClusters.push({
      ...cluster,
      centerX,
      centerY,
      radius: Math.max(28, spread + 25),
      positions: clusterPositions
    });
  });

  return { positions, clusters: laidOutClusters };
}

/**
 * Classic Graph preserves the original Qubit Graph radial layout from before
 * Cluster communities were introduced. Nodes stay on type-specific rings and
 * every relationship remains a straight connection between its endpoints.
 */
export function layoutGraphNodes(nodes, width = 1000, height = 640) {
  const safeNodes = list(nodes);
  const safeWidth = Math.max(320, Number(width) || 1000);
  const safeHeight = Math.max(280, Number(height) || 640);
  const centerX = safeWidth / 2;
  const centerY = safeHeight / 2;
  const rings = {
    project: 85, goal: 120, "project-goal": 155, milestone: 190,
    habit: 225, board: 260, "crm-company": 295, "crm-contact": 325,
    "crm-deal": 355, "crm-activity": 380, task: 390, note: 390
  };
  const offsets = {
    project: -Math.PI / 2, goal: -Math.PI / 3, "project-goal": -Math.PI / 5,
    milestone: Math.PI / 4, habit: Math.PI / 6, board: Math.PI,
    "crm-company": Math.PI / 2, "crm-contact": -Math.PI / 2,
    "crm-deal": 0, "crm-activity": Math.PI, task: Math.PI / 6,
    note: Math.PI / 2
  };
  const groups = new Map(NODE_TYPES.map((type) => [type, []]));
  for (const node of safeNodes) {
    if (!groups.has(node.type)) groups.set(node.type, []);
    groups.get(node.type).push(node);
  }

  const positions = [];
  for (const [type, group] of groups) {
    group.forEach((node, index) => {
      const angle = (offsets[type] ?? 0) + (Math.PI * 2 * index) / Math.max(group.length, 1);
      const radius = rings[type] ?? 250;
      positions.push({
        node,
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius
      });
    });
  }
  return positions;
}

function convexHull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length <= 2) return sorted;
  const cross = (origin, a, b) => (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
  const lower = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (let index = sorted.length - 1; index >= 0; index--) {
    const point = sorted[index];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Generate a soft SVG membrane around one, two or many positioned nodes. */
export function buildObjectGraphHullPath(points, padding = 26) {
  const safePoints = list(points).filter((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y));
  if (safePoints.length === 0) return "";
  const pad = Math.max(8, Number(padding) || 26);
  if (safePoints.length === 1) {
    const point = safePoints[0];
    const radius = Math.max(7, Number(point.node?.size) || 7) + pad;
    return "M " + (point.x - radius) + " " + point.y
      + " a " + radius + " " + radius + " 0 1 0 " + (radius * 2) + " 0"
      + " a " + radius + " " + radius + " 0 1 0 " + (-radius * 2) + " 0 Z";
  }
  if (safePoints.length === 2) {
    const [first, second] = safePoints;
    const dx = second.x - first.x;
    const dy = second.y - first.y;
    const length = Math.hypot(dx, dy) || 1;
    const radius = Math.max(Number(first.node?.size) || 7, Number(second.node?.size) || 7) + pad;
    const px = (-dy / length) * radius;
    const py = (dx / length) * radius;
    return "M " + (first.x + px) + " " + (first.y + py)
      + " L " + (second.x + px) + " " + (second.y + py)
      + " A " + radius + " " + radius + " 0 0 1 " + (second.x - px) + " " + (second.y - py)
      + " L " + (first.x - px) + " " + (first.y - py)
      + " A " + radius + " " + radius + " 0 0 1 " + (first.x + px) + " " + (first.y + py) + " Z";
  }

  const hull = convexHull(safePoints);
  if (hull.length < 3) return buildObjectGraphHullPath(hull, padding);
  const center = hull.reduce((sum, point) => ({ x: sum.x + point.x / hull.length, y: sum.y + point.y / hull.length }), { x: 0, y: 0 });
  const expanded = hull.map((point) => {
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const distance = Math.hypot(dx, dy) || 1;
    return { x: point.x + dx / distance * pad, y: point.y + dy / distance * pad };
  });
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = midpoint(expanded[expanded.length - 1], expanded[0]);
  let path = "M " + start.x + " " + start.y;
  for (let index = 0; index < expanded.length; index++) {
    const current = expanded[index];
    const next = expanded[(index + 1) % expanded.length];
    const middle = midpoint(current, next);
    path += " Q " + current.x + " " + current.y + " " + middle.x + " " + middle.y;
  }
  return path + " Z";
}

/** Curve cross-community bridges around nearby island centers; keep internal links quiet. */
export function buildObjectGraphEdgePath(edge, positionById, clusterById) {
  const source = positionById.get(edge.source);
  const target = positionById.get(edge.target);
  if (!source || !target) return "";
  if (source.clusterId === target.clusterId) {
    return "M " + source.x + " " + source.y + " L " + target.x + " " + target.y;
  }

  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  let deflection = Math.min(34, length * 0.1);
  let direction = stableHash(edge.id) % 2 === 0 ? 1 : -1;

  for (const cluster of clusterById.values()) {
    if (cluster.id === source.clusterId || cluster.id === target.clusterId) continue;
    const cx = cluster.centerX;
    const cy = cluster.centerY;
    const projection = (cx - source.x) * ux + (cy - source.y) * uy;
    if (projection <= 18 || projection >= length - 18) continue;
    const perpendicular = Math.abs(dx * (source.y - cy) - (source.x - cx) * dy) / length;
    const clearance = cluster.radius + 16;
    if (perpendicular < clearance) {
      const needed = clearance - perpendicular + 18;
      if (needed > deflection) {
        deflection = needed;
        const side = dx * (cy - source.y) - dy * (cx - source.x);
        direction = side > 0 ? -1 : 1;
      }
    }
  }

  const normalX = -uy * direction;
  const normalY = ux * direction;
  const controlX = (source.x + target.x) / 2 + normalX * deflection;
  const controlY = (source.y + target.y) / 2 + normalY * deflection;
  return "M " + source.x + " " + source.y + " Q " + controlX + " " + controlY + " " + target.x + " " + target.y;
}

/**
 * Keep graph labels readable as categories become dense. Node circles remain visible;
 * selected nodes always keep their label, and small categories keep every label.
 */
export function getObjectGraphLabelNodeIds(nodes, selectedNodeId = null) {
  const safeNodes = list(nodes);
  const counts = new Map();
  for (const node of safeNodes) counts.set(node.type, (counts.get(node.type) ?? 0) + 1);
  const seen = new Map();
  const visibleIds = new Set();
  for (const node of safeNodes) {
    const index = seen.get(node.type) ?? 0;
    seen.set(node.type, index + 1);
    const count = counts.get(node.type) ?? 0;
    const stride = count >= 40 ? 5 : count >= 28 ? 4 : count >= 18 ? 3 : count >= 10 ? 2 : 1;
    if (index % stride === 0 || node.id === selectedNodeId) visibleIds.add(node.id);
  }
  return visibleIds;
}

/** Return stable, typed connections around one node for the inspector. */
export function getObjectGraphConnections(snapshot, nodeId) {
  if (!snapshot || typeof nodeId !== "string" || !nodeId) return [];
  const nodesById = new Map(list(snapshot.nodes).map((node) => [node.id, node]));
  const connections = [];
  for (const edge of list(snapshot.edges)) {
    let neighborId = null;
    let direction = null;
    if (edge.source === nodeId) { neighborId = edge.target; direction = "outgoing"; }
    else if (edge.target === nodeId) { neighborId = edge.source; direction = "incoming"; }
    if (!neighborId) continue;
    const node = nodesById.get(neighborId);
    if (!node) continue;
    connections.push({ edge, node, direction });
  }
  return connections.sort((a, b) =>
    a.edge.relation.localeCompare(b.edge.relation) ||
    a.node.title.localeCompare(b.node.title) ||
    a.direction.localeCompare(b.direction)
  );
}

export function getObjectGraphTypeLabel(type) {
  return ({ task: "Tasks", project: "Projects", habit: "Habits", goal: "Global goals", "project-goal": "Project goals", milestone: "Milestones", board: "Boards", "crm-contact": "CRM contacts", "crm-company": "CRM companies", "crm-deal": "Opportunities", "crm-activity": "CRM activities", note: "Notes" })[type] ?? "Objects";
}
