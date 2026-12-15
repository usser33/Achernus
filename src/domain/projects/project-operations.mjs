/** Advanced, deterministic project-operation calculations shared by the UI and tests. */

export function normalizeGoalKeyResults(value) {
  if (!Array.isArray(value)) return [];
  const rows = value.filter((row) => {
    if (!row || typeof row !== "object") return true;
    const target = String(row.targetValue ?? "").trim();
    return Boolean(String(row.title ?? "").trim() || String(row.unit ?? "").trim() || (target && Number(target) !== 0));
  });
  const ids = new Set();
  return rows.map((row, index) => {
    if (!row || typeof row !== "object") throw new Error(`Invalid key result at position ${index + 1}.`);
    const id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : `kr-${index + 1}`;
    if (ids.has(id)) throw new Error("Goal key result IDs must be unique.");
    ids.add(id);
    const title = String(row.title ?? "").trim();
    const currentValue = Number(row.currentValue ?? 0);
    const targetValue = Number(row.targetValue);
    if (!title) throw new Error("Every key result needs a title.");
    if (!Number.isFinite(currentValue) || currentValue < 0) throw new Error(`Key result “${title}” needs a non-negative current value.`);
    if (!Number.isFinite(targetValue) || targetValue <= 0) throw new Error(`Key result “${title}” needs a target greater than zero.`);
    return { id, title, currentValue, targetValue, unit: String(row.unit ?? "").trim() };
  });
}

export function parseGoalKeyResultsJson(value) {
  if (value == null || String(value).trim() === "") return [];
  let parsed;
  try { parsed = JSON.parse(String(value)); }
  catch { throw new Error("Goal key results could not be read. Please review the key result fields."); }
  return normalizeGoalKeyResults(parsed);
}

export function getGoalOutcomeProgress(goal, linkedTasks = [], statuses = []) {
  const keyResults = normalizeGoalKeyResults(goal?.keyResults ?? []);
  if (keyResults.length) {
    const progress = keyResults.map((item) => clampPercent((item.currentValue / item.targetValue) * 100));
    return {
      percent: Math.round(progress.reduce((sum, item) => sum + item, 0) / progress.length),
      source: "key-results",
      completed: progress.filter((item) => item >= 100).length,
      total: progress.length,
      label: `${progress.filter((item) => item >= 100).length}/${progress.length} key results complete`
    };
  }
  if (Number.isFinite(goal?.targetValue) && goal.targetValue > 0 && Number.isFinite(goal?.currentValue)) {
    const percent = goal.status === "completed" ? 100 : clampPercent((goal.currentValue / goal.targetValue) * 100);
    return { percent: Math.round(percent), source: "numeric", completed: percent >= 100 ? 1 : 0, total: 1, label: `${goal.currentValue}/${goal.targetValue}${goal.unit ? ` ${goal.unit}` : ""}` };
  }
  const completedIds = new Set(statuses.filter((item) => item.isCompleted).map((item) => item.id));
  if (linkedTasks.length) {
    const completed = linkedTasks.filter((task) => completedIds.has(task.status)).length;
    return { percent: Math.round((completed / linkedTasks.length) * 100), source: "linked-tasks", completed, total: linkedTasks.length, label: `${completed}/${linkedTasks.length} linked tasks complete` };
  }
  return { percent: goal?.status === "completed" ? 100 : 0, source: "manual", completed: goal?.status === "completed" ? 1 : 0, total: 1, label: goal?.status === "completed" ? "Completed" : "No progress source" };
}

export function assertMilestoneDependencyGraph(milestones) {
  const rows = Array.isArray(milestones) ? milestones : [];
  const ids = new Set(rows.map((row) => row.id));
  const graph = new Map();
  for (const row of rows) {
    const dependencies = Array.from(new Set((row.dependsOnMilestoneIds ?? []).filter((id) => typeof id === "string" && ids.has(id) && id !== row.id)));
    graph.set(row.id, dependencies);
  }
  const visiting = new Set();
  const visited = new Set();
  const visit = (id, path = []) => {
    if (visiting.has(id)) {
      const cycleStart = path.indexOf(id);
      const cycle = [...path.slice(cycleStart), id].join(" → ");
      throw new Error(`Milestone dependencies contain a cycle: ${cycle}.`);
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependencyId of graph.get(id) ?? []) visit(dependencyId, [...path, id]);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of ids) visit(id);
  return true;
}

export function normalizeMilestoneDependencies(milestones) {
  const rows = Array.isArray(milestones) ? milestones : [];
  const ids = new Set(rows.map((row) => row.id));
  const validStatuses = new Set(["pending", "in-progress", "completed", "cancelled"]);
  const validPriorities = new Set(["low", "normal", "high", "critical"]);
  const normalized = rows.map((row) => {
    const linkedTaskIds = Array.from(new Set((row.linkedTaskIds ?? []).filter((id) => typeof id === "string" && id.trim())));
    const startAt = Number.isFinite(row.startAt) ? row.startAt : null;
    const dueAt = Number.isFinite(row.dueAt) ? row.dueAt : null;
    if (startAt !== null && dueAt !== null && localDay(startAt) > localDay(dueAt)) {
      throw new Error(`Milestone “${row.title ?? row.id}” starts after its target date.`);
    }
    const status = validStatuses.has(row.status) ? row.status : "pending";
    const rawProgress = Number(row.progress ?? (status === "completed" ? 100 : 0));
    const progress = clampPercent(Number.isFinite(rawProgress) ? rawProgress : 0);
    const progressMode = row.progressMode === "manual" || row.progressMode === "tasks"
      ? row.progressMode
      : linkedTaskIds.length ? "tasks" : "manual";
    return {
      ...row,
      startAt,
      dueAt,
      status,
      priority: validPriorities.has(row.priority) ? row.priority : "normal",
      progress,
      progressMode,
      completedAt: status === "completed" ? (Number.isFinite(row.completedAt) ? row.completedAt : (Number.isFinite(row.updatedAt) ? row.updatedAt : Date.now())) : null,
      linkedTaskIds,
      dependsOnMilestoneIds: Array.from(new Set((row.dependsOnMilestoneIds ?? []).filter((id) => typeof id === "string" && ids.has(id) && id !== row.id)))
    };
  });
  assertMilestoneDependencyGraph(normalized);
  return normalized;
}

export function getMilestoneBlockers(milestone, milestones) {
  const byId = new Map((milestones ?? []).map((row) => [row.id, row]));
  return Array.from(new Set(milestone?.dependsOnMilestoneIds ?? []))
    .map((id) => byId.get(id))
    .filter((row) => row && row.status !== "completed");
}

export function getCrmFollowUpState(record, now = Date.now()) {
  if (record?.nextFollowUpAt == null || !Number.isFinite(record.nextFollowUpAt)) return "none";
  const followUp = new Date(record.nextFollowUpAt);
  const today = new Date(now);
  followUp.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  if (followUp.getTime() < today.getTime()) return "overdue";
  if (followUp.getTime() === today.getTime()) return "today";
  return "upcoming";
}

export function getCrmPipelineSummary(records = [], now = Date.now()) {
  const stages = ["lead", "prospect", "customer", "partner", "inactive"];
  const counts = Object.fromEntries(stages.map((stage) => [stage, 0]));
  let overdueFollowUps = 0;
  let dueToday = 0;
  let upcoming = 0;
  for (const record of records) {
    const stage = stages.includes(record.lifecycleStage) ? record.lifecycleStage : "lead";
    counts[stage] += 1;
    const followUp = getCrmFollowUpState(record, now);
    if (followUp === "overdue") overdueFollowUps += 1;
    if (followUp === "today") dueToday += 1;
    if (followUp === "upcoming") upcoming += 1;
  }
  return { counts, overdueFollowUps, dueToday, upcoming, totalFollowUps: overdueFollowUps + dueToday + upcoming };
}

export function getProjectDeliverySignals({ project, tasks = [], statuses = [], milestones = [], goals = [], members = [], now = Date.now() }) {
  const completedIds = new Set(statuses.filter((item) => item.isCompleted).map((item) => item.id));
  const active = tasks.filter((task) => !completedIds.has(task.status) && task.status !== "cancelled");
  const overdueTasks = active.filter((task) => task.dueAt != null && localDay(task.dueAt) < localDay(now));
  const activeMilestones = milestones.filter((item) => item.status !== "completed" && item.status !== "cancelled");
  const overdueMilestones = activeMilestones.filter((item) => item.dueAt != null && localDay(item.dueAt) < localDay(now));
  const unassigned = active.filter((task) => !(task.assigneeIds ?? []).length);
  const blockedMilestones = activeMilestones.filter((item) => getMilestoneBlockers(item, milestones).length > 0);
  const atRiskGoals = goals.filter((goal) => goal.status === "active" && goal.dueAt != null && localDay(goal.dueAt) < localDay(now));
  const signals = [];
  if (overdueTasks.length) signals.push({ id: "overdue-tasks", tone: "danger", title: `${overdueTasks.length} overdue task${overdueTasks.length === 1 ? "" : "s"}`, detail: "Review due dates or reassign work.", count: overdueTasks.length });
  if (overdueMilestones.length) signals.push({ id: "overdue-milestones", tone: "danger", title: `${overdueMilestones.length} overdue milestone${overdueMilestones.length === 1 ? "" : "s"}`, detail: "Project checkpoints have passed their target dates.", count: overdueMilestones.length });
  if (blockedMilestones.length) signals.push({ id: "blocked-milestones", tone: "warning", title: `${blockedMilestones.length} blocked milestone${blockedMilestones.length === 1 ? "" : "s"}`, detail: "Complete prerequisite milestones to unblock delivery.", count: blockedMilestones.length });
  if (unassigned.length) signals.push({ id: "unassigned-tasks", tone: "warning", title: `${unassigned.length} unassigned task${unassigned.length === 1 ? "" : "s"}`, detail: "Assign owners so work has clear responsibility.", count: unassigned.length });
  if (atRiskGoals.length) signals.push({ id: "at-risk-goals", tone: "warning", title: `${atRiskGoals.length} goal${atRiskGoals.length === 1 ? " is" : "s are"} past target date`, detail: "Review outcome progress and target dates.", count: atRiskGoals.length });
  if (project?.dueAt != null && localDay(project.dueAt) < localDay(now)) signals.push({ id: "project-deadline", tone: "danger", title: "Project deadline has passed", detail: "Update the project timeline or confirm delivery.", count: 1 });
  if (!signals.length) signals.push({ id: "all-clear", tone: "success", title: "No delivery risks detected", detail: "No overdue or blocked project work was found.", count: 0 });
  return { signals, overdueTasks: overdueTasks.length, overdueMilestones: overdueMilestones.length, blockedMilestones: blockedMilestones.length, unassignedTasks: unassigned.length, atRiskGoals: atRiskGoals.length, activeTasks: active.length, teamMembers: members.length };
}

function localDay(value) {
  const date = new Date(value);
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
function clampPercent(value) { return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)); }
