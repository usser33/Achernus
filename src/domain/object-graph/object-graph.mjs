const NODE_TYPES = ["task", "project", "goal", "project-goal", "milestone", "habit", "board", "note"];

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

/** Deterministic bounded layout; intentionally avoids continuous force simulation. */
export function layoutGraphNodes(nodes, width = 1000, height = 640) {
  const safeNodes = list(nodes);
  const centerX = width / 2;
  const centerY = height / 2;
  const rings = { project: 95, goal: 150, "project-goal": 205, milestone: 255, habit: 300, board: 340, task: 380, note: 420 };
  const offsets = { project: -Math.PI / 2, goal: -Math.PI / 3, "project-goal": -Math.PI / 5, milestone: Math.PI / 4, habit: Math.PI / 6, board: Math.PI, task: 0, note: Math.PI / 2 };
  const groups = new Map(NODE_TYPES.map((type) => [type, []]));
  for (const node of safeNodes) {
    if (!groups.has(node.type)) groups.set(node.type, []);
    groups.get(node.type).push(node);
  }
  const positions = [];
  for (const [type, group] of groups) {
    group.forEach((node, index) => {
      const angle = offsets[type] + (Math.PI * 2 * index) / Math.max(group.length, 1);
      const radius = rings[type] ?? 250;
      positions.push({ node, x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius });
    });
  }
  return positions;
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
  return ({ task: "Tasks", project: "Projects", habit: "Habits", goal: "Global goals", "project-goal": "Project goals", milestone: "Milestones", board: "Boards", note: "Notes" })[type] ?? "Objects";
}
