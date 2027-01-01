import React, { useEffect, useMemo, useState, type FormEvent, type ReactNode, type MouseEvent as ReactMouseEvent } from "react";
import type {
  Project, ProjectWorkspaceData, ProjectGoal, ProjectMilestone, ProjectCrmRecord,
  ProjectCrmActivity, ProjectFieldDefinition, ProjectMetric, ProjectTeamMember, ProjectGoalKeyResult,
  Task, TaskPriority, TaskStatusDefinition, PriorityDefinition, ProjectTaskType, Tag, ProjectFieldType, ProjectMetricHistoryPoint, ProjectNote
} from "../core/models/entities";
import { ProjectService } from "../domain/projects/ProjectService";
import { ProjectWorkspaceService } from "../domain/projects/ProjectWorkspaceService";
import { VaultNotesService, type VaultNote } from "../domain/notes/VaultNotesService";
import { TaskService } from "../domain/tasks/TaskService";
import { getMetricProgress, getMilestoneTiming, getMilestoneProgress, getMilestoneTimelineRange, getMilestoneTimelineSegment, getTaskStatusBreakdown, getMemberWorkload, getMetricTrend, getProjectTaskHealth } from "../domain/projects/project-insights.mjs";
import { convertProjectFieldValue, getCalendarDayDifference, isProjectFieldValueEmpty, parseProjectFieldInput, parseManualProgress, parseOptionalNonNegativeNumber, parseProjectDateRange, projectFieldValueToInput } from "../domain/projects/project-fields.mjs";
import { assertMilestoneDependencyGraph, getCrmFollowUpState, getCrmPipelineSummary, getGoalOutcomeProgress, getMilestoneBlockers, getProjectDeliverySignals, parseGoalKeyResultsJson } from "../domain/projects/project-operations.mjs";

interface Props {
  project: Project;
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  priorities: PriorityDefinition[];
  projectService: ProjectService;
  projectWorkspaceService: ProjectWorkspaceService;
  notesService: VaultNotesService;
  taskService: TaskService;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onSelectTask: (id: string) => void;
  onDelete: () => void;
  initialTab?: "overview" | "tasks" | "goals" | "milestones" | "crm" | "fields" | "metrics" | "team" | "notes";
  initialCrmAction?: "contact" | "company" | "activity";
  onInitialActionHandled?: () => void;
  initialProjectGoalId?: string | null;
  initialMilestoneId?: string | null;
  onInitialObjectHandled?: () => void;
}

type TabId = "overview" | "tasks" | "goals" | "milestones" | "crm" | "fields" | "metrics" | "team" | "notes";
const DEFAULT_PROJECT_TASK_TYPES = [
  { id: "builtin-task", name: "Task", color: "#8292ad" },
  { id: "builtin-brief", name: "Brief", color: "#70a9e8" },
  { id: "builtin-deliverable", name: "Deliverable", color: "#60c7a0" },
  { id: "builtin-bug", name: "Bug", color: "#e47782" },
  { id: "builtin-research", name: "Research", color: "#b39aff" }
] as const;

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "overview", label: "Overview" }, { id: "tasks", label: "Tasks" }, { id: "goals", label: "Goals" },
  { id: "milestones", label: "Milestones" }, { id: "crm", label: "CRM" }, { id: "fields", label: "Fields" },
  { id: "metrics", label: "Metrics" }, { id: "team", label: "Team" }, { id: "notes", label: "Notes" }
];

export function ProjectDashboard(props: Props) {
  const { project, tasks, statuses, priorities, projectService, projectWorkspaceService, notesService, taskService, onBack, onRefresh, onSelectTask, onDelete, initialTab = "tasks", initialCrmAction, onInitialActionHandled, initialProjectGoalId, initialMilestoneId, onInitialObjectHandled } = props;
  const [data, setData] = useState<ProjectWorkspaceData>(emptyData());
  const [notes, setNotes] = useState<VaultNote[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("tasks");
  const [summaryCollapsed, setSummaryCollapsed] = useState(false);
  const [showProjectEdit, setShowProjectEdit] = useState(false);
  const [showTaskCreate, setShowTaskCreate] = useState(false);
  const [showLinkTasks, setShowLinkTasks] = useState(false);
  const [showGoalCreate, setShowGoalCreate] = useState(false);
  const [showMilestoneCreate, setShowMilestoneCreate] = useState(false);
  const [showCrmCreate, setShowCrmCreate] = useState(false);
  const [showCrmActivity, setShowCrmActivity] = useState(false);
  const [crmCreateDefaultType, setCrmCreateDefaultType] = useState<"company" | "contact">("contact");
  const [editingGoal, setEditingGoal] = useState<ProjectGoal | null>(null);
  const [editingMilestone, setEditingMilestone] = useState<ProjectMilestone | null>(null);
  const [editingCrmRecord, setEditingCrmRecord] = useState<ProjectCrmRecord | null>(null);
  const [editingCrmActivity, setEditingCrmActivity] = useState<ProjectCrmActivity | null>(null);
  const [editingField, setEditingField] = useState<ProjectFieldDefinition | null>(null);
  const [editingMetric, setEditingMetric] = useState<ProjectMetric | null>(null);
  const [editingTeamMember, setEditingTeamMember] = useState<ProjectTeamMember | null>(null);
  const [editingNote, setEditingNote] = useState<VaultNote | null>(null);
  const [editingProjectTask, setEditingProjectTask] = useState<Task | null>(null);
  const [showTaskTypeManager, setShowTaskTypeManager] = useState(false);
  const [editingTaskType, setEditingTaskType] = useState<ProjectTaskType | null>(null);

  const [taskSearch, setTaskSearch] = useState("");
  const [taskStatusFilter, setTaskStatusFilter] = useState("all");
  const [taskPriorityFilter, setTaskPriorityFilter] = useState("all");
  const [taskTypeFilter, setTaskTypeFilter] = useState("all");
  const [taskAssigneeFilter, setTaskAssigneeFilter] = useState("all");
  const [taskTagFilter, setTaskTagFilter] = useState("all");
  const [projectTags, setProjectTags] = useState<Tag[]>([]);
  const [projectTaskTagMap, setProjectTaskTagMap] = useState<Record<string, string[]>>({});
  const [selectedProjectTaskIds, setSelectedProjectTaskIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPriority, setBulkPriority] = useState("");
  const [taskView, setTaskView] = useState<"table" | "list" | "compact" | "grouped" | "cards">("table");
  const [taskSort, setTaskSort] = useState<"manual" | "due" | "priority" | "updated" | "title" | "status" | "assignee">("manual");
  const [hideSubtasks, setHideSubtasks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [goalSearch, setGoalSearch] = useState("");
  const [goalStatusFilter, setGoalStatusFilter] = useState("all");
  const [milestoneView, setMilestoneView] = useState<"timeline" | "list">("timeline");
  const [milestoneSearch, setMilestoneSearch] = useState("");
  const [milestoneStatusFilter, setMilestoneStatusFilter] = useState("all");
  const [milestonePriorityFilter, setMilestonePriorityFilter] = useState("all");
  const [crmSearch, setCrmSearch] = useState("");
  const [crmTypeFilter, setCrmTypeFilter] = useState("all");
  const [crmStageFilter, setCrmStageFilter] = useState("all");
  const [crmFollowUpFilter, setCrmFollowUpFilter] = useState("all");
  const [crmActivitySearch, setCrmActivitySearch] = useState("");
  const [crmActivityTypeFilter, setCrmActivityTypeFilter] = useState("all");
  const [noteSearch, setNoteSearch] = useState("");
  const [noteCategoryFilter, setNoteCategoryFilter] = useState("all");
  const [loggingMetric, setLoggingMetric] = useState<ProjectMetric | null>(null);
  const [fieldSearch, setFieldSearch] = useState("");
  const [fieldTypeFilter, setFieldTypeFilter] = useState("all");
  const [showFieldCreate, setShowFieldCreate] = useState(false);
  const [metricSearch, setMetricSearch] = useState("");
  const [showMetricCreate, setShowMetricCreate] = useState(false);
  const [teamSearch, setTeamSearch] = useState("");
  const [showTeamCreate, setShowTeamCreate] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingData(true);
    setLoadError(null);
    Promise.all([projectWorkspaceService.load(project.id), notesService.listProjectNotes(project.id)]).then(([next, noteRows]) => {
      if (active) { setData(next); setNotes(mergeVaultAndLegacyNotes(noteRows, next.notes)); }
    }).catch((error: unknown) => {
      if (active) setLoadError(error instanceof Error ? error.message : "Could not load project workspace data.");
    }).finally(() => { if (active) setLoadingData(false); });
    setActiveTab(initialCrmAction ? "crm" : initialTab);
    if (initialCrmAction === "contact" || initialCrmAction === "company") {
      setCrmCreateDefaultType(initialCrmAction);
      setShowCrmCreate(true);
    } else if (initialCrmAction === "activity") {
      setShowCrmActivity(true);
    }
    if (initialCrmAction) onInitialActionHandled?.();
    return () => { active = false; };
  }, [project.id, projectWorkspaceService, notesService, initialTab, initialCrmAction]);

  useEffect(() => {
    if (loadingData) return;
    if (initialProjectGoalId) {
      const target = data.goals.find((goal) => goal.id === initialProjectGoalId);
      if (target) { setActiveTab("goals"); setEditingGoal(target); }
      else setLoadError("The selected project goal is no longer available.");
      onInitialObjectHandled?.();
    } else if (initialMilestoneId) {
      const target = data.milestones.find((milestone) => milestone.id === initialMilestoneId);
      if (target) { setActiveTab("milestones"); setEditingMilestone(target); }
      else setLoadError("The selected milestone is no longer available.");
      onInitialObjectHandled?.();
    }
  }, [data.goals, data.milestones, initialProjectGoalId, initialMilestoneId, loadingData, onInitialObjectHandled]);

  useEffect(() => {
    let active = true;
    const refreshNotes = () => { void notesService.listProjectNotes(project.id).then((rows) => { if (active) setNotes(mergeVaultAndLegacyNotes(rows, data.notes)); }).catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "Could not refresh project notes."); }); };
    const unsubscribe = notesService.subscribe(refreshNotes);
    return () => { active = false; unsubscribe(); };
  }, [project.id, notesService, data.notes]);

  const persistData = async (next: ProjectWorkspaceData): Promise<boolean> => {
    setBusy(true); setNotice(null); setLoadError(null);
    try {
      await projectWorkspaceService.save(project.id, next);
      setData(next);
      await onRefresh();
      setNotice("Changes saved.");
      return true;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not save project data.");
      return false;
    } finally { setBusy(false); }
  };

  const projectTasks = useMemo(() => tasks.filter((task) => task.projectId === project.id && task.archivedAt === null), [tasks, project.id]);
  useEffect(() => {
    let active = true;
    Promise.all([taskService.listTags(), taskService.listAllTaskTags()]).then(([tags, relations]) => {
      if (!active) return;
      const projectTaskIds = new Set(tasks.filter((task) => task.projectId === project.id).map((task) => task.id));
      const mapping: Record<string, string[]> = {};
      for (const relation of relations) {
        if (!projectTaskIds.has(relation.taskId)) continue;
        (mapping[relation.taskId] ??= []).push(relation.tagId);
      }
      setProjectTags(tags);
      setProjectTaskTagMap(mapping);
    }).catch((error: unknown) => {
      if (active) setLoadError(error instanceof Error ? error.message : "Could not load task tags.");
    });
    return () => { active = false; };
  }, [project.id, tasks, taskService]);
  const taskTypeOptions = useMemo(() => [
    ...DEFAULT_PROJECT_TASK_TYPES.map((item, order) => ({ ...item, projectId: project.id, order, createdAt: 0 })),
    ...data.taskTypes
  ], [data.taskTypes, project.id]);
  const completedStatusIds = useMemo(() => new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id)), [statuses]);
  const completedTasks = projectTasks.filter((task) => completedStatusIds.has(task.status)).length;
  const taskProgress = projectTasks.length ? Math.round(completedTasks / projectTasks.length * 100) : 0;
  const overallProgress = project.progressMode === "manual" && project.manualProgress !== null ? project.manualProgress : taskProgress;
  const overdueCount = projectTasks.filter((task) => !completedStatusIds.has(task.status) && task.status !== "cancelled" && task.dueAt !== null && task.dueAt < startOfToday()).length;
  const completedGoals = data.goals.filter((goal) => goal.status === "completed").length;
  const completedMilestones = data.milestones.filter((milestone) => milestone.status === "completed").length;
  const companies = data.crmRecords.filter((record) => record.type === "company");
  const contacts = data.crmRecords.filter((record) => record.type === "contact");
  const crmCount = data.crmRecords.length;
  const goalRows = data.goals.filter((goal) => (goalStatusFilter === "all" || goal.status === goalStatusFilter) && (!goalSearch.trim() || `${goal.title} ${goal.description}`.toLowerCase().includes(goalSearch.trim().toLowerCase())));
  const milestoneRows = [...data.milestones].filter((milestone) => {
    const blockers = milestone.status === "completed" || milestone.status === "cancelled" ? [] : getMilestoneBlockers(milestone, data.milestones);
    const timing = getMilestoneTiming(milestone);
    const query = milestoneSearch.trim().toLowerCase();
    const matchesStatus = milestoneStatusFilter === "all" || (milestoneStatusFilter === "blocked" ? blockers.length > 0 : milestoneStatusFilter === "overdue" ? timing === "overdue" : (milestone.status ?? "pending") === milestoneStatusFilter);
    return matchesStatus && (milestonePriorityFilter === "all" || (milestone.priority ?? "normal") === milestonePriorityFilter) && (!query || `${milestone.title} ${milestone.description} ${data.teamMembers.find((member) => member.id === milestone.ownerMemberId)?.name ?? ""}`.toLowerCase().includes(query));
  }).sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || a.order - b.order);
  const milestoneTimelineRange = getMilestoneTimelineRange(data.milestones, project);
  const activeMilestones = data.milestones.filter((item) => item.status !== "completed" && item.status !== "cancelled");
  const blockedMilestoneCount = activeMilestones.filter((item) => getMilestoneBlockers(item, data.milestones).length > 0).length;
  const overdueMilestoneCount = activeMilestones.filter((item) => getMilestoneTiming(item) === "overdue").length;
  const dueSoonMilestoneCount = activeMilestones.filter((item) => ["due-soon", "due-today"].includes(getMilestoneTiming(item))).length;
  const inProgressMilestoneCount = data.milestones.filter((item) => item.status === "in-progress").length;
  const cancelledMilestoneCount = data.milestones.filter((item) => item.status === "cancelled").length;
  const crmPipeline = getCrmPipelineSummary(data.crmRecords);
  const crmRows = data.crmRecords.filter((record) =>
    (crmTypeFilter === "all" || record.type === crmTypeFilter) &&
    (crmStageFilter === "all" || (record.lifecycleStage ?? "lead") === crmStageFilter) &&
    (crmFollowUpFilter === "all" || getCrmFollowUpState(record) === crmFollowUpFilter) &&
    (!crmSearch.trim() || `${record.name} ${record.email} ${record.role} ${record.companyName} ${record.phone ?? ""}`.toLowerCase().includes(crmSearch.trim().toLowerCase()))
  );
  const crmFollowUpRows = [...data.crmRecords].filter((record) => record.nextFollowUpAt != null).sort((a, b) => (a.nextFollowUpAt ?? Infinity) - (b.nextFollowUpAt ?? Infinity));
  const crmActivityRows = data.crmActivities.filter((activity) => (crmActivityTypeFilter === "all" || activity.type === crmActivityTypeFilter) && (!crmActivitySearch.trim() || `${activity.title} ${activity.description}`.toLowerCase().includes(crmActivitySearch.trim().toLowerCase()))).sort((a, b) => b.occurredAt - a.occurredAt);
  const noteRows = [...notes].filter((note) => (noteCategoryFilter === "all" || note.category === noteCategoryFilter) && (!noteSearch.trim() || `${note.title} ${note.content} ${note.tags.join(" ")}`.toLowerCase().includes(noteSearch.trim().toLowerCase()))).sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt);

  const projectFieldRows = data.fields
    .map((field) => ({ field, value: project.customFields?.[field.key], populated: !isProjectFieldValueEmpty(field.type, project.customFields?.[field.key]) }))
    .sort((a, b) => a.field.order - b.field.order || a.field.name.localeCompare(b.field.name));
  const filteredProjectFieldRows = projectFieldRows.filter(({ field }) =>
    (fieldTypeFilter === "all" || field.type === fieldTypeFilter) &&
    (!fieldSearch.trim() || `${field.name} ${field.type} ${field.description ?? ""}`.toLowerCase().includes(fieldSearch.trim().toLowerCase()))
  );
  const populatedFieldCount = projectFieldRows.filter((item) => item.populated).length;
  const requiredFieldCount = projectFieldRows.filter((item) => Boolean(item.field.required)).length;
  const requiredFieldCompletion = requiredFieldCount ? Math.round(projectFieldRows.filter((item) => item.field.required && item.populated).length / requiredFieldCount * 100) : 100;

  const metricRows = data.metrics.map((metric) => {
    const progress = getMetricProgress(metric);
    const trend = getMetricTrend(metric.history ?? []);
    const history = trend.points.slice(-8);
    const max = Math.max(1, ...history.map((point) => Math.abs(point.value)));
    return { metric, progress, trend, history, max };
  });
  const filteredMetricRows = metricRows.filter(({ metric }) => !metricSearch.trim() || `${metric.name} ${metric.description} ${metric.unit}`.toLowerCase().includes(metricSearch.trim().toLowerCase()));
  const targetMetricRows = metricRows.filter((item) => item.progress !== null);
  const averageMetricProgress = targetMetricRows.length ? Math.round(targetMetricRows.reduce((sum, item) => sum + (item.progress ?? 0), 0) / targetMetricRows.length) : null;
  const metricReadingCount = metricRows.reduce((sum, item) => sum + item.history.length, 0);
  const metricMovementCount = metricRows.filter((item) => item.trend.direction !== "neutral").length;

  const teamMemberRows = data.teamMembers.map((member) => {
    const workload = getMemberWorkload(member, projectTasks, statuses);
    const assignedTasks = projectTasks.filter((task) => (task.assigneeIds ?? []).includes(member.id));
    const activeTasks = assignedTasks.filter((task) => !completedStatusIds.has(task.status) && task.status !== "cancelled");
    return { member, workload, assignedTasks, activeTasks };
  });
  const filteredTeamMemberRows = teamMemberRows.filter(({ member }) => !teamSearch.trim() || `${member.name} ${member.role} ${member.email}`.toLowerCase().includes(teamSearch.trim().toLowerCase()));
  const knownTeamMemberIds = new Set(data.teamMembers.map((member) => member.id));
  const unassignedTeamTasks = projectTasks.filter((task) => !(task.assigneeIds ?? []).some((id) => knownTeamMemberIds.has(id)));
  const assignedProjectTaskCount = projectTasks.length - unassignedTeamTasks.length;
  const activeTeamAssignments = teamMemberRows.reduce((sum, item) => sum + item.workload.activeCount, 0);
  const teamLeadsCount = data.teamMembers.filter((member) => member.isLead).length;
  const capacityMembers = teamMemberRows.filter((item) => item.workload.capacityMinutes !== null);
  const totalTeamCapacityMinutes = capacityMembers.reduce((sum, item) => sum + (item.workload.capacityMinutes ?? 0), 0);
  const totalTeamScheduledMinutes = capacityMembers.reduce((sum, item) => sum + item.workload.weeklyEstimatedMinutes, 0);
  const teamCapacityPercent = totalTeamCapacityMinutes > 0 ? Math.round(totalTeamScheduledMinutes / totalTeamCapacityMinutes * 100) : null;

  const daysRemaining = project.dueAt === null ? null : getCalendarDayDifference(project.dueAt, Date.now());

  const filteredProjectTasks = useMemo(() => {
    const query = taskSearch.trim().toLowerCase();
    return projectTasks.filter((task) => {
      if (hideSubtasks && task.parentId) return false;
      if (taskStatusFilter !== "all" && task.status !== taskStatusFilter) return false;
      if (taskPriorityFilter !== "all" && String(task.priority) !== taskPriorityFilter) return false;
      if (taskTypeFilter !== "all" && (task.taskTypeId ?? "builtin-task") !== taskTypeFilter) return false;
      if (taskAssigneeFilter === "unassigned" && (task.assigneeIds ?? []).length > 0) return false;
      if (taskAssigneeFilter !== "all" && taskAssigneeFilter !== "unassigned" && !(task.assigneeIds ?? []).includes(taskAssigneeFilter)) return false;
      if (taskTagFilter !== "all" && !(projectTaskTagMap[task.id] ?? []).includes(taskTagFilter)) return false;
      return !query || `${task.issueKey ?? ""} ${task.title} ${task.description}`.toLowerCase().includes(query);
    }).sort((a, b) => {
      if (taskSort === "due") return (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity);
      if (taskSort === "priority") return b.priority - a.priority || a.order - b.order;
      if (taskSort === "updated") return b.updatedAt - a.updatedAt;
      if (taskSort === "title") return a.title.localeCompare(b.title);
      if (taskSort === "status") return (statuses.find((item) => item.id === a.status)?.order ?? 999) - (statuses.find((item) => item.id === b.status)?.order ?? 999);
      if (taskSort === "assignee") return (a.assigneeIds?.[0] ?? "").localeCompare(b.assigneeIds?.[0] ?? "");
      return a.order - b.order || b.updatedAt - a.updatedAt;
    });
  }, [projectTasks, taskSearch, taskStatusFilter, taskPriorityFilter, taskTypeFilter, taskAssigneeFilter, taskTagFilter, projectTaskTagMap, hideSubtasks, taskSort, statuses]);

  const saveProjectTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    if (!title) return;
    try {
      const task = await taskService.createTask({
        title,
        description: String(form.get("description") ?? ""),
        projectId: project.id,
        status: statuses.find((status) => status.isDefault)?.id ?? statuses[0]?.id ?? "todo",
        priority: Number(form.get("priority") ?? 1) as TaskPriority,
        dueAt: inputDateToTimestamp(String(form.get("dueAt") ?? "")),
        startAt: inputDateToTimestamp(String(form.get("startAt") ?? "")),
        taskTypeId: String(form.get("taskTypeId") ?? "builtin-task") || null,
        assigneeIds: form.getAll("assigneeIds").map(String)
      });
      setShowTaskCreate(false);
      await onRefresh();
      onSelectTask(task.id);
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not create project task."); }
  };

  const saveEditedProjectTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingProjectTask) return;
    const form = new FormData(event.currentTarget);
    try {
      await taskService.updateTask(editingProjectTask.id, {
        title: String(form.get("title") ?? "").trim(),
        description: String(form.get("description") ?? ""),
        taskTypeId: String(form.get("taskTypeId") ?? "") || null,
        assigneeIds: form.getAll("assigneeIds").map(String),
        priority: Number(form.get("priority") ?? editingProjectTask.priority) as TaskPriority,
        startAt: dateInputPreservingTime(String(form.get("startAt") ?? ""), editingProjectTask.startAt),
        dueAt: dateInputPreservingTime(String(form.get("dueAt") ?? ""), editingProjectTask.dueAt)
      });
      setEditingProjectTask(null);
      await onRefresh();
      setNotice("Task details updated.");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not update task details.");
    }
  };

  const addTaskType = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    if (!name) return;
    if (taskTypeOptions.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      setLoadError("A task type with this name already exists.");
      return;
    }
    const type: ProjectTaskType = {
      id: createId(), projectId: project.id, name,
      color: String(form.get("color") ?? "#827aff"), order: data.taskTypes.length,
      createdAt: Date.now()
    };
    if (await persistData({ ...data, taskTypes: [...data.taskTypes, type] })) {
      setNotice(`Task type “${name}” created.`);
    }
  };

  const saveEditedTaskType = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingTaskType) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    if (!name) return;
    if (taskTypeOptions.some((item) => item.id !== editingTaskType.id && item.name.toLowerCase() === name.toLowerCase())) {
      setLoadError("A task type with this name already exists.");
      return;
    }
    const next = { ...editingTaskType, name, color: String(form.get("color") ?? editingTaskType.color) };
    if (await persistData({ ...data, taskTypes: data.taskTypes.map((item) => item.id === next.id ? next : item) })) setEditingTaskType(null);
  };

  const deleteTaskType = async (type: ProjectTaskType) => {
    const affected = projectTasks.filter((task) => task.taskTypeId === type.id);
    try {
      for (const task of affected) await taskService.updateTask(task.id, { taskTypeId: null });
      if (await persistData({ ...data, taskTypes: data.taskTypes.filter((item) => item.id !== type.id) })) {
        setNotice(`Removed task type “${type.name}” from ${affected.length} task(s).`);
      }
      await onRefresh();
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not remove task type."); }
  };

  const removeTeamMember = async (member: ProjectTeamMember) => {
    const affected = projectTasks.filter((task) => (task.assigneeIds ?? []).includes(member.id));
    const remainingMembers = data.teamMembers.filter((item) => item.id !== member.id);
    const promote = member.isLead && remainingMembers.length ? remainingMembers[0].id : null;
    try {
      for (const task of affected) {
        await taskService.updateTask(task.id, { assigneeIds: (task.assigneeIds ?? []).filter((id) => id !== member.id) });
      }
      const next: ProjectWorkspaceData = {
        ...data,
        teamMembers: remainingMembers.map((item) => ({ ...item, isLead: promote ? item.id === promote : item.isLead })),
        goals: data.goals.map((item) => item.ownerMemberId === member.id ? { ...item, ownerMemberId: null } : item),
        milestones: data.milestones.map((item) => item.ownerMemberId === member.id ? { ...item, ownerMemberId: null } : item),
        crmRecords: data.crmRecords.map((item) => item.ownerMemberId === member.id ? { ...item, ownerMemberId: null, updatedAt: Date.now() } : item)
      };
      await persistData(next);
      await onRefresh();
      setNotice(`${member.name} removed. ${affected.length} task assignment(s) and project ownership links were updated.`);
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not remove team member."); }
  };

  const linkTask = async (task: Task) => {
    try {
      await taskService.updateTask(task.id, { projectId: project.id });
      await onRefresh();
      setShowLinkTasks(false);
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not link task."); }
  };

  const setProjectTaskTags = async (taskId: string, tagIds: string[]) => {
    try {
      await taskService.setTaskTags(taskId, tagIds);
      setProjectTaskTagMap((current) => ({ ...current, [taskId]: [...new Set(tagIds)] }));
      setNotice("Task tags updated.");
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update task tags."); }
  };

  const applyBulkTaskStatus = async () => {
    if (!bulkStatus || !selectedProjectTaskIds.length) return;
    try {
      await Promise.all(selectedProjectTaskIds.map((id) => taskService.setTaskStatus(id, bulkStatus)));
      setSelectedProjectTaskIds([]); setBulkStatus(""); await onRefresh(); setNotice("Selected task statuses updated.");
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update selected tasks."); }
  };

  const applyBulkTaskPriority = async () => {
    if (bulkPriority === "" || !selectedProjectTaskIds.length) return;
    try {
      await Promise.all(selectedProjectTaskIds.map((id) => taskService.updateTask(id, { priority: Number(bulkPriority) as TaskPriority })));
      setSelectedProjectTaskIds([]); setBulkPriority(""); await onRefresh(); setNotice("Selected task priorities updated.");
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update selected priorities."); }
  };

  const toggleProjectTaskSelection = (taskId: string) => setSelectedProjectTaskIds((current) => current.includes(taskId) ? current.filter((id) => id !== taskId) : [...current, taskId]);
  const toggleAllVisibleProjectTasks = () => {
    const visibleIds = filteredProjectTasks.map((task) => task.id);
    setSelectedProjectTaskIds((current) => visibleIds.every((id) => current.includes(id)) ? current.filter((id) => !visibleIds.includes(id)) : Array.from(new Set([...current, ...visibleIds])));
  };

  const createGoal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const title = String(form.get("title") ?? "").trim(); if (!title) return;
    try {
      const now = Date.now();
      const keyResults = parseGoalKeyResultsJson(form.get("keyResultsJson"));
      const goal: ProjectGoal = { id: createId(), projectId: project.id, title, description: String(form.get("description") ?? ""), currentValue: toNullableNumber(form.get("current")), targetValue: toNullableNumber(form.get("target")), unit: String(form.get("unit") ?? ""), status: "active", dueAt: inputDateToTimestamp(String(form.get("dueAt") ?? "")), ownerMemberId: String(form.get("ownerMemberId") ?? "") || null, linkedTaskIds: form.getAll("linkedTaskIds").map(String), keyResults, createdAt: now, updatedAt: now };
      if (await persistData({ ...data, goals: [...data.goals, goal] })) setShowGoalCreate(false);
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not create goal."); }
  };

  const createMilestone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const title = String(form.get("title") ?? "").trim(); if (!title) return;
    const now = Date.now();
    const startAt = inputDateToTimestamp(String(form.get("startAt") ?? ""));
    const dueAt = inputDateToTimestamp(String(form.get("dueAt") ?? ""));
    if (startAt !== null && dueAt !== null && startOfDay(startAt) > startOfDay(dueAt)) { setLoadError("Milestone start date must be on or before its target date."); return; }
    const linkedTaskIds = form.getAll("linkedTaskIds").map(String);
    const status = String(form.get("status") ?? "pending") as ProjectMilestone["status"];
    const milestone: ProjectMilestone = { id: createId(), projectId: project.id, title, description: String(form.get("description") ?? ""), startAt, dueAt, status, priority: String(form.get("priority") ?? "normal") as Project["priority"], progress: status === "completed" ? 100 : clampPercent(Number(form.get("progress") ?? 0)), progressMode: String(form.get("progressMode") ?? (linkedTaskIds.length ? "tasks" : "manual")) as "tasks" | "manual", completedAt: status === "completed" ? now : null, order: data.milestones.length, ownerMemberId: String(form.get("ownerMemberId") ?? "") || null, linkedTaskIds, dependsOnMilestoneIds: form.getAll("dependsOnMilestoneIds").map(String), createdAt: now, updatedAt: now };
    try { const milestones = [...data.milestones, milestone]; assertMilestoneDependencyGraph(milestones); if (status === "completed") { const blockers = getMilestoneBlockers(milestone, milestones); if (blockers.length) throw new Error(`Complete prerequisite milestones first: ${blockers.map((item) => item.title).join(", ")}.`); } if (await persistData({ ...data, milestones })) setShowMilestoneCreate(false); }
    catch (error) { setLoadError(error instanceof Error ? error.message : "Could not create milestone dependencies."); }
  };

  const createCrmRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("name") ?? "").trim(); if (!name) return;
    const now = Date.now();
    const type = String(form.get("type") ?? "contact") as ProjectCrmRecord["type"];
    const selectedCompany = type === "contact" ? data.crmRecords.find((item) => item.id === String(form.get("companyId") ?? "") && item.type === "company") : undefined;
    const stage = String(form.get("lifecycleStage") ?? "lead") as NonNullable<ProjectCrmRecord["lifecycleStage"]>;
    const ownerMemberId = String(form.get("ownerMemberId") ?? "") || null;
    const record: ProjectCrmRecord = { id: createId(), projectId: project.id, type, name, email: String(form.get("email") ?? ""), role: String(form.get("role") ?? ""), companyName: type === "contact" ? selectedCompany?.name ?? String(form.get("companyName") ?? "") : "", website: String(form.get("website") ?? ""), notes: String(form.get("notes") ?? ""), phone: String(form.get("phone") ?? ""), companyId: selectedCompany?.id ?? null, lifecycleStage: stage, nextFollowUpAt: inputDateToTimestamp(String(form.get("nextFollowUpAt") ?? "")), ownerMemberId, createdAt: now, updatedAt: now };
    await persistData({ ...data, crmRecords: [...data.crmRecords, record] }); setShowCrmCreate(false);
  };

  const createCrmActivity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const title = String(form.get("title") ?? "").trim(); if (!title) return;
    const now = Date.now();
    const activity: ProjectCrmActivity = { id: createId(), projectId: project.id, type: String(form.get("type") ?? "note") as ProjectCrmActivity["type"], title, description: String(form.get("description") ?? ""), recordId: String(form.get("recordId") ?? "") || null, occurredAt: inputDateToTimestamp(String(form.get("occurredAt") ?? "")) ?? now, createdAt: now };
    await persistData({ ...data, crmActivities: [activity, ...data.crmActivities] }); setShowCrmActivity(false);
  };

  const deleteCrmRecord = async (record: ProjectCrmRecord) => {
    await persistData({
      ...data,
      crmRecords: data.crmRecords.filter((item) => item.id !== record.id).map((item) => item.companyId === record.id ? { ...item, companyId: null, companyName: record.name, updatedAt: Date.now() } : item),
      crmActivities: data.crmActivities.map((item) => item.recordId === record.id ? { ...item, recordId: null } : item)
    });
  };

  const addField = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("name") ?? "").trim(); if (!name) return;
    if (data.fields.some((item) => item.name.trim().toLowerCase() === name.toLowerCase())) { setLoadError("A project field with this name already exists."); return; }
    const key = `${slugify(name)}_${createId().slice(0, 5)}`;
    const type = String(form.get("type") ?? "text") as ProjectFieldType;
    const options = Array.from(new Set(String(form.get("options") ?? "").split(",").map((item) => item.trim()).filter(Boolean)));
    if ((type === "select" || type === "multi-select") && options.length === 0) {
      setLoadError("Add at least one option for a select field.");
      return;
    }
    const field: ProjectFieldDefinition = { id: createId(), projectId: project.id, key, name, type, order: data.fields.length, createdAt: Date.now(), description: String(form.get("description") ?? ""), required: form.get("required") === "on", options };
    const formElement = event.currentTarget;
    if (await persistData({ ...data, fields: [...data.fields, field] })) { formElement.reset(); setShowFieldCreate(false); }
  };

  const addMetric = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("name") ?? "").trim(); if (!name) return;
    const now = Date.now(); const initialValue = Number(form.get("value"));
    if (!Number.isFinite(initialValue)) { setLoadError("Metric value must be a finite number."); return; }
    const targetValue = toNullableNumber(form.get("target"));
    if (form.get("target") !== null && String(form.get("target")).trim() !== "" && targetValue === null) { setLoadError("Metric target must be a finite number."); return; }
    const metric: ProjectMetric = { id: createId(), projectId: project.id, name, value: initialValue, unit: String(form.get("unit") ?? ""), description: String(form.get("description") ?? ""), targetValue, history: [{ id: createId(), value: initialValue, recordedAt: now, note: "Initial value" }], createdAt: now, updatedAt: now };
    const formElement = event.currentTarget;
    if (await persistData({ ...data, metrics: [...data.metrics, metric] })) { formElement.reset(); setShowMetricCreate(false); }
  };

  const saveMetricHistory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!loggingMetric) return;
    const form = new FormData(event.currentTarget); const value = Number(form.get("value"));
    if (!Number.isFinite(value)) return;
    const point: ProjectMetricHistoryPoint = { id: createId(), value, recordedAt: inputDateToTimestamp(String(form.get("recordedAt") ?? "")) ?? Date.now(), note: String(form.get("note") ?? "") };
    const history = [...(loggingMetric.history ?? []), point].sort((a, b) => a.recordedAt - b.recordedAt || a.id.localeCompare(b.id));
    const next: ProjectMetric = { ...loggingMetric, value: history[history.length - 1]?.value ?? value, history, updatedAt: Date.now() };
    if (await persistData({ ...data, metrics: data.metrics.map((item) => item.id === next.id ? next : item) })) setLoggingMetric(null);
  };

  const addTeamMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("name") ?? "").trim(); if (!name) return;
    const capacity = parseOptionalNonNegativeNumber(form.get("capacity"), "Weekly capacity");
    if (!capacity.ok) { setLoadError(capacity.error); return; }
    const member: ProjectTeamMember = { id: createId(), projectId: project.id, name, role: String(form.get("role") ?? "Member"), email: String(form.get("email") ?? ""), color: chooseAvatarColor(name), isLead: data.teamMembers.length === 0 || form.get("isLead") === "on" || !data.teamMembers.some((item) => item.isLead), weeklyCapacityHours: capacity.value ?? undefined, createdAt: Date.now() };
    const formElement = event.currentTarget;
    if (await persistData({ ...data, teamMembers: [...data.teamMembers.map((item) => member.isLead ? { ...item, isLead: false } : item), member] })) { formElement.reset(); setShowTeamCreate(false); }
  };

  const addNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const requestedTitle = String(form.get("title") ?? "").trim();
    const content = String(form.get("content") ?? "");
    if (!requestedTitle && !content.trim()) return;
    const title = requestedTitle || "Untitled note";
    setBusy(true); setLoadError(null); setNotice(null);
    try {
      const note = await notesService.createNote({
        projectId: project.id, projectName: project.name, title, content,
        category: String(form.get("category") ?? "General"), pinned: form.get("pinned") === "on",
        tags: parseCommaList(String(form.get("tags") ?? "")), relatedTaskIds: []
      });
      setNotes(await notesService.listProjectNotes(project.id));
      formElement.reset();
      await notesService.openNote(note);
      setNotice("Markdown note created and opened in Obsidian.");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not create the Markdown note.");
    } finally { setBusy(false); }
  };

  const ensureMarkdownNote = async (note: VaultNote): Promise<VaultNote> => {
    if (note.filePath) return note;
    await notesService.migrateLegacyNotes(projectService, projectWorkspaceService);
    const [workspace, rows] = await Promise.all([
      projectWorkspaceService.load(project.id),
      notesService.listProjectNotes(project.id)
    ]);
    setData(workspace);
    setNotes(mergeVaultAndLegacyNotes(rows, workspace.notes));
    const migrated = rows.find((item) => item.id === note.id);
    if (!migrated) throw new Error(`The legacy note "${note.title}" could not be converted to a Markdown file. Its original data remains available for retry.`);
    return migrated;
  };

  const openProjectNote = async (note: VaultNote) => {
    try {
      const markdownNote = await ensureMarkdownNote(note);
      await notesService.openNote(markdownNote);
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not open the note in Obsidian."); }
  };

  const updateProjectField = async (field: ProjectFieldDefinition, value: unknown) => {
    const parsed = parseProjectFieldInput(field.type, value, field.options ?? []);
    if (!parsed.ok) {
      setLoadError(`${field.name}: ${parsed.error}`);
      return;
    }
    if (field.required && isProjectFieldValueEmpty(field.type, parsed.value)) {
      setLoadError(`${field.name} is required. Enter a value before leaving this field.`);
      return;
    }
    const customFields = { ...(project.customFields ?? {}), [field.key]: parsed.value };
    try {
      await projectService.updateProject(project.id, { customFields });
      await onRefresh();
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : `Could not update ${field.name}.`);
    }
  };

  const toggleGoal = async (goal: ProjectGoal) => {
    const next = { ...goal, status: goal.status === "completed" ? "active" as const : "completed" as const, updatedAt: Date.now() };
    await persistData({ ...data, goals: data.goals.map((item) => item.id === goal.id ? next : item) });
  };
  const updateMilestoneStatus = async (milestone: ProjectMilestone, status: ProjectMilestone["status"]) => {
    if (status === "completed") {
      const blockers = getMilestoneBlockers(milestone, data.milestones);
      if (blockers.length) { setLoadError(`Complete prerequisite milestones first: ${blockers.map((item) => item.title).join(", ")}.`); return; }
    }
    const now = Date.now();
    const next = { ...milestone, status, completedAt: status === "completed" ? (milestone.completedAt ?? now) : null, updatedAt: now, progress: status === "completed" ? 100 : milestone.progress ?? 0 };
    await persistData({ ...data, milestones: data.milestones.map((item) => item.id === milestone.id ? next : item) });
  };

  const deleteMilestone = async (milestone: ProjectMilestone) => {
    await persistData({ ...data, milestones: data.milestones.map((item) => ({ ...item, dependsOnMilestoneIds: (item.dependsOnMilestoneIds ?? []).filter((id) => id !== milestone.id) })).filter((item) => item.id !== milestone.id) });
  };

  const saveEditedGoal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editingGoal) return;
    const form = new FormData(event.currentTarget);
    try {
      const next: ProjectGoal = { ...editingGoal, title: String(form.get("title") ?? "").trim(), description: String(form.get("description") ?? ""), currentValue: toNullableNumber(form.get("current")), targetValue: toNullableNumber(form.get("target")), unit: String(form.get("unit") ?? ""), status: String(form.get("status") ?? editingGoal.status) as ProjectGoal["status"], dueAt: inputDateToTimestamp(String(form.get("dueAt") ?? "")), ownerMemberId: String(form.get("ownerMemberId") ?? "") || null, linkedTaskIds: form.getAll("linkedTaskIds").map(String), keyResults: parseGoalKeyResultsJson(form.get("keyResultsJson")), updatedAt: Date.now() };
      if (!next.title) return;
      if (await persistData({ ...data, goals: data.goals.map((item) => item.id === next.id ? next : item) })) setEditingGoal(null);
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update goal."); }
  };

  const saveEditedMilestone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editingMilestone) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const startAt = inputDateToTimestamp(String(form.get("startAt") ?? ""));
    const dueAt = inputDateToTimestamp(String(form.get("dueAt") ?? ""));
    if (!title) return;
    if (startAt !== null && dueAt !== null && startOfDay(startAt) > startOfDay(dueAt)) { setLoadError("Milestone start date must be on or before its target date."); return; }
    const status = String(form.get("status") ?? editingMilestone.status) as ProjectMilestone["status"];
    const blockers = status === "completed" ? getMilestoneBlockers(editingMilestone, data.milestones) : [];
    if (blockers.length) { setLoadError(`Complete prerequisite milestones first: ${blockers.map((item) => item.title).join(", ")}.`); return; }
    const progress = status === "completed" ? 100 : clampPercent(Number(form.get("progress") ?? editingMilestone.progress ?? 0));
    const next: ProjectMilestone = { ...editingMilestone, title, description: String(form.get("description") ?? ""), startAt, dueAt, status, priority: String(form.get("priority") ?? editingMilestone.priority ?? "normal") as Project["priority"], progress, progressMode: String(form.get("progressMode") ?? "manual") as "tasks" | "manual", completedAt: status === "completed" ? (editingMilestone.completedAt ?? Date.now()) : null, ownerMemberId: String(form.get("ownerMemberId") ?? "") || null, linkedTaskIds: form.getAll("linkedTaskIds").map(String), dependsOnMilestoneIds: form.getAll("dependsOnMilestoneIds").map(String), updatedAt: Date.now() };
    try { const milestones = data.milestones.map((item) => item.id === next.id ? next : item); assertMilestoneDependencyGraph(milestones); if (await persistData({ ...data, milestones })) setEditingMilestone(null); }
    catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update milestone."); }
  };

  const saveEditedCrmRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editingCrmRecord) return;
    const form = new FormData(event.currentTarget);
    const type = String(form.get("type") ?? editingCrmRecord.type) as ProjectCrmRecord["type"];
    const selectedCompany = type === "contact" ? data.crmRecords.find((item) => item.id === String(form.get("companyId") ?? "") && item.type === "company" && item.id !== editingCrmRecord.id) : undefined;
    const next: ProjectCrmRecord = { ...editingCrmRecord, type, name: String(form.get("name") ?? "").trim(), email: String(form.get("email") ?? ""), role: String(form.get("role") ?? ""), companyName: type === "contact" ? selectedCompany?.name ?? String(form.get("companyName") ?? "") : "", website: String(form.get("website") ?? ""), notes: String(form.get("notes") ?? ""), phone: String(form.get("phone") ?? ""), companyId: selectedCompany?.id ?? null, lifecycleStage: String(form.get("lifecycleStage") ?? editingCrmRecord.lifecycleStage ?? "lead") as NonNullable<ProjectCrmRecord["lifecycleStage"]>, nextFollowUpAt: inputDateToTimestamp(String(form.get("nextFollowUpAt") ?? "")), ownerMemberId: String(form.get("ownerMemberId") ?? "") || null, updatedAt: Date.now() };
    if (!next.name) return;
    if (await persistData({ ...data, crmRecords: data.crmRecords.map((item) => item.id === next.id ? next : item) })) setEditingCrmRecord(null);
  };

  const saveEditedCrmActivity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editingCrmActivity) return;
    const form = new FormData(event.currentTarget);
    const next: ProjectCrmActivity = { ...editingCrmActivity, type: String(form.get("type") ?? editingCrmActivity.type) as ProjectCrmActivity["type"], title: String(form.get("title") ?? "").trim(), description: String(form.get("description") ?? ""), recordId: String(form.get("recordId") ?? "") || null, occurredAt: dateInputPreservingTime(String(form.get("occurredAt") ?? ""), editingCrmActivity.occurredAt) ?? editingCrmActivity.occurredAt };
    if (!next.title) return;
    if (await persistData({ ...data, crmActivities: data.crmActivities.map((item) => item.id === next.id ? next : item) })) setEditingCrmActivity(null);
  };

  const saveEditedField = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editingField) return;
    const form = new FormData(event.currentTarget);
    const nextType = String(form.get("type") ?? editingField.type) as ProjectFieldType;
    const options = Array.from(new Set(String(form.get("options") ?? "").split(",").map((item) => item.trim()).filter(Boolean)));
    const next: ProjectFieldDefinition = { ...editingField, name: String(form.get("name") ?? "").trim(), type: nextType, description: String(form.get("description") ?? ""), required: form.get("required") === "on", options };
    if (!next.name) return;
    if (data.fields.some((item) => item.id !== next.id && item.name.trim().toLowerCase() === next.name.toLowerCase())) { setLoadError("A project field with this name already exists."); return; }
    if ((nextType === "select" || nextType === "multi-select") && options.length === 0) { setLoadError("Add at least one option for a select field."); return; }
    const currentValue = project.customFields?.[next.key];
    const converted = convertProjectFieldValue(currentValue, editingField.type, nextType, options);
    if (!converted.ok) { setLoadError(`${next.name}: ${converted.error} Adjust the existing value or keep the current field type.`); return; }
    if (next.required && isProjectFieldValueEmpty(nextType, converted.value)) { setLoadError(`${next.name} is required. Enter a value before making this field required.`); return; }
    const customFields = { ...(project.customFields ?? {}), [next.key]: converted.value };
    const previousCustomFields = project.customFields ?? {};
    try {
      await projectService.updateProject(project.id, { customFields });
      if (await persistData({ ...data, fields: data.fields.map((item) => item.id === next.id ? next : item) })) setEditingField(null);
      else await projectService.updateProject(project.id, { customFields: previousCustomFields });
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update field definition."); }
  };

  const saveEditedMetric = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editingMetric) return;
    const form = new FormData(event.currentTarget);
    const nextValue = Number(form.get("value") ?? 0);
    const targetRaw = String(form.get("target") ?? "").trim();
    const targetValue = toNullableNumber(form.get("target"));
    if (!Number.isFinite(nextValue)) { setLoadError("Metric value must be a finite number."); return; }
    if (targetRaw && targetValue === null) { setLoadError("Metric target must be a finite number."); return; }
    const history = [...(editingMetric.history ?? [])];
    if (nextValue !== editingMetric.value) history.push({ id: createId(), value: nextValue, recordedAt: Date.now(), note: "Value updated" });
    const next: ProjectMetric = { ...editingMetric, name: String(form.get("name") ?? "").trim(), value: nextValue, unit: String(form.get("unit") ?? ""), description: String(form.get("description") ?? ""), targetValue, history, updatedAt: Date.now() };
    if (!next.name) return;
    if (await persistData({ ...data, metrics: data.metrics.map((item) => item.id === next.id ? next : item) })) setEditingMetric(null);
  };

  const saveEditedTeamMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editingTeamMember) return;
    const form = new FormData(event.currentTarget); const name = String(form.get("name") ?? "").trim(); if (!name) return;
    const requestedLead = form.get("isLead") === "on";
    const anotherLeadExists = data.teamMembers.some((item) => item.id !== editingTeamMember.id && item.isLead);
    const isLead = requestedLead || (editingTeamMember.isLead && !anotherLeadExists) || (!anotherLeadExists && data.teamMembers.length > 0);
    const capacity = parseOptionalNonNegativeNumber(form.get("capacity"), "Weekly capacity");
    if (!capacity.ok) { setLoadError(capacity.error); return; }
    const next: ProjectTeamMember = { ...editingTeamMember, name, role: String(form.get("role") ?? ""), email: String(form.get("email") ?? ""), color: chooseAvatarColor(name), isLead, weeklyCapacityHours: capacity.value ?? undefined };
    if (await persistData({ ...data, teamMembers: data.teamMembers.map((item) => item.id === next.id ? next : isLead ? { ...item, isLead: false } : item) })) setEditingTeamMember(null);
  };

  const toggleNotePinned = async (note: VaultNote) => {
    try {
      const markdownNote = await ensureMarkdownNote(note);
      await notesService.updateNoteMetadata(markdownNote, { pinned: !markdownNote.pinned });
      setNotes(await notesService.listProjectNotes(project.id));
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update note metadata."); }
  };

  const saveEditedNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editingNote) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const title = String(form.get("title") ?? "").trim() || "Untitled note";
    setBusy(true); setLoadError(null);
    try {
      const markdownNote = await ensureMarkdownNote(editingNote);
      const renamed = await notesService.renameNote(markdownNote, title);
      await notesService.updateNoteMetadata(renamed, {
        category: String(form.get("category") ?? "General"),
        pinned: form.get("pinned") === "on",
        tags: parseCommaList(String(form.get("tags") ?? "")),
        relatedTaskIds: form.getAll("relatedTaskIds").map(String)
      });
      setNotes(await notesService.listProjectNotes(project.id));
      setEditingNote(null);
      setNotice("Note details saved. The Markdown file remains editable in Obsidian.");
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update the note."); }
    finally { setBusy(false); }
  };

  const removeNote = async (note: VaultNote) => {
    try {
      const markdownNote = await ensureMarkdownNote(note);
      await notesService.deleteNote(markdownNote);
      setNotes(await notesService.listProjectNotes(project.id));
      setNotice("Note moved to Obsidian's system trash.");
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not move the note to trash."); }
  };

  const deleteProjectField = async (field: ProjectFieldDefinition) => {
    const customFields = { ...(project.customFields ?? {}) };
    delete customFields[field.key];
    try {
      await projectService.updateProject(project.id, { customFields });
      await persistData({ ...data, fields: data.fields.filter((item) => item.id !== field.id) });
    } catch (error) { setLoadError(error instanceof Error ? error.message : "Could not remove project field."); }
  };

  const updateProjectTaskStatus = async (taskId: string, statusId: string) => {
    try { await taskService.setTaskStatus(taskId, statusId); await onRefresh(); }
    catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update task status."); }
  };
  const updateProjectTaskPriority = async (taskId: string, priority: string) => {
    try { await taskService.updateTask(taskId, { priority: Number(priority) as TaskPriority }); await onRefresh(); }
    catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update task priority."); }
  };
  const updateProjectTaskDate = async (task: Task, field: "startAt" | "dueAt", value: string) => {
    try { await taskService.updateTask(task.id, { [field]: dateInputPreservingTime(value, task[field]) }); await onRefresh(); }
    catch (error) { setLoadError(error instanceof Error ? error.message : "Could not update task date."); }
  };

  const renderTaskAssignees = (task: Task) => {
    const assigned = (task.assigneeIds ?? []).map((id) => data.teamMembers.find((member) => member.id === id)).filter((member): member is ProjectTeamMember => Boolean(member));
    return <div className="tw-task-assignee-stack" aria-label={assigned.length ? `Assigned to ${assigned.map((member) => member.name).join(", ")}` : "Unassigned"}>
      {assigned.slice(0, 3).map((member) => <span key={member.id} title={`${member.name}${member.role ? ` · ${member.role}` : ""}`} style={{ background: member.color }}>{initials(member.name)}</span>)}
      {assigned.length > 3 && <small>+{assigned.length - 3}</small>}
      {!assigned.length && <span className="is-unassigned" title="Unassigned">＋</span>}
    </div>;
  };

  const renderProjectTaskItem = (task: Task) => {
    const status = statuses.find((item) => item.id === task.status);
    const priority = priorities.find((item) => item.level === task.priority);
    const childCount = projectTasks.filter((child) => child.parentId === task.id).length;
    const type = taskTypeOptions.find((item) => item.id === task.taskTypeId) ?? taskTypeOptions[0];
    return <div className="tw-project-task-item" key={task.id}>
      <span className="tw-task-status-dot" style={{ background: status?.color ?? "#8994aa" }} />
      <div className="tw-project-task-primary">
        <button type="button" className={`tw-project-task-title ${completedStatusIds.has(task.status) ? "is-complete" : ""} ${task.parentId ? "is-subtask" : ""}`} onClick={() => onSelectTask(task.id)}>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.parentId ? "↳ " : ""}{task.title}{childCount > 0 && <small> {childCount} subtasks</small>}</button>
        <div className="tw-project-task-meta">
          <span className="tw-task-type-chip" style={{ color: type?.color, borderColor: `${type?.color}55`, background: `${type?.color}16` }}>{type?.name ?? "Task"}</span>
          {renderTaskAssignees(task)}
        </div>
      </div>
      <span className="tw-project-task-badge">{status?.label ?? task.status}</span>
      <span className="tw-project-task-priority" style={{ color: priority?.color ?? undefined }}>{priority?.label ?? "Normal"}</span>
      <span className="tw-project-task-date">{task.startAt ? formatDate(task.startAt) : ""}{task.startAt && task.dueAt ? " → " : ""}{task.dueAt ? formatDate(task.dueAt) : !task.startAt ? "No date" : ""}</span>
      <button type="button" className="tw-row-open" onClick={() => setEditingProjectTask(task)} aria-label={`Edit ${task.title}`} title="Edit task details">✎</button>
    </div>;
  };

  const renderProjectTaskCard = (task: Task) => {
    const status = statuses.find((item) => item.id === task.status);
    const priority = priorities.find((item) => item.level === task.priority);
    const type = taskTypeOptions.find((item) => item.id === task.taskTypeId) ?? taskTypeOptions[0];
    const childCount = projectTasks.filter((child) => child.parentId === task.id).length;
    return <article className="tw-project-task-card" key={task.id}>
      <div className="tw-project-task-card-top">
        <span className="tw-task-type-chip" style={{ color: type?.color, borderColor: `${type?.color}55`, background: `${type?.color}16` }}>{type?.name ?? "Task"}</span>
        <button type="button" className="tw-row-open" onClick={() => setEditingProjectTask(task)} aria-label={`Edit ${task.title}`} title="Edit task details">✎</button>
      </div>
      <button type="button" className={`tw-project-task-card-title ${completedStatusIds.has(task.status) ? "is-complete" : ""}`} onClick={() => onSelectTask(task.id)}>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</button>
      {task.description && <p>{task.description}</p>}
      <div className="tw-project-task-card-meta">
        <span className="tw-project-task-badge" style={{ borderColor: `${status?.color ?? "#8994aa"}55` }}>{status?.label ?? task.status}</span>
        <span className="tw-project-task-priority" style={{ color: priority?.color }}>{priority?.label ?? "Normal"}</span>
      </div>
      <div className="tw-project-task-card-footer">
        <small>{task.startAt ? formatDate(task.startAt) : "No start"}{task.startAt && task.dueAt ? " → " : ""}{task.dueAt ? formatDate(task.dueAt) : ""}{childCount ? ` · ${childCount} subtasks` : ""}</small>
        {renderTaskAssignees(task)}
      </div>
    </article>;
  };


  const openProjectEdit = () => setShowProjectEdit(true);
  const tabsCount: Partial<Record<TabId, number>> = { tasks: projectTasks.length, goals: data.goals.length, milestones: data.milestones.length, crm: crmCount, fields: data.fields.length, metrics: data.metrics.length, team: data.teamMembers.length, notes: notes.length };
  const projectProgressValue = `${overallProgress}%`;
  const projectCoverUrl = safeCoverUrl(project.coverImage);
  const projectCoverStyle = {
    "--tw-project-cover-image": projectCoverUrl ? `url("${projectCoverUrl}")` : "none",
    "--tw-project-cover-opacity": String((project.coverOpacity ?? 100) / 100),
    "--tw-project-cover-scale": String((project.coverScale ?? 100) / 100),
    "--tw-project-cover-height": `${project.coverHeight ?? 142}px`,
    ...(projectCoverUrl ? {} : { background: `radial-gradient(ellipse at 18% 18%, ${project.color ?? "#827aff"}55, transparent 45%), linear-gradient(110deg,#151c2a,#0c111b 58%,#172032)` })
  } as React.CSSProperties;
  const showTab = (tab: TabId) => setActiveTab(tab);

  return <div className="tw-project-space">
    {loadError && <div className="tw-error tw-project-error" role="alert">{loadError}<button type="button" className="tw-error-dismiss" onClick={() => setLoadError(null)}>Dismiss</button></div>}
    {notice && <div className="tw-saved-message tw-project-notice">{notice}</div>}
    <div className={`tw-project-cover${projectCoverUrl ? " has-cover" : ""}`} style={projectCoverStyle}>
      <div className="tw-cover-mark">PROJECT SPACE <span> / {project.status.toUpperCase().replace(/-/g, " ")}</span></div>
    </div>
    <section className="tw-project-dashboard-hero">
      <div className="tw-project-title-row">
        <div className="tw-project-title-main">
          <button type="button" className="tw-project-back" onClick={onBack} aria-label="Back to projects">←</button>
          <span className="tw-project-avatar" style={{ background: project.color ?? "#827aff" }}>{project.name.slice(0, 1).toUpperCase()}</span>
          <div className="tw-project-title-copy"><div className="tw-project-name-line"><h1>{project.name}</h1>{crmCount > 0 && <span className="tw-crm-linked">● CRM LINKED</span>}</div><p>{project.description || "No project description yet. Add a summary to explain the outcome and scope."}</p></div>
        </div>
        <div className="tw-project-actions">
          <button type="button" title="New project task" onClick={() => setShowTaskCreate(true)}>＋</button>
          <button type="button" title="Add goal" onClick={() => setShowGoalCreate(true)}>◎</button>
          <button type="button" title="Add milestone" onClick={() => setShowMilestoneCreate(true)}>⚑</button>
          <button type="button" title="Edit project" onClick={openProjectEdit}>✎</button>
          <button type="button" title="Delete project" className="is-danger" onClick={onDelete}>♜</button>
          <button type="button" title={summaryCollapsed ? "Expand summary" : "Collapse summary"} onClick={() => setSummaryCollapsed((value) => !value)}>{summaryCollapsed ? "⌄" : "⌃"}</button>
        </div>
      </div>
      {!summaryCollapsed && <>
        <div className="tw-project-metric-grid">
          <ProjectMetricCard icon="✧" label="HEALTH" value={healthLabel(project.health)} caption="Project condition" tone={healthTone(project.health)} />
          <ProjectMetricCard icon="⌁" label="PROGRESS & TASKS" value={`${taskProgress}%`} caption={`${completedTasks}/${projectTasks.length} tasks completed`} tone="violet" />
          <ProjectMetricCard icon="▣" label="TIMELINE" value={daysRemaining === null ? "No deadline" : daysRemaining < 0 ? `${Math.abs(daysRemaining)} days overdue` : `${daysRemaining} days left`} caption={project.startAt ? `Started ${formatDate(project.startAt)}` : "Start date not set"} tone="blue" />
          <ProjectMetricCard icon="◎" label="GOALS" value={String(data.goals.length)} caption={`${completedGoals} completed`} tone="purple" />
          <ProjectMetricCard icon="⚑" label="MILESTONES" value={String(data.milestones.filter((item) => item.status !== "cancelled").length)} caption={`${completedMilestones}/${data.milestones.filter((item) => item.status !== "cancelled").length} completed`} tone="indigo" />
          <ProjectMetricCard icon="ϟ" label="PRIORITY" value={titleCase(project.priority)} caption="Project priority" tone={project.priority === "critical" ? "red" : "amber"} />
          <ProjectMetricCard icon="◉" label="STATUS" value={titleCase(project.status)} caption="Current status" tone="green" />
          <ProjectMetricCard icon="⊙" label="OVERDUE" value={String(overdueCount)} caption={`${overdueCount} overdue tasks`} tone={overdueCount ? "red" : "green"} />
          <ProjectMetricCard icon="▤" label="NOTES" value={String(notes.length)} caption="Project notes" tone="cyan" />
          <ProjectMetricCard icon="♧" label="CRM ACTIVITY" value={String(data.crmActivities.length)} caption={`${data.crmActivities.length} logged activities`} tone="pink" />
          <ProjectMetricCard icon="▦" label="COMPANIES" value={String(companies.length)} caption="Linked companies" tone="purple" />
          <ProjectMetricCard icon="♙" label="CONTACTS" value={String(contacts.length)} caption="Linked contacts" tone="amber" />
        </div>
        <div className="tw-project-overall-progress">
          <div><span>Overall project progress</span><strong>{projectProgressValue}</strong></div>
          <div className="tw-progress-track"><span style={{ width: `${overallProgress}%`, background: project.color ?? undefined }} /></div>
          {project.progressMode === "manual" && <small>Manually managed progress · Task completion remains {taskProgress}%.</small>}
        </div>
      </>}
    </section>

    <nav className="tw-project-tabs" aria-label="Project sections">
      {TABS.map((tab) => <button type="button" key={tab.id} className={activeTab === tab.id ? "is-active" : ""} onClick={() => showTab(tab.id)}>{tab.label}{tabsCount[tab.id] !== undefined && <span>({tabsCount[tab.id]})</span>}</button>)}
    </nav>

    <section className="tw-project-tab-content">
      {loadingData ? <div className="tw-project-tab-empty">Loading project workspace…</div> : <>
        {activeTab === "overview" && <ProjectOverviewTab project={project} tasks={projectTasks} data={data} notes={notes} taskProgress={taskProgress} overallProgress={overallProgress} statuses={statuses} onSelectTask={onSelectTask} onSelectTab={setActiveTab} onQuickAction={(action) => { if (action === "task") setShowTaskCreate(true); else if (action === "goal") setShowGoalCreate(true); else if (action === "milestone") setShowMilestoneCreate(true); else if (action === "crm") setShowCrmCreate(true); else if (action === "activity") setShowCrmActivity(true); else if (action === "note") { setActiveTab("notes"); } }} />}
        {activeTab === "tasks" && <div className="tw-project-tasks-tab">
          <div className="tw-project-tab-heading"><div><h2>Project Tasks</h2><p>Work items connected to this project.</p></div><div className="tw-project-tab-actions"><div className="tw-view-switch"><button className={taskView === "table" ? "is-active" : ""} onClick={() => setTaskView("table")} title="Detailed table">▦</button><button className={taskView === "list" ? "is-active" : ""} onClick={() => setTaskView("list")} title="Comfortable list">☷</button><button className={taskView === "compact" ? "is-active" : ""} onClick={() => setTaskView("compact")} title="Compact list">☰</button><button className={taskView === "grouped" ? "is-active" : ""} onClick={() => setTaskView("grouped")} title="Group by status">▤</button><button className={taskView === "cards" ? "is-active" : ""} onClick={() => setTaskView("cards")} title="Card grid">▦</button></div><button className="tw-secondary-button" onClick={() => { setEditingTaskType(null); setShowTaskTypeManager(true); }}>Task types</button><button className="tw-secondary-button" onClick={() => setShowLinkTasks(true)}>↪ Link Tasks</button><button className="tw-primary-button" onClick={() => setShowTaskCreate(true)}>＋ Project Task</button><button className="tw-secondary-button" onClick={() => { setActiveTab("crm"); setShowCrmActivity(true); }}>＋ CRM Task</button></div></div>
          <div className="tw-project-task-toolbar"><input value={taskSearch} onChange={(event) => setTaskSearch(event.target.value)} placeholder="Search project tasks…" aria-label="Search project tasks"/><select value={taskStatusFilter} onChange={(event) => setTaskStatusFilter(event.target.value)}><option value="all">All statuses</option>{statuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}</select><select value={taskPriorityFilter} onChange={(event) => setTaskPriorityFilter(event.target.value)}><option value="all">All priorities</option>{priorities.map((priority) => <option key={priority.level} value={String(priority.level)}>{priority.label}</option>)}</select><select value={taskTypeFilter} onChange={(event) => setTaskTypeFilter(event.target.value)}><option value="all">All types</option>{taskTypeOptions.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select><select value={taskAssigneeFilter} onChange={(event) => setTaskAssigneeFilter(event.target.value)}><option value="all">All assignees</option><option value="unassigned">Unassigned</option>{data.teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select><select value={taskTagFilter} onChange={(event) => setTaskTagFilter(event.target.value)}><option value="all">All tags</option>{projectTags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}</select><select value={taskSort} onChange={(event) => setTaskSort(event.target.value as typeof taskSort)} aria-label="Sort project tasks"><option value="manual">Manual order</option><option value="due">Due date</option><option value="priority">Priority</option><option value="updated">Recently updated</option><option value="title">Title</option><option value="status">Status</option><option value="assignee">Assignee</option></select><label className="tw-subtask-toggle"><input type="checkbox" checked={hideSubtasks} onChange={(event) => setHideSubtasks(event.target.checked)}/> Hide subtasks</label><span>{filteredProjectTasks.length} visible</span></div>
          {selectedProjectTaskIds.length > 0 && <div className="tw-pd-bulk-toolbar"><strong>{selectedProjectTaskIds.length} selected</strong><select value={bulkStatus} onChange={(event) => setBulkStatus(event.target.value)}><option value="">Set status…</option>{statuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}</select><button className="tw-secondary-button" disabled={!bulkStatus} onClick={() => void applyBulkTaskStatus()}>Apply status</button><select value={bulkPriority} onChange={(event) => setBulkPriority(event.target.value)}><option value="">Set priority…</option>{priorities.map((priority) => <option key={priority.level} value={String(priority.level)}>{priority.label}</option>)}</select><button className="tw-secondary-button" disabled={bulkPriority === ""} onClick={() => void applyBulkTaskPriority()}>Apply priority</button><button className="tw-text-button" onClick={() => setSelectedProjectTaskIds([])}>Clear selection</button></div>}
          {filteredProjectTasks.length ? taskView === "table" ? <div className="tw-pd-project-table-wrap"><table className="tw-pd-project-table"><thead><tr><th><input type="checkbox" aria-label="Select visible tasks" checked={filteredProjectTasks.length > 0 && filteredProjectTasks.every((task) => selectedProjectTaskIds.includes(task.id))} onChange={toggleAllVisibleProjectTasks}/></th><th>Task</th><th>Status</th><th>Priority</th><th>Type</th><th>Assignees</th><th>Start date</th><th>Due date</th><th>Tags</th><th></th></tr></thead><tbody>{filteredProjectTasks.map((task) => { const type = taskTypeOptions.find((item) => item.id === task.taskTypeId) ?? taskTypeOptions[0]; const tagIds = projectTaskTagMap[task.id] ?? []; return <tr key={task.id}><td><input type="checkbox" checked={selectedProjectTaskIds.includes(task.id)} onChange={() => toggleProjectTaskSelection(task.id)} aria-label={`Select ${task.title}`}/></td><td><button type="button" className={`tw-pd-table-task-title ${completedStatusIds.has(task.status) ? "is-complete" : ""}`} onClick={() => onSelectTask(task.id)}>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</button>{task.parentId && <small className="tw-pd-table-subtask">Subtask</small>}</td><td><select className="tw-pd-inline-select" value={task.status} onChange={(event) => void updateProjectTaskStatus(task.id, event.target.value)}>{statuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}</select></td><td><select className="tw-pd-inline-select" value={String(task.priority)} onChange={(event) => void updateProjectTaskPriority(task.id, event.target.value)}>{priorities.map((priority) => <option key={priority.level} value={String(priority.level)}>{priority.label}</option>)}</select></td><td><span className="tw-task-type-chip" style={{ color: type?.color, borderColor: `${type?.color}55`, background: `${type?.color}16` }}>{type?.name ?? "Task"}</span></td><td>{renderTaskAssignees(task)}</td><td><input className="tw-pd-table-date" type="date" value={toDateInput(task.startAt)} onChange={(event) => void updateProjectTaskDate(task, "startAt", event.target.value)}/></td><td><input className="tw-pd-table-date" type="date" value={toDateInput(task.dueAt)} onChange={(event) => void updateProjectTaskDate(task, "dueAt", event.target.value)}/></td><td><TaskTagPicker tags={projectTags} selectedIds={tagIds} onChange={(next) => void setProjectTaskTags(task.id, next)}/></td><td><button type="button" className="tw-row-open" onClick={() => setEditingProjectTask(task)} aria-label={`Edit ${task.title}`}>✎</button></td></tr>; })}</tbody></table></div> : taskView === "grouped" ? <div className="tw-project-grouped-tasks">{statuses.map((status) => {
            const grouped = filteredProjectTasks.filter((task) => task.status === status.id);
            if (!grouped.length) return null;
            return <section className="tw-project-task-group" key={status.id}><header><span className="tw-task-status-dot" style={{ background: status.color }}/><strong>{status.label}</strong><small>{grouped.length}</small></header><div className="tw-project-task-table">{grouped.map(renderProjectTaskItem)}</div></section>;
          })}{filteredProjectTasks.some((task) => !statuses.some((status) => status.id === task.status)) && <section className="tw-project-task-group"><header><strong>Other status</strong></header><div className="tw-project-task-table">{filteredProjectTasks.filter((task) => !statuses.some((status) => status.id === task.status)).map(renderProjectTaskItem)}</div></section>}</div> : taskView === "cards" ? <div className="tw-project-task-cards">{filteredProjectTasks.map(renderProjectTaskCard)}</div> : <div className={`tw-project-task-table ${taskView === "compact" ? "is-compact" : ""}`}>{filteredProjectTasks.map(renderProjectTaskItem)}</div> : <ProjectEmptyState title="No matching tasks" description="Link an existing task or create a new project task." action="Create project task" onAction={() => setShowTaskCreate(true)} />}
        </div>}
        {activeTab === "goals" && <div className="tw-project-generic-tab">
          <div className="tw-project-tab-heading"><div><h2>Goals & OKRs</h2><p>Define measurable outcomes, assign owners and connect the work that drives them.</p></div><button className="tw-primary-button" onClick={() => setShowGoalCreate(true)}>＋ Add goal</button></div>
          <div className="tw-pd-section-toolbar"><input value={goalSearch} onChange={(event) => setGoalSearch(event.target.value)} placeholder="Search goals…"/><select value={goalStatusFilter} onChange={(event) => setGoalStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="on-hold">On hold</option><option value="completed">Completed</option></select><span>{goalRows.length} of {data.goals.length} goals</span></div>
          {goalRows.length ? <div className="tw-project-record-grid tw-project-goal-grid">{goalRows.map((goal) => <GoalCard key={goal.id} goal={goal} owner={data.teamMembers.find((member) => member.id === goal.ownerMemberId)} linkedTasks={projectTasks.filter((task) => (goal.linkedTaskIds ?? []).includes(task.id))} statuses={statuses} onSelectTask={onSelectTask} onToggle={() => void toggleGoal(goal)} onEdit={() => setEditingGoal(goal)} onDelete={() => void persistData({ ...data, goals: data.goals.filter((item) => item.id !== goal.id) })} />)}</div> : <ProjectEmptyState title={data.goals.length ? "No matching goals" : "No goals defined"} description="Create measurable outcomes, assign an owner and link supporting tasks." action="Add goal" onAction={() => setShowGoalCreate(true)} />}
        </div>}
        {activeTab === "milestones" && <div className="tw-project-generic-tab tw-milestones-workspace">
          <div className="tw-project-tab-heading"><div><h2>Milestones & Delivery Plan</h2><p>Plan important checkpoints, track delivery progress and manage dependencies across the project.</p></div><div className="tw-project-tab-actions"><div className="tw-view-switch"><button className={milestoneView === "timeline" ? "is-active" : ""} onClick={() => setMilestoneView("timeline")}>Timeline</button><button className={milestoneView === "list" ? "is-active" : ""} onClick={() => setMilestoneView("list")}>List</button></div><button className="tw-primary-button" onClick={() => setShowMilestoneCreate(true)}>＋ Add milestone</button></div></div>
          <div className="tw-milestone-summary-grid">
            <div><small>Total milestones</small><strong>{data.milestones.length}</strong><span>{data.milestones.length - completedMilestones - cancelledMilestoneCount} active checkpoints</span></div>
            <div><small>In progress</small><strong>{inProgressMilestoneCount}</strong><span>Work underway</span></div>
            <div><small>Completed</small><strong>{completedMilestones}</strong><span>{data.milestones.length ? Math.round(completedMilestones / data.milestones.length * 100) : 0}% of all milestones</span></div>
            <div className={blockedMilestoneCount ? "is-warning" : ""}><small>Blocked</small><strong>{blockedMilestoneCount}</strong><span>Waiting on prerequisites</span></div>
            <div className={overdueMilestoneCount ? "is-danger" : ""}><small>Overdue</small><strong>{overdueMilestoneCount}</strong><span>Past target date</span></div>
            <div><small>Due soon</small><strong>{dueSoonMilestoneCount}</strong><span>Within the next 7 days</span></div>
          </div>
          <div className="tw-milestone-toolbar"><input type="search" value={milestoneSearch} onChange={(event) => setMilestoneSearch(event.target.value)} placeholder="Search milestones…" aria-label="Search milestones"/><select value={milestoneStatusFilter} onChange={(event) => setMilestoneStatusFilter(event.target.value)} aria-label="Filter milestones by status"><option value="all">All statuses</option><option value="pending">Pending</option><option value="in-progress">In progress</option><option value="blocked">Blocked</option><option value="overdue">Overdue</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><select value={milestonePriorityFilter} onChange={(event) => setMilestonePriorityFilter(event.target.value)} aria-label="Filter milestones by priority"><option value="all">All priorities</option><option value="critical">Critical</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select><span>{milestoneRows.length} of {data.milestones.length} milestones</span></div>
          {milestoneView === "timeline" && milestoneRows.length > 0 && <div className="tw-milestone-timeline-scale"><span>{formatDate(milestoneTimelineRange.startAt)}</span><span>PROJECT TIMELINE</span><span>{formatDate(milestoneTimelineRange.endAt)}</span></div>}
          {milestoneRows.length ? <div className={`tw-project-milestone-list ${milestoneView === "timeline" ? "is-timeline" : "is-list"}`}>{milestoneRows.map((milestone) => <ProjectMilestoneCard key={milestone.id} milestone={milestone} owner={data.teamMembers.find((member) => member.id === milestone.ownerMemberId) ?? null} linkedTasks={projectTasks.filter((task) => (milestone.linkedTaskIds ?? []).includes(task.id))} statuses={statuses} blockers={milestone.status === "completed" || milestone.status === "cancelled" ? [] : getMilestoneBlockers(milestone, data.milestones)} timelineRange={milestoneTimelineRange} view={milestoneView} onStatusChange={(status) => void updateMilestoneStatus(milestone, status)} onEdit={() => setEditingMilestone(milestone)} onDelete={() => void deleteMilestone(milestone)} onSelectTask={onSelectTask}/>)}</div> : <ProjectEmptyState title={data.milestones.length ? "No milestones match these filters" : "No milestones yet"} description={data.milestones.length ? "Try changing the search or filters to see more checkpoints." : "Create a delivery plan with owners, dates, task links, priorities and prerequisites."} action={data.milestones.length ? "Clear filters" : "Add first milestone"} onAction={() => { if (data.milestones.length) { setMilestoneSearch(""); setMilestoneStatusFilter("all"); setMilestonePriorityFilter("all"); } else setShowMilestoneCreate(true); }}/ >}
        </div>}
        {activeTab === "crm" && <div className="tw-project-generic-tab">
          <div className="tw-project-tab-heading"><div><h2>CRM & Relationships</h2><p>Companies, contacts and interactions associated with this project.</p></div><div className="tw-project-tab-actions"><button className="tw-secondary-button" onClick={() => setShowCrmActivity(true)}>＋ Log activity</button><button className="tw-primary-button" onClick={() => setShowCrmCreate(true)}>＋ Add CRM record</button></div></div>
          <div className="tw-crm-pipeline-summary">
            {([ ["lead", "Leads"], ["prospect", "Prospects"], ["customer", "Customers"], ["partner", "Partners"], ["inactive", "Inactive"] ] as const).map(([stage, label]) => <button type="button" key={stage} className={crmStageFilter === stage ? "is-active" : ""} onClick={() => setCrmStageFilter(crmStageFilter === stage ? "all" : stage)}><span>{label}</span><strong>{crmPipeline.counts[stage] ?? 0}</strong></button>)}
          </div>
          <div className="tw-pd-section-toolbar"><input value={crmSearch} onChange={(event) => setCrmSearch(event.target.value)} placeholder="Search companies and contacts…"/><select value={crmTypeFilter} onChange={(event) => setCrmTypeFilter(event.target.value)}><option value="all">All records</option><option value="company">Companies</option><option value="contact">Contacts</option></select><select value={crmStageFilter} onChange={(event) => setCrmStageFilter(event.target.value)}><option value="all">All lifecycle stages</option><option value="lead">Lead</option><option value="prospect">Prospect</option><option value="customer">Customer</option><option value="partner">Partner</option><option value="inactive">Inactive</option></select><select value={crmFollowUpFilter} onChange={(event) => setCrmFollowUpFilter(event.target.value)}><option value="all">All follow-ups</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="upcoming">Upcoming</option><option value="none">No follow-up</option></select><span>{crmRows.length} of {crmCount} records</span></div>
          <div className="tw-crm-followups-panel tw-panel"><div className="tw-panel-heading"><div><h2>Follow-up queue</h2><p>{crmPipeline.overdueFollowUps} overdue · {crmPipeline.dueToday} due today · {crmPipeline.upcoming} upcoming</p></div></div>{crmFollowUpRows.length ? <div className="tw-crm-followup-list">{crmFollowUpRows.slice(0, 8).map((record) => { const state = getCrmFollowUpState(record); const owner = data.teamMembers.find((member) => member.id === record.ownerMemberId); return <button type="button" key={record.id} className={`tw-crm-followup-row is-${state}`} onClick={() => setEditingCrmRecord(record)}><span className="tw-crm-followup-indicator"/><span className="tw-crm-followup-name"><strong>{record.name}</strong><small>{titleCase(record.lifecycleStage ?? "lead")}{owner ? ` · ${owner.name}` : " · Unassigned"}</small></span><span className="tw-crm-followup-date">{record.nextFollowUpAt ? formatDate(record.nextFollowUpAt) : "—"}</span><span className="tw-crm-followup-state">{state === "none" ? "Not scheduled" : titleCase(state)}</span></button>; })}</div> : <div className="tw-muted-small">No follow-ups scheduled. Add a next follow-up date to a company or contact to build your queue.</div>}</div>
          <div className="tw-crm-columns"><div className="tw-panel"><div className="tw-panel-heading"><div><h2>Companies</h2><p>{crmRows.filter((record) => record.type === "company").length} shown · {companies.length} total</p></div><button className="tw-text-button" onClick={() => { setCrmCreateDefaultType("company"); setShowCrmCreate(true); }}>＋ Add</button></div>{crmRows.filter((record) => record.type === "company").length ? crmRows.filter((record) => record.type === "company").map((record) => <CrmRecordRow key={record.id} record={record} linkedCompanyName={record.companyId ? data.crmRecords.find((item) => item.id === record.companyId)?.name ?? record.companyName : record.companyName} ownerName={data.teamMembers.find((member) => member.id === record.ownerMemberId)?.name ?? ""} onEdit={() => setEditingCrmRecord(record)} onDelete={() => void deleteCrmRecord(record)} />) : <div className="tw-muted-small">No companies match this view.</div>}</div>
            <div className="tw-panel"><div className="tw-panel-heading"><div><h2>Contacts</h2><p>{crmRows.filter((record) => record.type === "contact").length} shown · {contacts.length} total</p></div><button className="tw-text-button" onClick={() => { setCrmCreateDefaultType("contact"); setShowCrmCreate(true); }}>＋ Add</button></div>{crmRows.filter((record) => record.type === "contact").length ? crmRows.filter((record) => record.type === "contact").map((record) => <CrmRecordRow key={record.id} record={record} linkedCompanyName={record.companyId ? data.crmRecords.find((item) => item.id === record.companyId)?.name ?? record.companyName : record.companyName} ownerName={data.teamMembers.find((member) => member.id === record.ownerMemberId)?.name ?? ""} onEdit={() => setEditingCrmRecord(record)} onDelete={() => void deleteCrmRecord(record)} />) : <div className="tw-muted-small">No contacts match this view.</div>}</div></div>
          <div className="tw-panel tw-crm-activity-panel"><div className="tw-panel-heading"><div><h2>CRM Activity</h2><p>{crmActivityRows.length} visible · {data.crmActivities.length} logged interactions</p></div><div className="tw-project-tab-actions"><input className="tw-small-search" value={crmActivitySearch} onChange={(event) => setCrmActivitySearch(event.target.value)} placeholder="Search activity…"/><select value={crmActivityTypeFilter} onChange={(event) => setCrmActivityTypeFilter(event.target.value)}><option value="all">All activity</option><option value="call">Calls</option><option value="meeting">Meetings</option><option value="email">Emails</option><option value="note">Notes</option><option value="task">Tasks</option></select></div></div>{crmActivityRows.length ? crmActivityRows.map((activity) => <div className="tw-crm-activity-row" key={activity.id}><span className="tw-crm-activity-icon">{activityGlyph(activity.type)}</span><div><strong>{activity.title}</strong><p>{activity.description || activity.type}</p><small>{formatDateTime(activity.occurredAt)}{activity.recordId ? ` · ${data.crmRecords.find((item) => item.id === activity.recordId)?.name ?? "Linked record"}` : " · Unlinked activity"}</small></div><button className="tw-record-edit" onClick={() => setEditingCrmActivity(activity)}>Edit</button><button className="tw-remove-record" onClick={() => void persistData({ ...data, crmActivities: data.crmActivities.filter((item) => item.id !== activity.id) })}>×</button></div>) : <div className="tw-muted-small">No CRM activities match this filter. Log a call, meeting, email or note.</div>}</div>
        </div>}
        {activeTab === "fields" && <div className="tw-project-generic-tab tw-project-module-page tw-project-fields-page">
          <div className="tw-project-module-heading">
            <div><span className="tw-project-module-kicker">PROJECT DATA MODEL</span><h2>Fields & Properties</h2><p>Build a structured profile for this project and keep important information editable in one place.</p></div>
            <button type="button" className="tw-primary-button" onClick={() => setShowFieldCreate((value) => !value)} aria-expanded={showFieldCreate}>{showFieldCreate ? "Close composer" : "＋ New property"}</button>
          </div>
          <div className="tw-project-insight-grid tw-project-fields-summary">
            <div className="tw-project-insight-card"><span>PROPERTIES</span><strong>{data.fields.length}</strong><small>Defined for this project</small></div>
            <div className="tw-project-insight-card"><span>POPULATED</span><strong>{populatedFieldCount}<i> / {data.fields.length}</i></strong><small>Properties with a saved value</small></div>
            <div className="tw-project-insight-card"><span>REQUIRED</span><strong>{requiredFieldCount}</strong><small>Required project details</small></div>
            <div className="tw-project-insight-card"><span>REQUIRED COVERAGE</span><strong>{requiredFieldCompletion}%</strong><small>{requiredFieldCount ? "Required values completed" : "No required properties"}</small><div className="tw-project-insight-track"><span style={{ width: `${requiredFieldCompletion}%` }}/></div></div>
          </div>
          {showFieldCreate && <section className="tw-project-composer">
            <div className="tw-project-composer-heading"><div><strong>Create a property</strong><small>Choose a field type and define how the project information should be stored.</small></div><button type="button" className="tw-record-edit" onClick={() => setShowFieldCreate(false)} aria-label="Close property composer">×</button></div>
            <form className="tw-inline-field-form tw-project-field-create" onSubmit={(event) => { void addField(event); }}>
              <input name="name" placeholder="Property name" aria-label="Property name" required/>
              <select name="type" aria-label="Property type"><option value="text">Text</option><option value="number">Number</option><option value="currency">Currency</option><option value="date">Date</option><option value="checkbox">Checkbox</option><option value="url">URL</option><option value="email">Email</option><option value="phone">Phone</option><option value="select">Select</option><option value="multi-select">Multi-select</option><option value="rating">Rating</option></select>
              <input name="options" placeholder="Options for select fields" aria-label="Field options"/>
              <input name="description" placeholder="Short description (optional)" aria-label="Field description"/>
              <label className="tw-subtask-toggle"><input name="required" type="checkbox"/> Required</label>
              <button className="tw-primary-button" type="submit" disabled={busy}>Create property</button>
            </form>
          </section>}
          <div className="tw-project-module-toolbar">
            <label className="tw-project-module-search"><span>⌕</span><input value={fieldSearch} onChange={(event) => setFieldSearch(event.target.value)} placeholder="Search properties…" aria-label="Search project properties"/></label>
            <select value={fieldTypeFilter} onChange={(event) => setFieldTypeFilter(event.target.value)} aria-label="Filter properties by type"><option value="all">All types</option>{Array.from(new Set(data.fields.map((field) => field.type))).sort().map((type) => <option key={type} value={type}>{type}</option>)}</select>
            <span className="tw-project-module-result-count">{filteredProjectFieldRows.length} of {data.fields.length} properties</span>
          </div>
          {filteredProjectFieldRows.length ? <div className="tw-project-fields-list">{filteredProjectFieldRows.map(({ field, value, populated }) => <article className="tw-project-field-row" key={field.id}>
            <div className="tw-project-field-identity">
              <span className="tw-project-field-icon">{field.type === "date" ? "◷" : field.type === "checkbox" ? "☑" : ["number","currency","rating"].includes(field.type) ? "∑" : ["url","email","phone"].includes(field.type) ? "↗" : ["select","multi-select"].includes(field.type) ? "▤" : "T"}</span>
              <div><strong>{field.name}</strong><span className="tw-project-field-meta">{field.type}{field.required ? " · Required" : " · Optional"}</span>{field.description && <small>{field.description}</small>}</div>
            </div>
            <div className="tw-project-field-value"><ProjectCustomField field={field} value={value} onChange={(nextValue) => void updateProjectField(field, nextValue)}/><small className={populated ? "is-populated" : ""}>{populated ? "Value saved" : "Awaiting value"}</small></div>
            <div className="tw-project-field-actions"><button type="button" className="tw-record-edit" onClick={() => setEditingField(field)}>Edit definition</button><button type="button" className="tw-remove-record" onClick={() => void deleteProjectField(field)} aria-label={`Remove ${field.name}`}>×</button></div>
          </article>)}</div> : data.fields.length ? <ProjectEmptyState title="No matching properties" description="Try another name or field type. Clear the filters to see every property." action="Clear filters" onAction={() => { setFieldSearch(""); setFieldTypeFilter("all"); }}/> : <ProjectEmptyState title="No project properties yet" description="Add structured details such as budget, client, contract date, health rating or reference links." action="Create first property" onAction={() => setShowFieldCreate(true)}/>}
        </div>}
        {activeTab === "metrics" && <div className="tw-project-generic-tab tw-project-module-page tw-project-metrics-page">
          <div className="tw-project-module-heading">
            <div><span className="tw-project-module-kicker">PERFORMANCE INTELLIGENCE</span><h2>Metrics & KPIs</h2><p>Measure outcomes over time, compare current values with targets and retain a history of every update.</p></div>
            <button type="button" className="tw-primary-button" onClick={() => setShowMetricCreate((value) => !value)} aria-expanded={showMetricCreate}>{showMetricCreate ? "Close composer" : "＋ Add metric"}</button>
          </div>
          <div className="tw-project-insight-grid tw-project-metrics-summary">
            <div className="tw-project-insight-card"><span>TRACKED METRICS</span><strong>{data.metrics.length}</strong><small>Project KPIs</small></div>
            <div className="tw-project-insight-card"><span>TARGETS SET</span><strong>{targetMetricRows.length}</strong><small>Metrics with measurable targets</small></div>
            <div className="tw-project-insight-card"><span>AVERAGE TARGET PROGRESS</span><strong>{averageMetricProgress === null ? "—" : `${averageMetricProgress}%`}</strong><small>{averageMetricProgress === null ? "No target-based metrics" : "Average across metrics with targets"}</small><div className="tw-project-insight-track"><span style={{ width: `${averageMetricProgress ?? 0}%` }}/></div></div>
            <div className="tw-project-insight-card"><span>RECORDED VALUES</span><strong>{metricReadingCount}</strong><small>{metricMovementCount} metrics have historical movement</small></div>
          </div>
          {showMetricCreate && <section className="tw-project-composer">
            <div className="tw-project-composer-heading"><div><strong>Add a project KPI</strong><small>Start with a baseline value. You can log new measurements as the project evolves.</small></div><button type="button" className="tw-record-edit" onClick={() => setShowMetricCreate(false)} aria-label="Close metric composer">×</button></div>
            <form className="tw-project-create-inline tw-project-metric-create" onSubmit={(event) => { void addMetric(event); }}>
              <input name="name" placeholder="Metric name" aria-label="Metric name" required/><input name="value" type="number" step="any" placeholder="Current value" aria-label="Current value" required/><input name="target" type="number" step="any" placeholder="Target (optional)" aria-label="Target"/><input name="unit" placeholder="Unit (%, $, users)" aria-label="Unit"/><input name="description" placeholder="What does this measure?" aria-label="Metric description"/><button className="tw-primary-button" type="submit" disabled={busy}>Create KPI</button>
            </form>
          </section>}
          <div className="tw-project-module-toolbar">
            <label className="tw-project-module-search"><span>⌕</span><input value={metricSearch} onChange={(event) => setMetricSearch(event.target.value)} placeholder="Search metrics…" aria-label="Search project metrics"/></label>
            <span className="tw-project-module-result-count">{filteredMetricRows.length} of {data.metrics.length} metrics</span>
          </div>
          {filteredMetricRows.length ? <div className="tw-project-metric-cards">{filteredMetricRows.map(({ metric, progress, trend, history, max }) => <article className="tw-project-metric-card" key={metric.id}>
            <div className="tw-project-metric-card-head"><div><span className="tw-project-module-kicker">PROJECT KPI</span><strong>{metric.name}</strong></div><span className={`tw-metric-trend is-${trend.direction}`}>{trend.percent === null ? (trend.direction === "neutral" ? "Stable" : trend.direction === "up" ? "Rising" : "Falling") : `${trend.direction === "up" ? "+" : ""}${trend.percent}%`}</span></div>
            <div className="tw-project-metric-current"><strong>{metric.value.toLocaleString()}{metric.unit ? ` ${metric.unit}` : ""}</strong><span>Current value</span></div>
            {metric.description && <p>{metric.description}</p>}
            {progress !== null && <div className="tw-metric-target"><div><span>Target attainment</span><b>{progress}%</b></div><div className="tw-progress-track"><span style={{ width: `${progress}%` }}/></div><small>{metric.value.toLocaleString()}{metric.unit ? ` ${metric.unit}` : ""} of {metric.targetValue?.toLocaleString()}{metric.unit ? ` ${metric.unit}` : ""}</small></div>}
            {history.length > 1 && <div className="tw-metric-sparkline" aria-label={`${metric.name} history trend`}>{history.map((point) => <span key={point.id} title={`${point.value} · ${formatDate(point.recordedAt)}`} style={{ height: `${Math.max(12, Math.abs(point.value) / max * 100)}%` }}/>)}</div>}
            <div className="tw-project-metric-history-meta"><span>{history.length} readings</span><span>Updated {formatDate(metric.updatedAt)}</span></div>
            <div className="tw-project-metric-actions"><button type="button" className="tw-secondary-button" onClick={() => setLoggingMetric(metric)}>＋ Log value</button><button type="button" className="tw-record-edit" onClick={() => setEditingMetric(metric)}>Edit</button><button type="button" className="tw-remove-record" onClick={() => void persistData({ ...data, metrics: data.metrics.filter((item) => item.id !== metric.id) })} aria-label={`Remove metric ${metric.name}`}>×</button></div>
          </article>)}</div> : data.metrics.length ? <ProjectEmptyState title="No matching metrics" description="Try a different metric name." action="Clear search" onAction={() => setMetricSearch("")}/> : <ProjectEmptyState title="No project metrics yet" description="Create your first KPI to track a measurable outcome and build a timeline of progress." action="Add first metric" onAction={() => setShowMetricCreate(true)}/>}
        </div>}
        {activeTab === "team" && <div className="tw-project-generic-tab tw-project-module-page tw-project-team-page">
          <div className="tw-project-module-heading">
            <div><span className="tw-project-module-kicker">DELIVERY & OWNERSHIP</span><h2>Project Team</h2><p>Understand who owns the work, how much is in progress and where assignments are still missing.</p></div>
            <button type="button" className="tw-primary-button" onClick={() => setShowTeamCreate((value) => !value)} aria-expanded={showTeamCreate}>{showTeamCreate ? "Close composer" : "＋ Add member"}</button>
          </div>
          <div className="tw-project-insight-grid tw-project-team-summary">
            <div className="tw-project-insight-card"><span>TEAM MEMBERS</span><strong>{data.teamMembers.length}</strong><small>{teamLeadsCount} project lead{teamLeadsCount === 1 ? "" : "s"}</small></div>
            <div className="tw-project-insight-card"><span>OWNED TASKS</span><strong>{assignedProjectTaskCount}</strong><small>Of {projectTasks.length} active project tasks</small></div>
            <div className="tw-project-insight-card"><span>ACTIVE ASSIGNMENTS</span><strong>{activeTeamAssignments}</strong><small>Active task-to-member links</small></div>
            <div className="tw-project-insight-card"><span>WEEKLY CAPACITY</span><strong>{teamCapacityPercent === null ? "—" : `${teamCapacityPercent}%`}</strong><small>{capacityMembers.length ? `${capacityMembers.length} members with capacity set` : "Set weekly capacity on members"}</small><div className="tw-project-insight-track"><span style={{ width: `${Math.min(100, Math.max(0, teamCapacityPercent ?? 0))}%` }}/></div></div>
          </div>
          {showTeamCreate && <section className="tw-project-composer">
            <div className="tw-project-composer-heading"><div><strong>Add a project member</strong><small>Set a role and optional weekly capacity to make workload planning more useful.</small></div><button type="button" className="tw-record-edit" onClick={() => setShowTeamCreate(false)} aria-label="Close team composer">×</button></div>
            <form className="tw-project-create-inline tw-project-team-create" onSubmit={(event) => { void addTeamMember(event); }}>
              <input name="name" placeholder="Full name" aria-label="Full name" required/><input name="role" placeholder="Role" aria-label="Role"/><input name="email" type="email" placeholder="Email (optional)" aria-label="Email"/><input name="capacity" type="number" min="0" step="0.5" placeholder="Weekly capacity (hours)" aria-label="Weekly capacity"/><label className="tw-subtask-toggle"><input name="isLead" type="checkbox"/> Project lead</label><button className="tw-primary-button" type="submit" disabled={busy}>Add member</button>
            </form>
          </section>}
          <div className="tw-project-module-toolbar">
            <label className="tw-project-module-search"><span>⌕</span><input value={teamSearch} onChange={(event) => setTeamSearch(event.target.value)} placeholder="Search team members…" aria-label="Search team members"/></label>
            <span className="tw-project-module-result-count">{filteredTeamMemberRows.length} of {data.teamMembers.length} members</span>
          </div>
          {filteredTeamMemberRows.length ? <div className="tw-team-grid">{filteredTeamMemberRows.map(({ member, workload, activeTasks }) => <article className="tw-team-card tw-team-card-detailed" key={member.id}>
            <div className="tw-team-card-main"><span className="tw-team-avatar" style={{ background: member.color }}>{initials(member.name)}</span><div className="tw-team-member-identity"><strong>{member.name}</strong><p>{member.role || "Team member"}</p>{member.email && <small>{member.email}</small>}</div><div className="tw-team-member-badges">{member.isLead && <span className="is-lead">PROJECT LEAD</span>}<span>{workload.capacityMinutes === null ? "CAPACITY NOT SET" : `${workload.capacityPercent}% LOAD`}</span></div><div className="tw-team-member-actions"><button type="button" className="tw-record-edit" onClick={() => setEditingTeamMember(member)}>Edit</button><button type="button" className="tw-remove-record" onClick={() => void removeTeamMember(member)} title="Remove member and unassign their project tasks" aria-label={`Remove ${member.name}`}>×</button></div></div>
            <div className="tw-team-workload-stats"><div><strong>{workload.assignedCount}</strong><span>Assigned</span></div><div><strong>{workload.activeCount}</strong><span>Active</span></div><div><strong>{workload.completedCount}</strong><span>Complete</span></div><div><strong>{formatMinutes(workload.actualMinutes)}</strong><span>Tracked</span></div></div>
            <div className="tw-team-capacity"><div className="tw-team-capacity-head"><span>Estimated this week</span><b>{workload.capacityPercent === null ? "No capacity limit" : `${workload.capacityPercent}% of capacity`}</b></div>{workload.capacityMinutes !== null && <div className="tw-progress-track"><span style={{ width: `${Math.min(100, Math.max(0, workload.capacityPercent ?? 0))}%`, background: (workload.capacityPercent ?? 0) > 100 ? "var(--tw-red, #e47782)" : undefined }}/></div>}<small>{formatMinutes(workload.weeklyEstimatedMinutes)} scheduled{member.weeklyCapacityHours ? ` / ${member.weeklyCapacityHours}h capacity` : " · Add a weekly capacity in Edit"}</small></div>
            <div className="tw-team-assigned-tasks"><div className="tw-team-assigned-heading"><strong>Current work</strong><span>{activeTasks.length} active</span></div>{activeTasks.length ? activeTasks.slice(0, 3).map((task) => <button type="button" key={task.id} onClick={() => onSelectTask(task.id)}><span>{task.issueKey ?? "TASK"}</span>{task.title}</button>) : <small>No active tasks assigned.</small>}</div>
          </article>)}</div> : data.teamMembers.length ? <ProjectEmptyState title="No matching team members" description="Try another name, role or email." action="Clear search" onAction={() => setTeamSearch("")}/> : <ProjectEmptyState title="No project team yet" description="Add people to track ownership, workload, capacity and task execution." action="Add first member" onAction={() => setShowTeamCreate(true)}/>}
          {unassignedTeamTasks.length > 0 && <section className="tw-project-unassigned-panel"><div><strong>Unassigned work</strong><span>{unassignedTeamTasks.length} task{unassignedTeamTasks.length === 1 ? "" : "s"} without a project team owner</span></div><div className="tw-project-unassigned-list">{unassignedTeamTasks.slice(0, 5).map((task) => <button type="button" key={task.id} onClick={() => onSelectTask(task.id)}><span>{task.issueKey ?? "TASK"}</span>{task.title}</button>)}</div></section>}
        </div>}
        {activeTab === "notes" && <div className="tw-project-generic-tab">
          <div className="tw-project-tab-heading"><div><h2>Project Notes</h2><p>Keep project-specific context, decisions and meeting summaries close to the work.</p></div></div>
          <form className="tw-project-note-form" onSubmit={(event) => void addNote(event)}><input name="title" placeholder="Markdown note title"/><select name="category"><option>General</option><option>Decision</option><option>Meeting</option><option>Research</option><option>Reference</option><option>Risk</option></select><input name="tags" placeholder="Tags, comma separated"/><textarea name="content" placeholder="Start writing… The note will become a full Markdown file in your vault." rows={3}/><label className="tw-subtask-toggle"><input name="pinned" type="checkbox"/> Pin note to top</label><button className="tw-primary-button" type="submit" disabled={busy}>＋ Create Markdown note</button></form>
          <div className="tw-pd-section-toolbar"><input value={noteSearch} onChange={(event) => setNoteSearch(event.target.value)} placeholder="Search project notes…"/><select value={noteCategoryFilter} onChange={(event) => setNoteCategoryFilter(event.target.value)}><option value="all">All categories</option>{Array.from(new Set(notes.map((note) => note.category))).sort().map((category) => <option key={category} value={category}>{category}</option>)}</select><span>{noteRows.length} of {notes.length} notes · Pinned first</span></div>
          {noteRows.length ? <div className="tw-project-notes-grid">{noteRows.map((note) => <div className={`tw-project-note-card ${note.pinned ? "is-pinned" : ""}`} key={note.id}><div className="tw-project-note-head"><div><strong>{note.title}</strong><small>{note.category}</small></div><small>{formatDate(note.updatedAt)}</small></div><p className="tw-project-note-preview">{note.content.trim() || "This Markdown file is empty. Open it to start writing."}</p>{note.tags.length > 0 && <div className="tw-project-note-tags">{note.tags.slice(0, 4).map((tag) => <span key={tag}>#{tag}</span>)}</div>}{note.relatedTaskIds.filter((id) => projectTasks.some((task) => task.id === id)).length > 0 && <div className="tw-project-note-links">{note.relatedTaskIds.map((id) => projectTasks.find((task) => task.id === id)).filter((task): task is Task => Boolean(task)).slice(0, 3).map((task) => <button type="button" key={task.id} onClick={() => onSelectTask(task.id)}>↗ {task.issueKey ? `${task.issueKey} · ` : ""}{task.title}</button>)}</div>}<div className="tw-project-note-path">{note.filePath || "Pending Markdown conversion · legacy note safely retained"}</div><div className="tw-project-note-footer"><button className="tw-text-button" onClick={() => void toggleNotePinned(note)}>{note.pinned ? "★ Unpin" : "☆ Pin"}</button><button className="tw-text-button" onClick={() => void openProjectNote(note)}>{note.filePath ? "Open in Obsidian" : "Convert & open"}</button><button className="tw-text-button" onClick={() => setEditingNote(note)}>Details</button><button className="tw-text-button is-danger" onClick={() => void removeNote(note)}>Move to trash</button></div></div>)}</div> : <ProjectEmptyState title={notes.length ? "No matching notes" : "No project notes"} description="Create a Markdown document that stays linked to this project." action="Create your first note above" onAction={() => document.querySelector<HTMLInputElement>(".tw-project-note-form input")?.focus()} />}
        </div>}
      </>}
    </section>

    {showTaskCreate && <ProjectModal title="Create project task" eyebrow="PROJECT TASK" onClose={() => setShowTaskCreate(false)}><form onSubmit={(event) => void saveProjectTask(event)}><FormLabel label="Task title"><input name="title" required autoFocus placeholder="What needs to get done?"/></FormLabel><FormLabel label="Description"><textarea name="description" rows={3} placeholder="Add context or details…"/></FormLabel><div className="tw-modal-grid"><FormLabel label="Task type"><select name="taskTypeId" defaultValue="builtin-task">{taskTypeOptions.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></FormLabel><FormLabel label="Priority"><select name="priority" defaultValue="1">{priorities.map((priority) => <option key={priority.level} value={priority.level}>{priority.label}</option>)}</select></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Start date"><input name="startAt" type="date"/></FormLabel><FormLabel label="Due date"><input name="dueAt" type="date"/></FormLabel></div><TeamAssigneePicker members={data.teamMembers} selectedIds={[]} name="assigneeIds"/><ModalActions onCancel={() => setShowTaskCreate(false)} submit="Create task"/></form></ProjectModal>}
    {editingProjectTask && <ProjectModal title="Edit project task" eyebrow="TASK DETAILS" onClose={() => setEditingProjectTask(null)}><form onSubmit={(event) => void saveEditedProjectTask(event)}><FormLabel label="Task title"><input name="title" required defaultValue={editingProjectTask.title} autoFocus/></FormLabel><FormLabel label="Description"><textarea name="description" rows={3} defaultValue={editingProjectTask.description}/></FormLabel><div className="tw-modal-grid"><FormLabel label="Task type"><select name="taskTypeId" defaultValue={editingProjectTask.taskTypeId ?? "builtin-task"}>{taskTypeOptions.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></FormLabel><FormLabel label="Priority"><select name="priority" defaultValue={String(editingProjectTask.priority)}>{priorities.map((priority) => <option key={priority.level} value={priority.level}>{priority.label}</option>)}</select></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Start date"><input name="startAt" type="date" defaultValue={toDateInput(editingProjectTask.startAt)}/></FormLabel><FormLabel label="Due date"><input name="dueAt" type="date" defaultValue={toDateInput(editingProjectTask.dueAt)}/></FormLabel></div><TeamAssigneePicker members={data.teamMembers} selectedIds={editingProjectTask.assigneeIds ?? []} name="assigneeIds"/><ModalActions onCancel={() => setEditingProjectTask(null)} submit="Save task"/></form></ProjectModal>}
    {showTaskTypeManager && <ProjectModal title="Task types" eyebrow="PROJECT CONFIGURATION" onClose={() => { setShowTaskTypeManager(false); setEditingTaskType(null); }}>
      <p className="tw-modal-description">Classify project work with labels such as Brief, Deliverable, Bug or Research. Built-in types are always available.</p>
      <div className="tw-task-type-list">{taskTypeOptions.map((type) => <div className="tw-task-type-manager-row" key={type.id}><span className="tw-task-type-chip" style={{ color: type.color, borderColor: `${type.color}55`, background: `${type.color}16` }}>{type.name}</span>{type.id.startsWith("builtin-") ? <small>Built-in</small> : <><button type="button" className="tw-record-edit" onClick={() => setEditingTaskType(type as ProjectTaskType)}>Edit</button><button type="button" className="tw-remove-record" onClick={() => void deleteTaskType(type as ProjectTaskType)} title="Delete type">×</button></>}</div>)}</div>
      {editingTaskType ? <form onSubmit={(event) => void saveEditedTaskType(event)}><FormLabel label="Type name"><input name="name" required defaultValue={editingTaskType.name} autoFocus/></FormLabel><FormLabel label="Color"><input name="color" type="color" defaultValue={editingTaskType.color}/></FormLabel><ModalActions onCancel={() => setEditingTaskType(null)} submit="Save type"/></form> : <form onSubmit={(event) => void addTaskType(event)}><FormLabel label="New task type"><input name="name" required placeholder="e.g. Campaign" maxLength={40}/></FormLabel><FormLabel label="Color"><input name="color" type="color" defaultValue="#827aff"/></FormLabel><ModalActions onCancel={() => setShowTaskTypeManager(false)} submit="Add type"/></form>}
    </ProjectModal>}
    {showLinkTasks && <ProjectModal title="Link existing tasks" eyebrow="CONNECT WORK" onClose={() => setShowLinkTasks(false)}><p className="tw-modal-description">Choose tasks that are not currently assigned to another project. Their original records and history are preserved.</p><div className="tw-link-task-list">{tasks.filter((task) => task.projectId === null && task.archivedAt === null).map((task) => <button key={task.id} onClick={() => void linkTask(task)}><span><strong>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</strong><small>{task.description || "No description"}</small></span><b>Link ↗</b></button>)}{tasks.every((task) => task.projectId !== null || task.archivedAt !== null) && <div className="tw-muted-small">There are no unassigned tasks available to link.</div>}</div></ProjectModal>}
    {showGoalCreate && <ProjectModal title="Add project goal" eyebrow="OUTCOME" onClose={() => setShowGoalCreate(false)}><form onSubmit={(event) => void createGoal(event)}><FormLabel label="Goal title"><input name="title" required autoFocus placeholder="e.g. Reach 1,000 customers"/></FormLabel><FormLabel label="Description"><textarea name="description" rows={2}/></FormLabel><ProjectKeyResultEditor initialResults={[]}/><div className="tw-modal-grid"><FormLabel label="Current value"><input name="current" type="number" step="any" placeholder="0"/></FormLabel><FormLabel label="Target value"><input name="target" type="number" step="any" placeholder="100"/></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Unit"><input name="unit" placeholder="customers, %, USD…"/></FormLabel><FormLabel label="Target date"><input name="dueAt" type="date"/></FormLabel></div><FormLabel label="Owner"><select name="ownerMemberId"><option value="">Unassigned</option>{data.teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></FormLabel><ProjectTaskLinkPicker tasks={projectTasks} name="linkedTaskIds" selectedIds={[]}/><ModalActions onCancel={() => setShowGoalCreate(false)} submit="Create goal"/></form></ProjectModal>}
    {showMilestoneCreate && <ProjectModal title="Create milestone" eyebrow="PROJECT DELIVERY PLAN" onClose={() => setShowMilestoneCreate(false)}><form onSubmit={(event) => void createMilestone(event)}><FormLabel label="Milestone title"><input name="title" required autoFocus placeholder="e.g. First concept approved"/></FormLabel><FormLabel label="Description"><textarea name="description" rows={3} placeholder="Define what will be delivered or accepted at this checkpoint."/></FormLabel><div className="tw-modal-grid"><FormLabel label="Start date"><input name="startAt" type="date"/></FormLabel><FormLabel label="Target date"><input name="dueAt" type="date"/></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Status"><select name="status" defaultValue="pending"><option value="pending">Pending</option><option value="in-progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></FormLabel><FormLabel label="Priority"><select name="priority" defaultValue="normal"><option value="critical">Critical</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Progress source"><select name="progressMode" defaultValue="tasks"><option value="tasks">Linked task completion</option><option value="manual">Manual progress</option></select></FormLabel><FormLabel label="Manual progress (%)"><input name="progress" type="number" min="0" max="100" step="5" defaultValue="0"/></FormLabel></div><FormLabel label="Owner"><select name="ownerMemberId"><option value="">Unassigned</option>{data.teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></FormLabel><ProjectTaskLinkPicker tasks={projectTasks} name="linkedTaskIds" selectedIds={[]}/><ProjectMilestoneDependencyPicker milestones={data.milestones} name="dependsOnMilestoneIds" selectedIds={[]}/><p className="tw-modal-description">When progress source is linked tasks, completion is calculated automatically from the selected tasks. Manual progress is used when no linked tasks are available or manual mode is selected.</p><ModalActions onCancel={() => setShowMilestoneCreate(false)} submit="Create milestone"/></form></ProjectModal>}
    {showCrmCreate && <ProjectModal title="Add CRM record" eyebrow="RELATIONSHIP" onClose={() => setShowCrmCreate(false)}><form onSubmit={(event) => void createCrmRecord(event)}><FormLabel label="Record type"><select name="type" defaultValue={crmCreateDefaultType}><option value="company">Company</option><option value="contact">Contact</option></select></FormLabel><FormLabel label="Name"><input name="name" required autoFocus placeholder="Company or contact name"/></FormLabel><div className="tw-modal-grid"><FormLabel label="Email"><input name="email" type="email"/></FormLabel><FormLabel label="Phone"><input name="phone" type="tel"/></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Role"><input name="role" placeholder="Role / position"/></FormLabel><FormLabel label="Company"><select name="companyId"><option value="">No linked company</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></FormLabel></div><FormLabel label="Company name (legacy / external)"><input name="companyName" placeholder="Optional company name"/></FormLabel><div className="tw-modal-grid"><FormLabel label="Lifecycle stage"><select name="lifecycleStage" defaultValue="lead"><option value="lead">Lead</option><option value="prospect">Prospect</option><option value="customer">Customer</option><option value="partner">Partner</option><option value="inactive">Inactive</option></select></FormLabel><FormLabel label="Relationship owner"><select name="ownerMemberId"><option value="">Unassigned</option>{data.teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></FormLabel></div><FormLabel label="Next follow-up"><input name="nextFollowUpAt" type="date"/></FormLabel><FormLabel label="Website"><input name="website" type="url" placeholder="https://"/></FormLabel><FormLabel label="Notes"><textarea name="notes" rows={2}/></FormLabel><ModalActions onCancel={() => setShowCrmCreate(false)} submit="Add CRM record"/></form></ProjectModal>}
    {showCrmActivity && <ProjectModal title="Log CRM activity" eyebrow="INTERACTION" onClose={() => setShowCrmActivity(false)}><form onSubmit={(event) => void createCrmActivity(event)}><FormLabel label="Activity type"><select name="type"><option value="call">Call</option><option value="meeting">Meeting</option><option value="email">Email</option><option value="note">Note</option><option value="task">Task</option></select></FormLabel><FormLabel label="Title"><input name="title" required autoFocus placeholder="What happened?"/></FormLabel><FormLabel label="Related record"><select name="recordId"><option value="">No linked record</option>{data.crmRecords.map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}</select></FormLabel><FormLabel label="Description"><textarea name="description" rows={3}/></FormLabel><FormLabel label="Date"><input type="date" name="occurredAt" defaultValue={toDateInput(Date.now())}/></FormLabel><ModalActions onCancel={() => setShowCrmActivity(false)} submit="Log activity"/></form></ProjectModal>}
    {editingGoal && <ProjectModal title="Edit project goal" eyebrow="OUTCOME" onClose={() => setEditingGoal(null)}><form onSubmit={(event) => void saveEditedGoal(event)}><FormLabel label="Goal title"><input name="title" required defaultValue={editingGoal.title} autoFocus/></FormLabel><FormLabel label="Description"><textarea name="description" rows={2} defaultValue={editingGoal.description}/></FormLabel><ProjectKeyResultEditor initialResults={editingGoal.keyResults ?? []}/><div className="tw-modal-grid"><FormLabel label="Current value"><input name="current" type="number" step="any" defaultValue={editingGoal.currentValue ?? ""}/></FormLabel><FormLabel label="Target value"><input name="target" type="number" step="any" defaultValue={editingGoal.targetValue ?? ""}/></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Unit"><input name="unit" defaultValue={editingGoal.unit}/></FormLabel><FormLabel label="Target date"><input name="dueAt" type="date" defaultValue={toDateInput(editingGoal.dueAt)}/></FormLabel></div><FormLabel label="Status"><select name="status" defaultValue={editingGoal.status}><option value="active">Active</option><option value="on-hold">On hold</option><option value="completed">Completed</option></select></FormLabel><FormLabel label="Owner"><select name="ownerMemberId" defaultValue={editingGoal.ownerMemberId ?? ""}><option value="">Unassigned</option>{data.teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></FormLabel><ProjectTaskLinkPicker tasks={projectTasks} name="linkedTaskIds" selectedIds={editingGoal.linkedTaskIds ?? []}/><ModalActions onCancel={() => setEditingGoal(null)} submit="Save goal"/></form></ProjectModal>}
    {editingMilestone && <ProjectModal title="Edit milestone" eyebrow="PROJECT DELIVERY PLAN" onClose={() => setEditingMilestone(null)}><form onSubmit={(event) => void saveEditedMilestone(event)}><FormLabel label="Milestone title"><input name="title" required defaultValue={editingMilestone.title} autoFocus/></FormLabel><FormLabel label="Description"><textarea name="description" rows={3} defaultValue={editingMilestone.description} placeholder="Define what will be delivered or accepted at this checkpoint."/></FormLabel><div className="tw-modal-grid"><FormLabel label="Start date"><input name="startAt" type="date" defaultValue={toDateInput(editingMilestone.startAt ?? null)}/></FormLabel><FormLabel label="Target date"><input name="dueAt" type="date" defaultValue={toDateInput(editingMilestone.dueAt)}/></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Status"><select name="status" defaultValue={editingMilestone.status ?? "pending"}><option value="pending">Pending</option><option value="in-progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></FormLabel><FormLabel label="Priority"><select name="priority" defaultValue={editingMilestone.priority ?? "normal"}><option value="critical">Critical</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Progress source"><select name="progressMode" defaultValue={editingMilestone.progressMode ?? ((editingMilestone.linkedTaskIds ?? []).length ? "tasks" : "manual")}><option value="tasks">Linked task completion</option><option value="manual">Manual progress</option></select></FormLabel><FormLabel label="Manual progress (%)"><input name="progress" type="number" min="0" max="100" step="5" defaultValue={editingMilestone.progress ?? 0}/></FormLabel></div><FormLabel label="Owner"><select name="ownerMemberId" defaultValue={editingMilestone.ownerMemberId ?? ""}><option value="">Unassigned</option>{data.teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></FormLabel><ProjectTaskLinkPicker tasks={projectTasks} name="linkedTaskIds" selectedIds={editingMilestone.linkedTaskIds ?? []}/><ProjectMilestoneDependencyPicker milestones={data.milestones} name="dependsOnMilestoneIds" selectedIds={editingMilestone.dependsOnMilestoneIds ?? []} excludeId={editingMilestone.id}/><p className="tw-modal-description">A milestone cannot be completed until all prerequisite milestones are complete. Linked-task progress updates automatically when those task statuses change.</p><ModalActions onCancel={() => setEditingMilestone(null)} submit="Save milestone"/></form></ProjectModal>}
    {editingCrmRecord && <ProjectModal title="Edit CRM record" eyebrow="RELATIONSHIP" onClose={() => setEditingCrmRecord(null)}><form onSubmit={(event) => void saveEditedCrmRecord(event)}><FormLabel label="Record type"><select name="type" defaultValue={editingCrmRecord.type}><option value="company">Company</option><option value="contact">Contact</option></select></FormLabel><FormLabel label="Name"><input name="name" required defaultValue={editingCrmRecord.name} autoFocus/></FormLabel><div className="tw-modal-grid"><FormLabel label="Email"><input name="email" type="email" defaultValue={editingCrmRecord.email}/></FormLabel><FormLabel label="Phone"><input name="phone" type="tel" defaultValue={editingCrmRecord.phone ?? ""}/></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Role"><input name="role" defaultValue={editingCrmRecord.role}/></FormLabel><FormLabel label="Company"><select name="companyId" defaultValue={editingCrmRecord.companyId ?? ""} disabled={editingCrmRecord.type === "company"}><option value="">No linked company</option>{companies.filter((company) => company.id !== editingCrmRecord.id).map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></FormLabel></div><FormLabel label="Company name (legacy / external)"><input name="companyName" defaultValue={editingCrmRecord.companyName}/></FormLabel><div className="tw-modal-grid"><FormLabel label="Lifecycle stage"><select name="lifecycleStage" defaultValue={editingCrmRecord.lifecycleStage ?? "lead"}><option value="lead">Lead</option><option value="prospect">Prospect</option><option value="customer">Customer</option><option value="partner">Partner</option><option value="inactive">Inactive</option></select></FormLabel><FormLabel label="Relationship owner"><select name="ownerMemberId" defaultValue={editingCrmRecord.ownerMemberId ?? ""}><option value="">Unassigned</option>{data.teamMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></FormLabel></div><FormLabel label="Next follow-up"><input name="nextFollowUpAt" type="date" defaultValue={toDateInput(editingCrmRecord.nextFollowUpAt ?? null)}/></FormLabel><FormLabel label="Website"><input name="website" type="url" defaultValue={editingCrmRecord.website}/></FormLabel><FormLabel label="Notes"><textarea name="notes" rows={3} defaultValue={editingCrmRecord.notes}/></FormLabel><ModalActions onCancel={() => setEditingCrmRecord(null)} submit="Save record"/></form></ProjectModal>}
    {editingCrmActivity && <ProjectModal title="Edit CRM activity" eyebrow="INTERACTION" onClose={() => setEditingCrmActivity(null)}><form onSubmit={(event) => void saveEditedCrmActivity(event)}><FormLabel label="Activity type"><select name="type" defaultValue={editingCrmActivity.type}><option value="call">Call</option><option value="meeting">Meeting</option><option value="email">Email</option><option value="note">Note</option><option value="task">Task</option></select></FormLabel><FormLabel label="Title"><input name="title" required defaultValue={editingCrmActivity.title} autoFocus/></FormLabel><FormLabel label="Related record"><select name="recordId" defaultValue={editingCrmActivity.recordId ?? ""}><option value="">No linked record</option>{data.crmRecords.map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}</select></FormLabel><FormLabel label="Description"><textarea name="description" rows={3} defaultValue={editingCrmActivity.description}/></FormLabel><FormLabel label="Date"><input name="occurredAt" type="date" defaultValue={toDateInput(editingCrmActivity.occurredAt)}/></FormLabel><ModalActions onCancel={() => setEditingCrmActivity(null)} submit="Save activity"/></form></ProjectModal>}
    {editingField && <ProjectModal title="Edit project field" eyebrow="CUSTOM PROPERTY" onClose={() => setEditingField(null)}><form onSubmit={(event) => void saveEditedField(event)}><FormLabel label="Field name"><input name="name" required defaultValue={editingField.name} autoFocus/></FormLabel><FormLabel label="Field type"><select name="type" defaultValue={editingField.type}><option value="text">Text</option><option value="number">Number</option><option value="currency">Currency</option><option value="date">Date</option><option value="checkbox">Checkbox</option><option value="url">URL</option><option value="email">Email</option><option value="phone">Phone</option><option value="select">Select</option><option value="multi-select">Multi-select</option><option value="rating">Rating</option></select></FormLabel><FormLabel label="Options (comma separated)"><input name="options" defaultValue={(editingField.options ?? []).join(", ")}/></FormLabel><FormLabel label="Description"><input name="description" defaultValue={editingField.description ?? ""}/></FormLabel><label className="tw-subtask-toggle"><input name="required" type="checkbox" defaultChecked={Boolean(editingField.required)}/> Required field</label><p className="tw-modal-description">Changing the type keeps the field key and existing value. Review the value after changing its type.</p><ModalActions onCancel={() => setEditingField(null)} submit="Save field"/></form></ProjectModal>}
    {editingMetric && <ProjectModal title="Edit metric" eyebrow="PROJECT KPI" onClose={() => setEditingMetric(null)}><form onSubmit={(event) => void saveEditedMetric(event)}><FormLabel label="Metric name"><input name="name" required defaultValue={editingMetric.name} autoFocus/></FormLabel><div className="tw-modal-grid"><FormLabel label="Value"><input name="value" type="number" step="any" required defaultValue={editingMetric.value}/></FormLabel><FormLabel label="Target"><input name="target" type="number" step="any" defaultValue={editingMetric.targetValue ?? ""}/></FormLabel></div><FormLabel label="Unit"><input name="unit" defaultValue={editingMetric.unit}/></FormLabel><FormLabel label="Description"><textarea name="description" rows={3} defaultValue={editingMetric.description}/></FormLabel><ModalActions onCancel={() => setEditingMetric(null)} submit="Save metric"/></form></ProjectModal>}
    {loggingMetric && <ProjectModal title={`Log value · ${loggingMetric.name}`} eyebrow="METRIC HISTORY" onClose={() => setLoggingMetric(null)}><form onSubmit={(event) => void saveMetricHistory(event)}><FormLabel label="New value"><input name="value" type="number" step="any" required autoFocus defaultValue={loggingMetric.value}/></FormLabel><FormLabel label="Recorded date"><input name="recordedAt" type="date" defaultValue={toDateInput(Date.now())}/></FormLabel><FormLabel label="Note"><textarea name="note" rows={2} placeholder="What changed?"/></FormLabel><ModalActions onCancel={() => setLoggingMetric(null)} submit="Record value"/></form></ProjectModal>}
    {editingTeamMember && <ProjectModal title="Edit team member" eyebrow="PROJECT TEAM" onClose={() => setEditingTeamMember(null)}><form onSubmit={(event) => void saveEditedTeamMember(event)}><FormLabel label="Full name"><input name="name" required defaultValue={editingTeamMember.name} autoFocus/></FormLabel><FormLabel label="Role"><input name="role" defaultValue={editingTeamMember.role}/></FormLabel><FormLabel label="Email"><input name="email" type="email" defaultValue={editingTeamMember.email}/></FormLabel><FormLabel label="Weekly capacity (hours)"><input name="capacity" type="number" min="0" step="0.5" defaultValue={editingTeamMember.weeklyCapacityHours ?? ""}/></FormLabel><label className="tw-subtask-toggle"><input name="isLead" type="checkbox" defaultChecked={editingTeamMember.isLead}/> Project lead</label><ModalActions onCancel={() => setEditingTeamMember(null)} submit="Save member"/></form></ProjectModal>}
    {editingNote && <ProjectModal title="Edit note details" eyebrow="MARKDOWN DOCUMENT" onClose={() => setEditingNote(null)}><form onSubmit={(event) => void saveEditedNote(event)}><FormLabel label="File name"><input name="title" defaultValue={editingNote.title} autoFocus/></FormLabel><FormLabel label="Category"><select name="category" defaultValue={editingNote.category}><option>General</option><option>Decision</option><option>Meeting</option><option>Research</option><option>Reference</option><option>Risk</option></select></FormLabel><FormLabel label="Tags (comma separated)"><input name="tags" defaultValue={editingNote.tags.join(", ")}/></FormLabel><ProjectTaskLinkPicker tasks={projectTasks} name="relatedTaskIds" selectedIds={editingNote.relatedTaskIds}/><label className="tw-subtask-toggle"><input name="pinned" type="checkbox" defaultChecked={editingNote.pinned}/> Pin note to top</label><p className="tw-modal-description">The document body is edited directly in Obsidian. Renaming here also renames its Markdown file.</p><ModalActions onCancel={() => setEditingNote(null)} submit="Save details"/></form></ProjectModal>}
    {showProjectEdit && <ProjectEditModal project={project} projectService={projectService} onClose={() => setShowProjectEdit(false)} onSaved={onRefresh}/>}
  </div>;
}

function ProjectMetricCard({ icon, label, value, caption, tone }: { icon: string; label: string; value: string; caption: string; tone: string }) {
  return <div className={`tw-pd-stat tone-${tone}`}><div className="tw-pd-stat-icon">{icon}</div><span className="tw-pd-stat-label">{label}</span><strong>{value}</strong><small>{caption}</small></div>;
}

function ProjectOverviewTab({ project, tasks, data, notes, taskProgress, overallProgress, statuses, onSelectTask, onSelectTab, onQuickAction }: {
  project: Project; tasks: Task[]; data: ProjectWorkspaceData; notes: VaultNote[]; taskProgress: number; overallProgress: number; statuses: TaskStatusDefinition[];
  onSelectTask: (id: string) => void; onSelectTab: (tab: TabId) => void; onQuickAction: (action: "task" | "goal" | "milestone" | "crm" | "activity" | "note") => void;
}) {
  const now = Date.now();
  const taskHealth = getProjectTaskHealth(tasks, statuses, now);
  const statusBreakdown = getTaskStatusBreakdown(tasks, statuses);
  const delivery = getProjectDeliverySignals({ project, tasks, statuses, milestones: data.milestones, goals: data.goals, members: data.teamMembers, now });
  const completedGoals = data.goals.filter((goal) => goal.status === "completed").length;
  const activeGoals = data.goals.filter((goal) => goal.status === "active").sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
  const visibleGoals = activeGoals.slice(0, 3);
  const visibleMilestones = [...data.milestones]
    .filter((item) => item.status !== "completed" && item.status !== "cancelled")
    .sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))
    .slice(0, 4);
  const overdueMilestones = data.milestones.filter((item) => getMilestoneTiming(item, now) === "overdue").length;
  const recentTasks = [...tasks].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  const latestActivities = [...data.crmActivities].sort((a, b) => b.occurredAt - a.occurredAt).slice(0, 4);
  const recentNotes = [...notes].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt - a.updatedAt).slice(0, 3);
  const workloadRows = data.teamMembers.map((member) => ({ member, workload: getMemberWorkload(member, tasks, statuses, now) }))
    .sort((a, b) => (b.workload.capacityPercent ?? -1) - (a.workload.capacityPercent ?? -1)).slice(0, 4);
  const followUps = [...data.crmRecords].filter((record) => record.nextFollowUpAt != null)
    .sort((a, b) => (a.nextFollowUpAt ?? Infinity) - (b.nextFollowUpAt ?? Infinity)).slice(0, 4);
  const crmPipeline = getCrmPipelineSummary(data.crmRecords, now);
  const daysRemaining = project.dueAt === null ? null : getCalendarDayDifference(project.dueAt, now);
  const signalDestination = (id: string): TabId => id.includes("milestone") || id === "project-deadline" ? "milestones" : id === "at-risk-goals" ? "goals" : "tasks";
  const projectPriority = titleCase(project.priority);
  const healthLabel = titleCase(project.health.replace(/-/g, " "));
  const timelineLabel = daysRemaining === null ? "No deadline set" : daysRemaining < 0 ? `${Math.abs(daysRemaining)} days overdue` : daysRemaining === 0 ? "Due today" : `${daysRemaining} days remaining`;
  const healthTone = delivery.signals.some((item) => item.tone === "danger") ? "danger" : delivery.signals.some((item) => item.tone === "warning") ? "warning" : "clear";

  return <div className="tw-pd-overview tw-pd-overview-v2 tw-pd-command-overview">
    <section className="tw-pd-command-hero">
      <div className="tw-pd-command-hero-copy">
        <span className="tw-pd-command-eyebrow">ACHERNUS <i/> PROJECT INTELLIGENCE</span>
        <h2>Project command center</h2>
        <p>{project.description || "One operational picture of progress, delivery risks and the work that moves this project forward."}</p>
        <div className="tw-pd-command-tags">
          <span className={`is-health-${project.health}`}><i/>{healthLabel}</span>
          <span>STATUS · {titleCase(project.status)}</span>
          <span>PRIORITY · {projectPriority}</span>
          <span className={`is-deadline ${daysRemaining !== null && daysRemaining < 0 ? "is-overdue" : ""}`}>{timelineLabel}</span>
        </div>
      </div>
      <div className="tw-pd-command-ring-wrap" role="progressbar" aria-label="Overall project progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={overallProgress}>
        <svg className="tw-pd-command-ring" viewBox="0 0 116 116" aria-hidden="true">
          <circle className="tw-pd-command-ring-track" cx="58" cy="58" r="46" pathLength={100}/>
          <circle className="tw-pd-command-ring-fill" cx="58" cy="58" r="46" pathLength={100} style={{ strokeDasharray: `${overallProgress} 100` }}/>
        </svg>
        <div className="tw-pd-command-ring-copy"><strong>{overallProgress}%</strong><span>OVERALL</span></div>
      </div>
    </section>

    <div className="tw-pd-command-kpis">
      <div className="tw-pd-command-kpi"><span className="is-violet">▦</span><small>WORK ITEMS</small><strong>{tasks.length}</strong><em>{taskHealth.active} active</em></div>
      <div className="tw-pd-command-kpi"><span className="is-green">✓</span><small>COMPLETED</small><strong>{taskHealth.completed}</strong><em>{taskProgress}% task completion</em></div>
      <div className="tw-pd-command-kpi"><span className={taskHealth.overdue ? "is-red" : "is-blue"}>◷</span><small>OVERDUE</small><strong>{taskHealth.overdue + overdueMilestones}</strong><em>{taskHealth.overdue} tasks · {overdueMilestones} milestones</em></div>
      <div className="tw-pd-command-kpi"><span className="is-amber">◎</span><small>OBJECTIVES</small><strong>{completedGoals}<i> / {data.goals.length}</i></strong><em>{activeGoals.length} active goals</em></div>
      <div className="tw-pd-command-kpi"><span className="is-cyan">♙</span><small>TEAM</small><strong>{data.teamMembers.length}</strong><em>{taskHealth.unassigned} tasks unassigned</em></div>
      <div className="tw-pd-command-kpi"><span className="is-pink">◇</span><small>RELATIONSHIPS</small><strong>{data.crmRecords.length}</strong><em>{crmPipeline.totalFollowUps} follow-ups scheduled</em></div>
    </div>

    <div className="tw-pd-command-grid">
      <main className="tw-pd-command-main">
        <section className="tw-panel tw-pd-command-delivery">
          <header className="tw-pd-command-section-head">
            <div><span className="tw-pd-section-kicker">EXECUTION OVERVIEW</span><h3>Delivery pulse</h3><p>How the project's work is distributed right now.</p></div>
            <span className={`tw-pd-command-health is-${healthTone}`}>{healthTone === "clear" ? "STABLE" : healthTone === "danger" ? "ATTENTION REQUIRED" : "NEEDS REVIEW"}</span>
          </header>
          <div className="tw-pd-command-progress-row">
            <div><span>Task completion</span><strong>{taskProgress}%</strong></div>
            <div className="tw-pd-command-progress-track"><span style={{ width: `${taskProgress}%` }}/></div>
            <div className="tw-pd-command-progress-foot"><span>{taskHealth.completed} completed</span><span>{taskHealth.active} active</span><span>{taskHealth.cancelled} cancelled</span></div>
          </div>
          <div className="tw-pd-command-status-area">
            <div className="tw-pd-status-stack" role="img" aria-label="Task status distribution">{statusBreakdown.length ? statusBreakdown.map((item) => <span key={item.id} title={`${item.label}: ${item.count}`} style={{ width: `${item.percent}%`, background: item.color }}/>) : <i/>}</div>
            {statusBreakdown.length ? <div className="tw-pd-command-status-legend">{statusBreakdown.map((item) => <span key={item.id}><i style={{ background: item.color }}/><b>{item.count}</b>{item.label}</span>)}</div> : <div className="tw-muted-small">Create project tasks to build the execution map.</div>}
          </div>
          <div className="tw-pd-command-health-strip">
            <div><strong>{taskHealth.overdue}</strong><span>Overdue tasks</span></div>
            <div><strong>{taskHealth.unassigned}</strong><span>Unassigned</span></div>
            <div><strong>{delivery.blockedMilestones}</strong><span>Blocked milestones</span></div>
            <button type="button" className="tw-text-button" onClick={() => onSelectTab("tasks")}>Open task manager ↗</button>
          </div>
        </section>

        <section className="tw-panel tw-pd-command-signals">
          <header className="tw-pd-command-section-head">
            <div><span className="tw-pd-section-kicker">RISK & MOMENTUM</span><h3>Delivery intelligence</h3><p>Signals that deserve attention before they become blockers.</p></div>
            <span className={`tw-pd-command-health is-${healthTone}`}>{delivery.signals[0]?.id === "all-clear" ? "ALL CLEAR" : `${delivery.signals.length} SIGNALS`}</span>
          </header>
          <div className="tw-pd-command-signal-list">
            {delivery.signals.map((signal) => <article className={`tw-pd-command-signal is-${signal.tone}`} key={signal.id}>
              <span className="tw-pd-command-signal-icon">{signal.tone === "danger" ? "!" : signal.tone === "warning" ? "↗" : "✓"}</span>
              <div><strong>{signal.title}</strong><small>{signal.detail}</small></div>
              {signal.id !== "all-clear" && <button type="button" className="tw-text-button" onClick={() => onSelectTab(signalDestination(signal.id))}>Review ↗</button>}
            </article>)}
          </div>
        </section>

        <section className="tw-panel tw-pd-command-roadmap">
          <header className="tw-pd-command-section-head">
            <div><span className="tw-pd-section-kicker">MILESTONE TRACKING</span><h3>Roadmap & checkpoints</h3><p>{overdueMilestones ? `${overdueMilestones} overdue checkpoint(s) need attention.` : "The next outcomes on the project timeline."}</p></div>
            <button type="button" className="tw-text-button" onClick={() => onSelectTab("milestones")}>Open roadmap ↗</button>
          </header>
          {visibleMilestones.length ? <div className="tw-pd-command-roadmap-list">{visibleMilestones.map((item) => {
            const timing = getMilestoneTiming(item, now);
            const progress = getMilestoneProgress(item, tasks.filter((task) => (item.linkedTaskIds ?? []).includes(task.id)), statuses);
            return <article className={`tw-pd-command-milestone is-${timing}`} key={item.id}>
              <span className="tw-pd-command-milestone-node"/>
              <div className="tw-pd-command-milestone-copy"><div><strong>{item.title}</strong><span>{item.dueAt ? formatDate(item.dueAt) : "No target date"}</span></div><small>{progress.label}</small><div className="tw-pd-command-milestone-track"><span style={{ width: `${progress.percent}%` }}/></div></div>
              <span className="tw-pd-command-milestone-state">{timing === "overdue" ? "OVERDUE" : timing === "due-today" ? "TODAY" : timing === "due-soon" ? "DUE SOON" : timing === "unscheduled" ? "UNSCHEDULED" : titleCase(item.status)}</span>
            </article>;
          })}</div> : <div className="tw-pd-command-empty">No open milestones. Add a checkpoint to make the roadmap actionable.</div>}
        </section>

        <section className="tw-panel tw-pd-command-tasks">
          <header className="tw-pd-command-section-head">
            <div><span className="tw-pd-section-kicker">RECENT EXECUTION</span><h3>Latest work</h3><p>Recently updated tasks, ready to reopen in context.</p></div>
            <button type="button" className="tw-text-button" onClick={() => onSelectTab("tasks")}>All tasks ↗</button>
          </header>
          {recentTasks.length ? <div className="tw-pd-command-task-list">{recentTasks.map((task) => <button type="button" key={task.id} onClick={() => onSelectTask(task.id)}>
            <span className="tw-pd-command-task-mark">{task.issueKey ? task.issueKey : "TASK"}</span>
            <span className="tw-pd-command-task-copy"><strong>{task.title}</strong><small>{statuses.find((item) => item.id === task.status)?.label ?? task.status}{task.dueAt ? ` · Due ${formatDate(task.dueAt)}` : ""}</small></span>
            <span className={`tw-pd-command-task-status ${statuses.find((item) => item.id === task.status)?.isCompleted ? "is-complete" : ""}`}>{statuses.find((item) => item.id === task.status)?.label ?? task.status}</span>
            <span className="tw-pd-command-task-arrow">↗</span>
          </button>)}</div> : <div className="tw-pd-command-empty">No tasks yet. Create the first work item to start building momentum.</div>}
        </section>
      </main>

      <aside className="tw-pd-command-side">
        <section className="tw-panel tw-pd-command-actions">
          <header className="tw-pd-command-section-head"><div><span className="tw-pd-section-kicker">WORKSPACE SHORTCUTS</span><h3>Quick actions</h3><p>Turn the next decision into progress.</p></div></header>
          <div className="tw-pd-command-action-grid">
            <button type="button" onClick={() => onQuickAction("task")}><i>＋</i><span>New task</span></button>
            <button type="button" onClick={() => onQuickAction("goal")}><i>◎</i><span>New goal</span></button>
            <button type="button" onClick={() => onQuickAction("milestone")}><i>⚑</i><span>Milestone</span></button>
            <button type="button" onClick={() => onQuickAction("crm")}><i>♧</i><span>CRM record</span></button>
            <button type="button" onClick={() => onQuickAction("activity")}><i>◷</i><span>Log activity</span></button>
            <button type="button" onClick={() => onQuickAction("note")}><i>▤</i><span>Project note</span></button>
          </div>
        </section>

        <section className="tw-panel tw-pd-command-goals">
          <header className="tw-pd-command-section-head"><div><span className="tw-pd-section-kicker">OUTCOME OWNERSHIP</span><h3>Goals & outcomes</h3><p>Measurable progress against project objectives.</p></div><button type="button" className="tw-text-button" onClick={() => onSelectTab("goals")}>Manage ↗</button></header>
          <div className="tw-pd-command-goal-summary"><strong>{completedGoals}<small> / {data.goals.length} completed</small></strong><span>{activeGoals.length} active goals</span></div>
          {visibleGoals.length ? <div className="tw-pd-command-goal-list">{visibleGoals.map((goal) => {
            const progress = getGoalOutcomeProgress(goal, tasks.filter((task) => (goal.linkedTaskIds ?? []).includes(task.id)), statuses);
            return <div className="tw-pd-command-goal" key={goal.id}><div><strong>{goal.title}</strong><b>{progress.percent}%</b></div><div className="tw-pd-command-goal-track"><span style={{ width: `${progress.percent}%` }}/></div><small>{progress.label}</small></div>;
          })}</div> : <div className="tw-pd-command-empty">No active objectives. Add a goal to define the project's outcomes.</div>}
        </section>

        <section className="tw-panel tw-pd-command-team">
          <header className="tw-pd-command-section-head"><div><span className="tw-pd-section-kicker">PEOPLE & CAPACITY</span><h3>Team pulse</h3><p>Weekly workload against declared capacity.</p></div><button type="button" className="tw-text-button" onClick={() => onSelectTab("team")}>Manage ↗</button></header>
          {workloadRows.length ? <div className="tw-pd-command-capacity-list">{workloadRows.map(({ member, workload }) => <div className="tw-pd-command-capacity" key={member.id}>
            <span className="tw-team-avatar" style={{ background: member.color }}>{initials(member.name)}</span>
            <div><div><strong>{member.name}</strong><b className={(workload.capacityPercent ?? 0) > 100 ? "is-over" : ""}>{workload.capacityPercent === null ? "No limit" : `${workload.capacityPercent}%`}</b></div>
              <div className="tw-pd-command-capacity-track"><span style={{ width: `${Math.min(100, Math.max(0, workload.capacityPercent ?? 0))}%`, background: (workload.capacityPercent ?? 0) > 100 ? "var(--tw-red, #e47782)" : undefined }}/></div>
              <small>{workload.activeCount} active · {formatMinutes(workload.weeklyEstimatedMinutes)} scheduled{member.weeklyCapacityHours ? ` / ${member.weeklyCapacityHours}h` : ""}</small></div>
          </div>)}</div> : <div className="tw-pd-command-empty">Add project members and weekly capacity to understand delivery load.</div>}
        </section>

        <section className="tw-panel tw-pd-command-followups">
          <header className="tw-pd-command-section-head"><div><span className="tw-pd-section-kicker">RELATIONSHIP PIPELINE</span><h3>CRM follow-ups</h3><p>{crmPipeline.overdueFollowUps} overdue · {crmPipeline.dueToday} due today</p></div><button type="button" className="tw-text-button" onClick={() => onSelectTab("crm")}>Open CRM ↗</button></header>
          {followUps.length ? followUps.map((record) => <div className="tw-pd-command-followup" key={record.id}>
            <span className={`is-${getCrmFollowUpState(record, now)}`}/>
            <div><strong>{record.name}</strong><small>{titleCase(record.lifecycleStage ?? "lead")} · {formatDate(record.nextFollowUpAt as number)}</small></div>
            <b>{titleCase(getCrmFollowUpState(record, now))}</b>
          </div>) : <div className="tw-pd-command-empty">No scheduled follow-ups. Add a next step to keep relationships moving.</div>}
          {latestActivities.length > 0 && <div className="tw-pd-command-activity-peek"><div className="tw-pd-command-subhead"><strong>Recent interactions</strong><button type="button" className="tw-text-button" onClick={() => onSelectTab("crm")}>View log ↗</button></div>{latestActivities.slice(0, 2).map((activity) => <div key={activity.id}><span>{titleCase(activity.type)}</span><strong>{activity.title}</strong><small>{formatDate(activity.occurredAt)}</small></div>)}</div>}
        </section>

        <section className="tw-panel tw-pd-command-notes">
          <header className="tw-pd-command-section-head"><div><span className="tw-pd-section-kicker">PROJECT KNOWLEDGE</span><h3>Recent notes</h3><p>Decisions and context close to the work.</p></div><button type="button" className="tw-text-button" onClick={() => onSelectTab("notes")}>All notes ↗</button></header>
          {recentNotes.length ? recentNotes.map((note) => <div className="tw-pd-command-note" key={note.id}><span>{note.pinned ? "★" : "▤"}</span><div><strong>{note.title}</strong><small>{note.category ?? "General"} · {formatDate(note.updatedAt)}</small></div></div>) : <div className="tw-pd-command-empty">No notes yet. Capture a decision or a useful reference.</div>}
        </section>
      </aside>
    </div>

    <footer className="tw-pd-command-timeline">
      <div><span className="tw-pd-section-kicker">PROJECT WINDOW</span><strong>Timeline & delivery window</strong><small>{project.startAt ? formatDate(project.startAt) : "Start date not set"} <i/> {project.dueAt ? formatDate(project.dueAt) : "Deadline not set"}</small></div>
      <div className="tw-pd-command-timeline-meta"><span className={daysRemaining !== null && daysRemaining < 0 ? "is-overdue" : ""}>{timelineLabel}</span><b>{project.progressMode === "manual" ? "MANUAL PROGRESS" : "TASK-DRIVEN PROGRESS"}</b></div>
      <button type="button" className="tw-text-button" onClick={() => onSelectTab("milestones")}>Review timeline ↗</button>
    </footer>
  </div>;
}

function GoalCard({ goal, onToggle, onEdit, onDelete, owner, linkedTasks, statuses, onSelectTask }: { goal: ProjectGoal; onToggle: () => void; onEdit: () => void; onDelete: () => void; owner?: ProjectTeamMember; linkedTasks: Task[]; statuses: TaskStatusDefinition[]; onSelectTask: (id: string) => void }) {
  const outcomeProgress = getGoalOutcomeProgress(goal, linkedTasks, statuses);
  const progress = outcomeProgress.percent;
  const isAtRisk = goal.status !== "completed" && goal.dueAt !== null && goal.dueAt < startOfToday();
  const progressLabel = outcomeProgress.label;
  return <div className={`tw-goal-card ${goal.status === "completed" ? "is-complete" : ""}`}><div className="tw-goal-card-top"><span className={`tw-project-status ${isAtRisk ? "is-risk" : ""}`}>{isAtRisk ? "At risk" : titleCase(goal.status)}</span><button className="tw-record-edit" onClick={onEdit}>Edit</button><button className="tw-remove-record" onClick={onDelete}>×</button></div><h3>{goal.title}</h3>{goal.description && <p>{goal.description}</p>}<div className="tw-goal-progress-visual" role="progressbar" aria-label={goal.title + " progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-valuetext={progress + "% — " + progressLabel}>
      <svg className="tw-goal-progress-arc" viewBox="0 0 160 100" aria-hidden="true" focusable="false">
        <path className="tw-goal-progress-track" d="M 14 78 A 66 66 0 0 1 146 78" pathLength={100}/>
        <path className="tw-goal-progress-fill" d="M 14 78 A 66 66 0 0 1 146 78" pathLength={100} style={{ strokeDasharray: progress + " 100" }}/>
        <text className="tw-goal-progress-value" x="80" y="72" textAnchor="middle">{progress}%</text>
      </svg>
      <span className="tw-goal-progress-caption">{progressLabel}</span>
    </div><div className="tw-goal-extra"><span>{owner ? `Owner · ${owner.name}` : "No owner"}</span><span>{linkedTasks.length} linked tasks</span>{(goal.keyResults?.length ?? 0) > 0 && <span>{goal.keyResults?.length} key results</span>}{goal.dueAt && <span>Target {formatDate(goal.dueAt)}</span>}</div>{(goal.keyResults ?? []).slice(0, 4).map((keyResult) => { const percent = Math.min(100, Math.max(0, Math.round(keyResult.currentValue / keyResult.targetValue * 100))); return <div className="tw-goal-key-result" key={keyResult.id}><div><span>{keyResult.title}</span><small>{keyResult.currentValue}/{keyResult.targetValue}{keyResult.unit ? ` ${keyResult.unit}` : ""}</small></div><div className="tw-progress-track"><span style={{ width: `${percent}%` }}/></div></div>; })}{linkedTasks.slice(0, 3).map((task) => <button className="tw-goal-linked-task" key={task.id} onClick={() => onSelectTask(task.id)}>↗ {task.issueKey ? `${task.issueKey} · ` : ""}{task.title}</button>)}<button className="tw-secondary-button" onClick={onToggle}>{goal.status === "completed" ? "Reopen goal" : "Mark complete"}</button></div>;
}

function CrmRecordRow({ record, linkedCompanyName, ownerName, onEdit, onDelete }: { record: ProjectCrmRecord; linkedCompanyName: string; ownerName: string; onEdit: () => void; onDelete: () => void }) {
  const followUpState = getCrmFollowUpState(record);
  return <div className="tw-crm-record-row"><span className={`tw-crm-record-avatar is-${record.type}`}>{record.type === "company" ? "▦" : initials(record.name)}</span><div className="tw-crm-record-copy"><strong>{record.name}</strong><small>{record.type === "company" ? (record.website || "Company") : [record.role, linkedCompanyName].filter(Boolean).join(" · ") || "Contact"}</small>{record.email && <small>{record.email}</small>}{record.phone && <small>{record.phone}</small>}<span className="tw-crm-record-meta"><i className={`tw-crm-stage is-${record.lifecycleStage ?? "lead"}`}>{titleCase(record.lifecycleStage ?? "lead")}</i>{ownerName && <i>Owner · {ownerName}</i>}{record.nextFollowUpAt != null && <i className={`tw-crm-followup-pill is-${followUpState}`}>{followUpState === "today" ? "Follow up today" : followUpState === "overdue" ? "Follow-up overdue" : `Follow up ${formatDate(record.nextFollowUpAt)}`}</i>}</span></div>{record.email && <a className="tw-crm-contact-link" href={`mailto:${record.email}`} title="Email">✉</a>}{record.phone && <a className="tw-crm-contact-link" href={`tel:${record.phone}`} title="Call">☎</a>}<button className="tw-record-edit" onClick={onEdit}>Edit</button><button className="tw-remove-record" onClick={onDelete} aria-label={`Remove ${record.name}`}>×</button></div>;
}

function ProjectCustomField({ field, value, onChange }: { field: ProjectFieldDefinition; value: unknown; onChange: (value: unknown) => void }) {
  const [draft, setDraft] = useState<string | boolean | string[]>(() => projectFieldValueToInput(field.type, value));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setDraft(projectFieldValueToInput(field.type, value)); setError(null); }, [value, field.key, field.type]);
  const commit = (raw: unknown) => {
    const parsed = parseProjectFieldInput(field.type, raw, field.options ?? []);
    if (!parsed.ok) { setError(parsed.error); return; }
    if (field.required && isProjectFieldValueEmpty(field.type, parsed.value)) { setError(`${field.name} is required.`); return; }
    setError(null);
    onChange(raw);
  };
  if (field.type === "checkbox") return <div className="tw-project-field-control"><input type="checkbox" checked={Boolean(value)} onChange={(event) => commit(event.target.checked)}/>{error && <small className="tw-field-error">{error}</small>}</div>;
  if (field.type === "select") return <div className="tw-project-field-control"><select className="tw-field-input" value={String(value ?? "")} onChange={(event) => commit(event.target.value)}><option value="">Select…</option>{(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}</select>{error && <small className="tw-field-error">{error}</small>}</div>;
  if (field.type === "multi-select") return <div className="tw-project-field-control"><select className="tw-field-input" multiple value={Array.isArray(value) ? value.map(String) : []} onChange={(event) => commit(Array.from(event.currentTarget.selectedOptions).map((option) => option.value))}>{(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}</select>{error && <small className="tw-field-error">{error}</small>}</div>;
  const type = field.type === "number" || field.type === "currency" || field.type === "rating" ? "number" : field.type === "date" ? "date" : field.type === "url" ? "url" : field.type === "email" ? "email" : field.type === "phone" ? "tel" : "text";
  const isNumeric = field.type === "number" || field.type === "currency" || field.type === "rating";
  return <div className="tw-project-field-control"><input className="tw-field-input" type={type} min={field.type === "rating" ? 0 : undefined} max={field.type === "rating" ? 5 : undefined} step={field.type === "rating" ? 1 : isNumeric ? "any" : undefined} value={typeof draft === "string" ? draft : ""} onChange={(event) => { setDraft(event.target.value); setError(null); }} onBlur={() => commit(draft)}/>{error && <small className="tw-field-error">{error}</small>}</div>;
}
function TeamAssigneePicker({ members, selectedIds, name }: { members: ProjectTeamMember[]; selectedIds: string[]; name: string }) {
  return <div className="tw-team-assignee-picker"><span>Assignees</span>{members.length ? <div>{members.map((member) => <label key={member.id}><input type="checkbox" name={name} value={member.id} defaultChecked={selectedIds.includes(member.id)}/><span className="tw-team-avatar" style={{ background: member.color }}>{initials(member.name)}</span><span><strong>{member.name}</strong><small>{member.role || "Team member"}</small></span></label>)}</div> : <small>Add people in the Team section before assigning tasks.</small>}</div>;
}

function TaskTagPicker({ tags, selectedIds, onChange }: { tags: Tag[]; selectedIds: string[]; onChange: (ids: string[]) => void }) {
  const selected = new Set(selectedIds);
  const selectedTags = tags.filter((tag) => selected.has(tag.id));
  return <details className="tw-pd-tag-picker">
    <summary aria-label="Edit task tags">{selectedTags.length ? selectedTags.map((tag) => <span className="tw-pd-tag-chip" key={tag.id} style={{ borderColor: tag.color ?? undefined }}>{tag.name}</span>) : <span className="tw-pd-tag-empty">＋ Add tags</span>}</summary>
    <div className="tw-pd-tag-menu">{tags.length ? tags.map((tag) => <label key={tag.id}><input type="checkbox" checked={selected.has(tag.id)} onChange={(event) => onChange(event.target.checked ? [...selectedIds, tag.id] : selectedIds.filter((id) => id !== tag.id))}/><span className="tw-pd-tag-color" style={{ background: tag.color ?? "#8491a7" }}/>{tag.name}</label>) : <small>No tags yet. Create tags in Task Manager.</small>}</div>
  </details>;
}


function ProjectKeyResultEditor({ initialResults }: { initialResults: ProjectGoalKeyResult[] }) {
  const [rows, setRows] = useState<Array<{ id: string; title: string; currentValue: string; targetValue: string; unit: string }>>(() => initialResults.map((item) => ({ id: item.id, title: item.title, currentValue: String(item.currentValue), targetValue: String(item.targetValue), unit: item.unit })));
  const addRow = () => setRows((current) => [...current, { id: createId(), title: "", currentValue: "0", targetValue: "", unit: "" }]);
  const update = (id: string, patch: Partial<(typeof rows)[number]>) => setRows((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row));
  return <div className="tw-key-result-editor"><div className="tw-key-result-heading"><span>Key results <small>Optional · average completion drives goal progress</small></span><button type="button" className="tw-secondary-button" onClick={addRow}>＋ Add key result</button></div><input type="hidden" name="keyResultsJson" value={JSON.stringify(rows.map((row) => ({ ...row, currentValue: row.currentValue === "" ? 0 : Number(row.currentValue), targetValue: row.targetValue === "" ? 0 : Number(row.targetValue) })))} readOnly/>{rows.map((row, index) => <div className="tw-key-result-row" key={row.id}><span className="tw-key-result-index">{index + 1}</span><input aria-label={`Key result ${index + 1} title`} placeholder="Outcome or key result" value={row.title} onChange={(event) => update(row.id, { title: event.target.value })}/><input aria-label="Current value" type="number" min="0" step="any" placeholder="Current" value={row.currentValue} onChange={(event) => update(row.id, { currentValue: event.target.value })}/><input aria-label="Target value" type="number" min="0.000001" step="any" placeholder="Target" value={row.targetValue} onChange={(event) => update(row.id, { targetValue: event.target.value })}/><input aria-label="Unit" placeholder="Unit" value={row.unit} onChange={(event) => update(row.id, { unit: event.target.value })}/><button type="button" className="tw-remove-record" aria-label="Remove key result" onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>×</button></div>)}{!rows.length && <small className="tw-muted-small">Add measurable outcomes such as users, revenue or conversion rate.</small>}</div>;
}

interface ProjectMilestoneCardProps {
  milestone: ProjectMilestone;
  owner: ProjectTeamMember | null;
  linkedTasks: Task[];
  statuses: TaskStatusDefinition[];
  blockers: ProjectMilestone[];
  timelineRange: { startAt: number; endAt: number };
  view: "timeline" | "list";
  onStatusChange: (status: ProjectMilestone["status"]) => void;
  onEdit: () => void;
  onDelete: () => void;
  onSelectTask: (id: string) => void;
}

function ProjectMilestoneCard({ milestone, owner, linkedTasks, statuses, blockers, timelineRange, view, onStatusChange, onEdit, onDelete, onSelectTask }: ProjectMilestoneCardProps) {
  const timing = getMilestoneTiming(milestone);
  const progress = getMilestoneProgress(milestone, linkedTasks, statuses);
  const segment = view === "timeline" ? getMilestoneTimelineSegment(milestone, timelineRange) : null;
  const blocked = blockers.length > 0;
  const visualState = blocked ? "blocked" : timing;
  const rangeLabel = milestone.startAt && milestone.dueAt
    ? `${formatDate(milestone.startAt)} – ${formatDate(milestone.dueAt)}`
    : milestone.dueAt ? `Due ${formatDate(milestone.dueAt)}` : milestone.startAt ? `Starts ${formatDate(milestone.startAt)}` : "No schedule set";
  const taskLabel = progress.source === "tasks" ? progress.label : `${progress.percent}% manual progress`;
  return <article className={`tw-project-milestone is-${visualState} is-${milestone.status ?? "pending"} ${blocked ? "is-blocked" : ""}`}>
    <div className="tw-milestone-leading"><span className={`tw-milestone-priority-dot is-${milestone.priority ?? "normal"}`}/></div>
    <div className="tw-milestone-copy">
      <div className="tw-milestone-title-row"><strong>{milestone.title}</strong><span className={`tw-milestone-priority is-${milestone.priority ?? "normal"}`}>{titleCase(milestone.priority ?? "normal")}</span></div>
      {milestone.description && <p>{milestone.description}</p>}
      <div className="tw-milestone-progress-row"><div className="tw-milestone-progress-track"><span style={{ width: `${progress.percent}%` }}/></div><strong>{progress.percent}%</strong><small>{taskLabel}</small></div>
      <div className="tw-milestone-meta"><span>{rangeLabel}</span><span>{owner ? owner.name : "Unassigned"}</span><span>{linkedTasks.length} linked task{linkedTasks.length === 1 ? "" : "s"}</span>{(milestone.dependsOnMilestoneIds ?? []).length > 0 && <span>{milestone.dependsOnMilestoneIds?.length} prerequisite{milestone.dependsOnMilestoneIds?.length === 1 ? "" : "s"}</span>}</div>
      {view === "timeline" && <div className="tw-milestone-timeline-track" aria-label="Milestone scheduled duration">{segment ? <span className={`is-${visualState}`} style={{ left: `${segment.left}%`, width: `${segment.width}%` }} title={rangeLabel}/> : <i>No scheduled dates</i>}</div>}
      {blocked && <small className="tw-milestone-blockers">Blocked by: {blockers.map((item) => item.title).join(", ")}</small>}
      {linkedTasks.length > 0 && <div className="tw-milestone-linked-tasks">{linkedTasks.slice(0, 3).map((task) => <button type="button" className="tw-pd-inline-link" key={task.id} onClick={() => onSelectTask(task.id)}>↗ {task.issueKey ? `${task.issueKey} · ` : ""}{task.title}</button>)}{linkedTasks.length > 3 && <small>+{linkedTasks.length - 3} more</small>}</div>}
    </div>
    <div className="tw-milestone-actions"><span className={`tw-milestone-health is-${visualState}`}>{blocked ? "Blocked" : titleCase(timing)}</span><select className="tw-milestone-status-select" aria-label={`Status for ${milestone.title}`} value={milestone.status ?? "pending"} onChange={(event) => onStatusChange(event.target.value as ProjectMilestone["status"])}><option value="pending">Pending</option><option value="in-progress">In progress</option><option value="completed" disabled={blocked}>Completed</option><option value="cancelled">Cancelled</option></select><div><button type="button" className="tw-record-edit" onClick={onEdit} aria-label={`Edit ${milestone.title}`}>Edit</button><button type="button" className="tw-remove-record" onClick={onDelete} aria-label={`Delete ${milestone.title}`}>×</button></div></div>
  </article>;
}

function ProjectMilestoneDependencyPicker({ milestones, name, selectedIds, excludeId }: { milestones: ProjectMilestone[]; name: string; selectedIds: string[]; excludeId?: string }) {
  const candidates = milestones.filter((item) => item.id !== excludeId);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(selectedIds.filter((id) => candidates.some((item) => item.id === id))));
  return <div className="tw-milestone-dependency-picker"><span>Prerequisite milestones <small>These must be completed first.</small></span>{Array.from(selected).map((id) => <input type="hidden" key={id} name={name} value={id}/>)}<div>{candidates.length ? candidates.map((item) => <label key={item.id}><input type="checkbox" checked={selected.has(item.id)} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(item.id); else next.delete(item.id); return next; })}/><span><strong>{item.title}</strong><small>{item.status === "completed" ? "Completed" : item.dueAt ? `Due ${formatDate(item.dueAt)}` : "No due date"}</small></span></label>) : <small>No other milestones available.</small>}</div><small>{selected.size} prerequisite(s) selected. Circular dependency chains are rejected.</small></div>;
}

function ProjectTaskLinkPicker({ tasks, name, selectedIds }: { tasks: Task[]; name: string; selectedIds: string[] }) {
  const [query, setQuery] = useState("");
  const validTaskIds = new Set(tasks.map((task) => task.id));
  const normalizedSelectedIds = selectedIds.filter((id) => validTaskIds.has(id));
  const [selected, setSelected] = useState<Set<string>>(() => new Set(normalizedSelectedIds));
  useEffect(() => setSelected(new Set(normalizedSelectedIds)), [selectedIds, tasks]);
  const rows = tasks.filter((task) => !query.trim() || `${task.issueKey ?? ""} ${task.title} ${task.description}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="tw-project-task-link-picker"><span>Linked tasks</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find project tasks…"/>{Array.from(selected).map((id) => <input key={id} type="hidden" name={name} value={id}/>)}<div>{rows.length ? rows.map((task) => <label key={task.id}><input type="checkbox" checked={selected.has(task.id)} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(task.id); else next.delete(task.id); return next; })}/><span><strong>{task.title}</strong><small>{task.description || "No description"}</small></span></label>) : <small>No matching project tasks.</small>}</div><small>{selected.size} linked · Select tasks to associate them.</small></div>;
}

function ProjectEditModal({ project, projectService, onClose, onSaved }: { project: Project; projectService: ProjectService; onClose: () => void; onSaved: () => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coverOpacity, setCoverOpacity] = useState(project.coverOpacity ?? 100);
  const [coverScale, setCoverScale] = useState(project.coverScale ?? 100);
  const [coverHeight, setCoverHeight] = useState(project.coverHeight ?? 142);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget); setSaving(true); setError(null);
    try {
      const dateRange = parseProjectDateRange(String(form.get("startAt") ?? ""), String(form.get("dueAt") ?? ""));
      if (!dateRange.ok) { setError(dateRange.error); setSaving(false); return; }
      const manualProgress = parseManualProgress(form.get("manualProgress"));
      if (!manualProgress.ok) { setError(manualProgress.error); setSaving(false); return; }
      const name = String(form.get("name") ?? "").trim();
      if (!name) { setError("A project needs a name."); setSaving(false); return; }
      await projectService.updateProject(project.id, {
        name, description: String(form.get("description") ?? ""),
        status: String(form.get("status") ?? "active"), color: String(form.get("color") ?? "#827aff"),
        priority: String(form.get("priority") ?? "normal") as Project["priority"],
        health: String(form.get("health") ?? "on-track") as Project["health"],
        coverImage: String(form.get("coverImage") ?? "").trim() || null,
        coverOpacity: Number(form.get("coverOpacity") ?? 100),
        coverScale: Number(form.get("coverScale") ?? 100),
        coverHeight: Number(form.get("coverHeight") ?? 142),
        startAt: dateRange.startAt, dueAt: dateRange.dueAt,
        progressMode: String(form.get("progressMode") ?? "tasks") as Project["progressMode"],
        manualProgress: manualProgress.value
      });
      await onSaved(); onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save project."); }
    finally { setSaving(false); }
  };
  return <ProjectModal title="Edit project" eyebrow="PROJECT SETTINGS" onClose={onClose}><form onSubmit={(event) => void save(event)}><FormLabel label="Project name"><input name="name" defaultValue={project.name} required autoFocus/></FormLabel><FormLabel label="Description"><textarea name="description" defaultValue={project.description} rows={3}/></FormLabel><FormLabel label="Cover image URL"><input name="coverImage" type="url" defaultValue={project.coverImage ?? ""} placeholder="https://example.com/project-cover.jpg"/><small>Optional wide image used as the project banner.</small></FormLabel><div className="tw-cover-adjustments"><FormLabel label={`Cover opacity · ${coverOpacity}%`}><input className="tw-cover-range" name="coverOpacity" type="range" min="0" max="100" step="5" value={coverOpacity} onChange={(event) => setCoverOpacity(Number(event.currentTarget.value))}/><small>Controls how visible the image appears. The text and shading remain readable.</small></FormLabel><FormLabel label={`Cover size / zoom · ${coverScale}%`}><input className="tw-cover-range" name="coverScale" type="range" min="100" max="200" step="5" value={coverScale} onChange={(event) => setCoverScale(Number(event.currentTarget.value))}/><small>100% fits the banner; higher values zoom toward the center.</small></FormLabel><FormLabel label={`Cover height · ${coverHeight}px`}><input className="tw-cover-range" name="coverHeight" type="range" min="100" max="360" step="2" value={coverHeight} onChange={(event) => setCoverHeight(Number(event.currentTarget.value))}/><small>Adjusts the vertical space occupied by the cover, independently of image zoom.</small></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Status"><select name="status" defaultValue={project.status}><option value="active">Active</option><option value="on-hold">On hold</option><option value="completed">Completed</option></select></FormLabel><FormLabel label="Priority"><select name="priority" defaultValue={project.priority}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option></select></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Health"><select name="health" defaultValue={project.health}><option value="on-track">On track</option><option value="at-risk">At risk</option><option value="off-track">Off track</option><option value="on-hold">On hold</option></select></FormLabel><FormLabel label="Project color"><input name="color" type="color" defaultValue={project.color ?? "#827aff"}/></FormLabel></div><div className="tw-modal-grid"><FormLabel label="Start date"><input name="startAt" type="date" defaultValue={toDateInput(project.startAt)}/></FormLabel><FormLabel label="Due date"><input name="dueAt" type="date" defaultValue={toDateInput(project.dueAt)}/></FormLabel></div><FormLabel label="Overall progress source"><select name="progressMode" defaultValue={project.progressMode}><option value="tasks">Calculate from completed tasks</option><option value="manual">Set manually</option></select></FormLabel><FormLabel label="Manual overall progress (0–100)"><input name="manualProgress" type="number" min="0" max="100" defaultValue={project.manualProgress ?? ""} placeholder="Leave blank to use task progress"/></FormLabel>{error && <div className="tw-error">{error}</div>}<ModalActions onCancel={onClose} submit={saving ? "Saving…" : "Save project"} disabled={saving}/></form></ProjectModal>;
}

function ProjectModal({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode }) {
  return <div className="tw-modal-backdrop tw-project-modal-backdrop" onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => { if (event.target === event.currentTarget) onClose(); }}><div className="tw-composer tw-project-dialog"><div className="tw-composer-top"><span>{eyebrow}</span><button className="tw-icon-button" onClick={onClose} type="button" aria-label="Close">×</button></div><h2>{title}</h2>{children}</div></div>;
}
function FormLabel({ label, children }: { label: string; children: ReactNode }) { return <label className="tw-field-label tw-project-form-label">{label}{children}</label>; }
function ModalActions({ onCancel, submit, disabled = false }: { onCancel: () => void; submit: string; disabled?: boolean }) { return <div className="tw-composer-footer"><button type="button" className="tw-secondary-button" onClick={onCancel}>Cancel</button><button className="tw-primary-button" type="submit" disabled={disabled}>{submit}</button></div>; }
function ProjectEmptyState({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="tw-project-empty"><span>✧</span><strong>{title}</strong><p>{description}</p><button className="tw-secondary-button" onClick={onAction}>{action}</button></div>; }

function mergeVaultAndLegacyNotes(vaultNotes: VaultNote[], legacyNotes: ProjectNote[]): VaultNote[] {
  const merged = new Map(vaultNotes.map((note) => [note.id, note]));
  for (const note of legacyNotes) {
    if (merged.has(note.id)) continue;
    merged.set(note.id, {
      id: note.id,
      projectId: note.projectId,
      title: note.title,
      content: note.content,
      category: note.category ?? "General",
      pinned: note.pinned === true,
      tags: note.tags ?? [],
      relatedTaskIds: note.relatedTaskIds ?? [],
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
      filePath: "",
      sizeBytes: 0
    });
  }
  return [...merged.values()].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
}

function emptyData(): ProjectWorkspaceData { return { goals: [], milestones: [], crmRecords: [], crmActivities: [], fields: [], metrics: [], teamMembers: [], taskTypes: [], notes: [] }; }
function createId(): string { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; }
function safeCoverUrl(value: string | null): string | null {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.href : null; }
  catch { return null; }
}
function titleCase(value: string): string { return value.split(/[-_ ]/).filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" "); }
function healthLabel(value: Project["health"]): string { return ({ "on-track": "On Track", "at-risk": "At Risk", "off-track": "Off Track", "on-hold": "On Hold" })[value] ?? "On Track"; }
function healthTone(value: Project["health"]): string { return value === "off-track" ? "red" : value === "at-risk" ? "amber" : value === "on-hold" ? "blue" : "green"; }
function activityGlyph(value: ProjectCrmActivity["type"]): string { return ({ call: "☎", meeting: "◷", email: "✉", note: "▤", task: "✓" })[value]; }
function clampPercent(value: number): number { return Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0)); }
function toNullableNumber(value: FormDataEntryValue | null): number | null { if (value === null || String(value).trim() === "") return null; const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function startOfToday(): number { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
function startOfDay(timestamp: number): number { const d = new Date(timestamp); d.setHours(0, 0, 0, 0); return d.getTime(); }
function formatDate(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(new Date(timestamp)); }
function formatDateTime(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(timestamp)); }
function toDateInput(timestamp: number | null): string { if (!timestamp) return ""; const date = new Date(timestamp); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function inputDateToTimestamp(value: string): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date.getTime() : null;
}
function dateInputPreservingTime(value: string, previous: number | null): number | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  if (previous !== null) {
    const old = new Date(previous);
    date.setHours(old.getHours(), old.getMinutes(), old.getSeconds(), old.getMilliseconds());
  }
  return date.getTime();
}
function formatMinutes(value: number): string {
  const minutes = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours && remainder) return `${hours}h ${remainder}m`;
  if (hours) return `${hours}h`;
  return `${remainder}m`;
}
function parseCommaList(value: string): string[] { return Array.from(new Set(value.split(",").map((item) => item.trim()).filter(Boolean))); }
function slugify(value: string): string { return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "field"; }
function initials(name: string): string { return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("") || "?"; }
function chooseAvatarColor(name: string): string { const palette = ["#655fc5", "#357d89", "#9a684a", "#6d7b49", "#8a5c83"]; let hash = 0; for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0; return palette[hash % palette.length]; }
