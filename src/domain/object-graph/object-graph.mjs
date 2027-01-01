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

/** Deterministic bounded layout; intentionally avoids continuous force simulation. */
export function layoutGraphNodes(nodes, width = 1000, height = 640) {
  const safeNodes = list(nodes);
  const centerX = width / 2;
  const centerY = height / 2;
  const rings = { project: 85, goal: 120, "project-goal": 155, milestone: 190, habit: 225, board: 260, "crm-company": 295, "crm-contact": 325, "crm-deal": 355, "crm-activity": 380, task: 390, note: 390 };
  const offsets = { project: -Math.PI / 2, goal: -Math.PI / 3, "project-goal": -Math.PI / 5, milestone: Math.PI / 4, habit: Math.PI / 6, board: Math.PI, "crm-company": Math.PI / 2, "crm-contact": -Math.PI / 2, "crm-deal": 0, "crm-activity": Math.PI, task: Math.PI / 6, note: Math.PI / 2 };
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
