import React, { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { App } from "obsidian";
import type {
  ActivityRecord,
  Board,
  BoardFilters,
  GlobalGoal,
  PriorityDefinition,
  Project,
  ProjectGoal,
  ProjectMilestone,
  Tag,
  Task,
  TaskTag,
  TaskFieldDefinition,
  TaskFieldType,
  TaskStatusDefinition,
  TimeEntry
} from "../core/models/entities";
import { TaskService } from "../domain/tasks/TaskService";
import { ProjectService } from "../domain/projects/ProjectService";
import { ProjectWorkspaceService } from "../domain/projects/ProjectWorkspaceService";
import { VaultNotesService } from "../domain/notes/VaultNotesService";
import { ProjectDashboard } from "./ProjectDashboard";
import { BoardService } from "../domain/boards/BoardService";
import { CalendarView } from "./CalendarView";
import { GanttView } from "./GanttView";
import { getSchedulePatchForDate } from "../domain/tasks/scheduling.mjs";
import { TimeManagementView } from "./TimeManagementView";
import { AnalyticsView } from "./AnalyticsView";
import { WorkspaceStudio } from "./WorkspaceStudio";
import { OverviewView } from "./OverviewView";
import { TaskManagerView } from "./TaskManagerView";
import { DashboardService } from "../domain/dashboards/DashboardService";
import type { TimeTrackingService } from "../domain/tasks/TimeTrackingService.mjs";
import { ActivityHistoryService } from "../domain/activity/ActivityHistoryService";
import { DataHealthService } from "../domain/health/DataHealthService";
import { ActivityHistoryView } from "./ActivityHistoryView";
import { DataHealthView } from "./DataHealthView";
import { AppearanceView } from "./AppearanceView";
import { GeneralNotesView } from "./GeneralNotesView";
import { NotesDashboardView } from "./NotesDashboardView";
import { CrmView } from "./CrmView";
import { CrmService } from "../domain/crm/CrmService";
import { GlobalGoalsService } from "../domain/goals/GlobalGoalsService";
import { HabitService } from "../domain/habits/HabitService";
import { GlobalGoalsView } from "./GlobalGoalsView";
import { HabitsView } from "./HabitsView";
import { appearanceToCssVariables, type AppearanceSettings } from "../domain/appearance/appearance-settings.mjs";
import type { WorkspaceSkinId } from "../domain/skins/skin-registry.mjs";
import { getTaskCompletionSummary } from "../domain/tasks/task-completion-summary.mjs";
import { WritingRhythmService } from "../domain/writing-rhythm/WritingRhythmService";
import type { WritingRhythmData } from "../domain/writing-rhythm/writing-rhythm.mjs";
import { QuickLauncher } from "./QuickLauncher";
import { CommunityFeedback } from "./CommunityFeedback";
import { WorkspaceTelemetryBar } from "./WorkspaceTelemetryBar";
import { SanctuaryView } from "./SanctuaryView";
import { EntropyGardenView } from "./EntropyGardenView";
import { WorkspaceSecurityView } from "./WorkspaceLock";
import type { WorkspaceLockService } from "../domain/security/workspace-lock.mjs";
import type { WorkspaceTelemetrySettings } from "../domain/overview/workspace-telemetry.mjs";
import type { AstronomyLocation } from "../domain/overview/astronomy-clock.mjs";
import { ObjectGraphView } from "./ObjectGraphView";
import type { ObjectGraphService } from "../domain/object-graph/ObjectGraphService";
import type { VaultGraphService } from "../domain/object-graph/VaultGraphService";
import type { ObjectGraphSettings } from "../domain/object-graph/object-graph-settings.mjs";
import type { ObjectGraphAnalyticsHistory } from "../domain/object-graph/object-graph-history.mjs";
import type { ObjectGraphNode } from "../domain/object-graph/object-graph.mjs";
import { ReviewView } from "./ReviewView";
import type { ReviewService } from "../domain/review/ReviewService";
import type { AnkiImportService } from "../domain/review/AnkiImportService";

type ModuleId = "overview" | "sanctuary" | "inbox" | "tasks" | "gantt" | "pages" | "entropy-garden" | "projects" | "goals" | "habits" | "crm" | "notes" | "notes-dashboard" | "calendar" | "boards" | "time" | "analytics" | "studio" | "activity" | "health" | "appearance" | "security" | "object-graph" | "review";

const NAV_ITEMS: Array<{ id: ModuleId; label: string; glyph: string; section: string }> = [
  { id: "overview", label: "Overview", glyph: "◫", section: "WORKSPACE" },
  { id: "sanctuary", label: "Sanctuary", glyph: "✧", section: "WORKSPACE" },
  { id: "inbox", label: "Inbox", glyph: "↓", section: "WORKSPACE" },
  { id: "tasks", label: "Task Manager", glyph: "✓", section: "WORKSPACE" },
  { id: "gantt", label: "Gantt", glyph: "▤", section: "WORKSPACE" },
  { id: "entropy-garden", label: "Entropy Garden", glyph: "✳", section: "WORKSPACE" },
  { id: "projects", label: "Projects", glyph: "▦", section: "WORKSPACE" },
  { id: "goals", label: "Global Goals", glyph: "◎", section: "WORKSPACE" },
  { id: "habits", label: "Habits", glyph: "◉", section: "WORKSPACE" },
  { id: "review", label: "Review", glyph: "↻", section: "WORKSPACE" },
  { id: "crm", label: "CRM", glyph: "◈", section: "WORKSPACE" },
  { id: "notes", label: "General Notes", glyph: "▤", section: "WORKSPACE" },
  { id: "notes-dashboard", label: "Notes Dashboard", glyph: "◩", section: "TOOLS" },
  { id: "object-graph", label: "Qubit Graph", glyph: "⌘", section: "TOOLS" },
  { id: "calendar", label: "Calendar & Scheduler", glyph: "▣", section: "WORKSPACE" },
  { id: "boards", label: "Boards", glyph: "▤", section: "WORKSPACE" },
  { id: "pages", label: "Achernus Browser", glyph: "▣", section: "WORKSPACE" },
  { id: "time", label: "Time Tracking", glyph: "◷", section: "TOOLS" },
  { id: "analytics", label: "Analytics", glyph: "⌁", section: "TOOLS" },
  { id: "studio", label: "Workspace Studio", glyph: "⚙", section: "SYSTEM" },
  { id: "activity", label: "Activity History", glyph: "◷", section: "SYSTEM" },
  { id: "health", label: "Data Health", glyph: "⌁", section: "SYSTEM" },
  { id: "appearance", label: "Global Appearance", glyph: "◐", section: "SYSTEM" },
  { id: "security", label: "Security & Access", glyph: "⛨", section: "SYSTEM" }
];

interface Props { app: App; taskService: TaskService; projectService: ProjectService; projectWorkspaceService: ProjectWorkspaceService; notesService: VaultNotesService; boardService: BoardService; timeTrackingService: TimeTrackingService; dashboardService: DashboardService; activityHistoryService: ActivityHistoryService; dataHealthService: DataHealthService; crmService: CrmService; globalGoalsService: GlobalGoalsService; habitService: HabitService; reviewService: ReviewService; ankiImportService: AnkiImportService; writingRhythmService: WritingRhythmService; onOpenWritingFile: (path: string) => void; appearanceSettings: AppearanceSettings; workspaceSkin: WorkspaceSkinId; onSaveWorkspaceSkin: (skinId: WorkspaceSkinId) => Promise<void>; onSaveAppearanceSettings: (settings: AppearanceSettings) => Promise<void>; telemetrySettings: WorkspaceTelemetrySettings; onSaveTelemetrySettings: (settings: WorkspaceTelemetrySettings) => Promise<void>; astronomyLocation: AstronomyLocation | null; onSaveAstronomyLocation: (location: AstronomyLocation | null) => Promise<void>; workspaceLockService: WorkspaceLockService; brandLogoUrl: string; sanctuaryBackgroundUrl: string; emeraldCitadelPanoramaUrl: string; emeraldCitadelFrameUrl: string; emeraldCitadelPillarUrl: string; emeraldCitadelLanternUrl: string; initialCustomBackgroundUrl: string | null; onCustomBackgroundPreviewChange: (url: string | null) => void; onUploadAppearanceBackground: (file: File) => Promise<{ path: string; url: string }>; onDeleteAppearanceBackground: (path: string) => Promise<void>; objectGraphService: ObjectGraphService; vaultGraphService: VaultGraphService; objectGraphSettings: ObjectGraphSettings; onSaveObjectGraphSettings: (settings: ObjectGraphSettings) => Promise<void>; graphAnalyticsHistory: ObjectGraphAnalyticsHistory; onSaveGraphAnalyticsHistory: (history: ObjectGraphAnalyticsHistory) => Promise<void>; }

export function TaskWorkspaceApp({ app, taskService, projectService, projectWorkspaceService, notesService, boardService, timeTrackingService, dashboardService, activityHistoryService, dataHealthService, crmService, globalGoalsService, habitService, reviewService, ankiImportService, writingRhythmService, onOpenWritingFile, appearanceSettings: initialAppearanceSettings, workspaceSkin: initialWorkspaceSkin, onSaveWorkspaceSkin, onSaveAppearanceSettings, telemetrySettings: initialTelemetrySettings, onSaveTelemetrySettings, astronomyLocation: initialAstronomyLocation, onSaveAstronomyLocation, workspaceLockService, brandLogoUrl, sanctuaryBackgroundUrl, emeraldCitadelPanoramaUrl, emeraldCitadelFrameUrl, emeraldCitadelPillarUrl, emeraldCitadelLanternUrl, initialCustomBackgroundUrl, onCustomBackgroundPreviewChange, onUploadAppearanceBackground, onDeleteAppearanceBackground, objectGraphService, vaultGraphService, objectGraphSettings: initialObjectGraphSettings, onSaveObjectGraphSettings, graphAnalyticsHistory, onSaveGraphAnalyticsHistory }: Props) {
  const [activeModule, setActiveModule] = useState<ModuleId>("overview");
  const [objectGraphSettings, setObjectGraphSettings] = useState<ObjectGraphSettings>(initialObjectGraphSettings);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Awaited<ReturnType<VaultNotesService["listAllNotes"]>>>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [projectGoals, setProjectGoals] = useState<ProjectGoal[]>([]);
  const [globalGoals, setGlobalGoals] = useState<GlobalGoal[]>([]);
  const [activityRecords, setActivityRecords] = useState<ActivityRecord[]>([]);
  const [boards, setBoards] = useState<Board[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [taskTagLinks, setTaskTagLinks] = useState<TaskTag[]>([]);
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>([]);
  const [priorities, setPriorities] = useState<PriorityDefinition[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [writingRhythmData, setWritingRhythmData] = useState<WritingRhythmData>(() => writingRhythmService.getSnapshot());
  const [astronomyLocation, setAstronomyLocation] = useState<AstronomyLocation | null>(initialAstronomyLocation);
  const persistAstronomyLocation = async (location: AstronomyLocation | null): Promise<void> => {
    await onSaveAstronomyLocation(location);
    setAstronomyLocation(location);
  };
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [graphFocusGoalId, setGraphFocusGoalId] = useState<string | null>(null);
  const [graphFocusHabitId, setGraphFocusHabitId] = useState<string | null>(null);
  const [graphFocusBoardId, setGraphFocusBoardId] = useState<string | null>(null);
  const [graphFocusProjectGoalId, setGraphFocusProjectGoalId] = useState<string | null>(null);
  const [graphFocusMilestoneId, setGraphFocusMilestoneId] = useState<string | null>(null);
  const [graphFocusCrmObject, setGraphFocusCrmObject] = useState<{ type: "contact" | "company" | "deal" | "activity"; id: string } | null>(null);
  const [projectInitialTab, setProjectInitialTab] = useState<"overview" | "tasks" | "goals" | "milestones" | "crm" | "fields" | "metrics" | "team" | "notes">("tasks");
  const [projectInitialCrmAction, setProjectInitialCrmAction] = useState<"contact" | "company" | "activity" | null>(null);
  const [search, setSearch] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [composerProjectId, setComposerProjectId] = useState<string | null>(null);
  const [composerDueDate, setComposerDueDate] = useState<string | null>(null);
  const [showComposer, setShowComposer] = useState(false);
  const [showProjectComposer, setShowProjectComposer] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDescription, setNewProjectDescription] = useState("");
  const [newProjectColor, setNewProjectColor] = useState("#827aff");
  const [showBoardComposer, setShowBoardComposer] = useState(false);
  const [newBoardName, setNewBoardName] = useState("");
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [quickNoteTitle, setQuickNoteTitle] = useState("");
  const [topbarMenu, setTopbarMenu] = useState<"shortcuts" | "more" | null>(null);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showQuickLauncher, setShowQuickLauncher] = useState(false);
  const [topbarNow, setTopbarNow] = useState(() => Date.now());
  const quickNoteInputRef = useRef<HTMLInputElement>(null);
  const topbarRootRef = useRef<HTMLElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedAppearanceSettings, setSavedAppearanceSettings] = useState<AppearanceSettings>(initialAppearanceSettings);
  const [appearanceDraft, setAppearanceDraft] = useState<AppearanceSettings>(initialAppearanceSettings);
  const [workspaceSkin, setWorkspaceSkin] = useState<WorkspaceSkinId>(initialWorkspaceSkin);
  const [customBackgroundUrl, setCustomBackgroundUrl] = useState<string | null>(initialCustomBackgroundUrl);
  const [savedCustomBackgroundUrl, setSavedCustomBackgroundUrl] = useState<string | null>(initialCustomBackgroundUrl);
  const [telemetrySettings, setTelemetrySettings] = useState<WorkspaceTelemetrySettings>(initialTelemetrySettings);
  const appearanceStyle = useMemo(() => appearanceToCssVariables(appearanceDraft) as unknown as React.CSSProperties, [appearanceDraft]);
  // Built-in skin resources are embedded as data URLs by esbuild, so community
  // installs do not depend on separate files beside main.js. Only user-uploaded
  // custom backgrounds remain runtime resources resolved by Obsidian's adapter.
  const skinAwareAppearanceStyle = useMemo(() => ({
    ...appearanceStyle,
    "--ec-panorama-image": `url(${JSON.stringify(emeraldCitadelPanoramaUrl)})`,
    "--ec-frame-image": `url(${JSON.stringify(emeraldCitadelFrameUrl)})`,
    "--ec-pillar-image": `url(${JSON.stringify(emeraldCitadelPillarUrl)})`,
    "--ec-lantern-image": `url(${JSON.stringify(emeraldCitadelLanternUrl)})`
  }) as React.CSSProperties, [appearanceStyle, emeraldCitadelPanoramaUrl, emeraldCitadelFrameUrl, emeraldCitadelPillarUrl, emeraldCitadelLanternUrl]);
  const updateCustomBackgroundPreview = (url: string | null) => {
    setCustomBackgroundUrl(url);
    onCustomBackgroundPreviewChange(url);
  };
  const updateTelemetrySettings = (next: WorkspaceTelemetrySettings) => {
    setTelemetrySettings(next);
    void onSaveTelemetrySettings(next).catch((cause) => setError(cause instanceof Error ? cause.message : "Telemetry preferences could not be saved."));
  };

  const persistObjectGraphSettings = async (next: ObjectGraphSettings): Promise<void> => {
    await onSaveObjectGraphSettings(next);
    setObjectGraphSettings(next);
  };

  const refreshWorkspace = async () => {
    try {
      const [rows, projectRows, boardRows, statusRows, priorityRows, tagRows, tagLinks, timeRows, milestoneRows, projectGoalRows, goalRows, activityRows] = await Promise.all([
        taskService.listTasks(), projectService.listProjects(), boardService.listBoards(), taskService.listStatuses(),
        taskService.listPriorities(), taskService.listTags(), taskService.listAllTaskTags(), timeTrackingService.listEntries(),
        projectWorkspaceService.listAllMilestones(), projectWorkspaceService.listAllGoals(), globalGoalsService.list(), activityHistoryService.listTaskStatusChanges(5000)
      ]);
      setTasks(rows);
      setProjects(projectRows);
      setMilestones(milestoneRows);
      setProjectGoals(projectGoalRows);
      setGlobalGoals(goalRows);
      setActivityRecords(activityRows);
      setBoards(boardRows);
      setStatuses(statusRows);
      setPriorities(priorityRows);
      setTags(tagRows);
      setTaskTagLinks(tagLinks);
      setTimeEntries(timeRows);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load workspace data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const [rows, projectRows, boardRows, statusRows, priorityRows, tagRows, tagLinks, timeRows, milestoneRows, projectGoalRows, goalRows, activityRows] = await Promise.all([
          taskService.listTasks(), projectService.listProjects(), boardService.listBoards(), taskService.listStatuses(),
          taskService.listPriorities(), taskService.listTags(), taskService.listAllTaskTags(), timeTrackingService.listEntries(),
          projectWorkspaceService.listAllMilestones(), projectWorkspaceService.listAllGoals(), globalGoalsService.list(), activityHistoryService.listTaskStatusChanges(5000)
        ]);
        if (active) {
          setTasks(rows); setProjects(projectRows); setMilestones(milestoneRows); setProjectGoals(projectGoalRows); setGlobalGoals(goalRows); setActivityRecords(activityRows);
          setBoards(boardRows); setStatuses(statusRows); setPriorities(priorityRows); setTags(tagRows); setTaskTagLinks(tagLinks); setTimeEntries(timeRows); setError(null);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load workspace data.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void refresh();
    const unsubscribeTasks = taskService.subscribe(() => { void refresh(); });
    const unsubscribeProjects = projectService.subscribe(() => { void refresh(); });
    const unsubscribeBoards = boardService.subscribe(() => { void refresh(); });
    const unsubscribeTime = timeTrackingService.subscribe(() => { void refresh(); });
    const unsubscribeGoals = globalGoalsService.subscribe(() => { void refresh(); });
    const refreshNotes = () => { void notesService.listAllNotes().then((rows) => { if (active) setNotes(rows); }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load note index."); }); };
    refreshNotes();
    const unsubscribeNotes = notesService.subscribe(refreshNotes);
    return () => { active = false; unsubscribeTasks(); unsubscribeProjects(); unsubscribeBoards(); unsubscribeTime(); unsubscribeGoals(); unsubscribeNotes(); };
  }, [taskService, projectService, projectWorkspaceService, boardService, timeTrackingService, globalGoalsService, activityHistoryService, notesService]);

  useEffect(() => {
    setWritingRhythmData(writingRhythmService.getSnapshot());
    return writingRhythmService.subscribe(setWritingRhythmData);
  }, [writingRhythmService]);

  useEffect(() => {
    const openLauncher = () => setShowQuickLauncher(true);
    window.addEventListener("achernus:open-quick-launcher", openLauncher);
    return () => window.removeEventListener("achernus:open-quick-launcher", openLauncher);
  }, []);

  const completedStatusIds = useMemo(() => new Set(statuses.filter((status) => status.isCompleted).map((status) => status.id)), [statuses]);
  const sidebarTaskProgress = useMemo(() => getTaskCompletionSummary(tasks, completedStatusIds), [tasks, completedStatusIds]);
  const runningTimeEntry = useMemo(() => timeEntries.find((entry) => entry.endedAt === null) ?? null, [timeEntries]);
  const topbarTimerLabel = useMemo(() => runningTimeEntry ? formatTopbarDuration(topbarNow - runningTimeEntry.startedAt) : "00:00", [runningTimeEntry, topbarNow]);
  const globalSearchResults = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (query.length < 2) return { tasks: [] as Task[], projects: [] as Project[], notes: [] as typeof notes };
    return {
      tasks: tasks.filter((task) => task.archivedAt === null && `${task.issueKey ?? ""} ${task.title} ${task.description}`.toLowerCase().includes(query)).slice(0, 5),
      projects: projects.filter((project) => project.archivedAt === null && `${project.name} ${project.description}`.toLowerCase().includes(query)).slice(0, 4),
      notes: notes.filter((note) => `${note.title} ${note.category} ${note.tags.join(" ")}`.toLowerCase().includes(query)).slice(0, 4)
    };
  }, [search, tasks, projects, notes]);
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;
  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    let rows = tasks.filter((task) => task.archivedAt === null);
    if (activeModule === "inbox") rows = rows.filter((task) => task.status === "inbox");
    if (query) rows = rows.filter((task) => `${task.issueKey ?? ""} ${task.title} ${task.description}`.toLowerCase().includes(query));
    return rows;
  }, [tasks, search, activeModule]);
  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase();
    const rows = projects;
    return query ? rows.filter((project) => `${project.name} ${project.description}`.toLowerCase().includes(query)) : rows;
  }, [projects, search]);

  const currentItem = NAV_ITEMS.find((item) => item.id === activeModule) ?? NAV_ITEMS[0];

  useEffect(() => {
    if (!runningTimeEntry) return;
    const timer = window.setInterval(() => setTopbarNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [runningTimeEntry?.id, runningTimeEntry?.startedAt]);

  useEffect(() => {
    const handleOutsidePointer = (event: MouseEvent) => {
      if (topbarRootRef.current && !topbarRootRef.current.contains(event.target as Node)) {
        setTopbarMenu(null);
        setShowGlobalSearch(false);
      }
    };
    document.addEventListener("mousedown", handleOutsidePointer);
    return () => document.removeEventListener("mousedown", handleOutsidePointer);
  }, []);

  useEffect(() => {
    const handleShortcut = (event: WindowEventMap["keydown"]) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.querySelector<HTMLInputElement>(".tw-topbar-search input")?.focus();
      }
      if (event.key === "Escape") {
        setTopbarMenu(null);
        setShowGlobalSearch(false);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const saveWorkspaceSkin = async (skinId: WorkspaceSkinId) => {
    const previous = workspaceSkin;
    setWorkspaceSkin(skinId);
    try {
      await onSaveWorkspaceSkin(skinId);
    } catch (cause) {
      setWorkspaceSkin(previous);
      throw cause;
    }
  };
  const saveAppearance = async (settings: AppearanceSettings) => {
    await onSaveAppearanceSettings(settings);
    setSavedAppearanceSettings(settings);
    setAppearanceDraft(settings);
    setSavedCustomBackgroundUrl(settings.customBackgroundPath ? customBackgroundUrl : null);
  };
  const discardAppearanceDraft = () => {
    const pendingPath = appearanceDraft.customBackgroundPath;
    if (pendingPath && pendingPath !== savedAppearanceSettings.customBackgroundPath) {
      void onDeleteAppearanceBackground(pendingPath).catch(() => undefined);
    }
    setAppearanceDraft(savedAppearanceSettings);
    updateCustomBackgroundPreview(savedCustomBackgroundUrl);
  };
  const selectTask = (id: string) => { setSelectedTaskId(id); };
  const selectProject = (id: string) => { setSelectedTaskId(null); setSelectedProjectId(id); setProjectInitialTab("tasks"); setProjectInitialCrmAction(null); };
  const openGraphNode = (node: ObjectGraphNode) => {
    setSearch(""); setSelectedTaskId(null); setSelectedProjectId(null);
    if (node.type === "task") {
      if (!tasks.some((task) => task.id === node.recordId)) { setError("This task is no longer available. Refresh Qubit Graph and try again."); return; }
      setActiveModule("tasks"); setSelectedTaskId(node.recordId); return;
    }
    if (node.type === "project") {
      if (!projects.some((project) => project.id === node.recordId)) { setError("This project is no longer available. Refresh Qubit Graph and try again."); return; }
      setProjectInitialTab("tasks"); setProjectInitialCrmAction(null); setActiveModule("projects"); setSelectedProjectId(node.recordId); return;
    }
    if (node.type === "goal") { setGraphFocusGoalId(node.recordId); setActiveModule("goals"); return; }
    if (node.type === "habit") { setGraphFocusHabitId(node.recordId); setActiveModule("habits"); return; }
    if (node.type === "board") { setGraphFocusBoardId(node.recordId); setActiveModule("boards"); return; }
    if (node.type === "crm-contact" || node.type === "crm-company" || node.type === "crm-deal" || node.type === "crm-activity") {
      const type = node.type === "crm-contact" ? "contact" : node.type === "crm-company" ? "company" : node.type === "crm-deal" ? "deal" : "activity";
      setGraphFocusCrmObject({ type, id: node.recordId });
      setActiveModule("crm");
      return;
    }
    if (node.type === "project-goal" || node.type === "milestone") {
      const projectId = node.contextId;
      if (!projectId || !projects.some((project) => project.id === projectId)) { setError("The parent project for this object is no longer available."); return; }
      setProjectInitialTab(node.type === "project-goal" ? "goals" : "milestones");
      setProjectInitialCrmAction(null);
      setSelectedProjectId(projectId);
      if (node.type === "project-goal") setGraphFocusProjectGoalId(node.recordId);
      else setGraphFocusMilestoneId(node.recordId);
      setActiveModule("projects");
      return;
    }
    if (node.type === "note" && node.source === "vault") onOpenWritingFile(node.recordId);
  };
  const openProjectCrmAction = (id: string, action: "contact" | "company" | "activity") => {
    setSelectedTaskId(null); setSelectedProjectId(id); setProjectInitialTab("crm"); setProjectInitialCrmAction(action); setActiveModule("projects"); setSearch("");
  };
  const openTaskComposer = (projectId: string | null = null, dueDate: string | null = null) => {
    setComposerProjectId(projectId);
    setComposerDueDate(dueDate);
    setNewTitle("");
    setShowComposer(true);
  };

  const createTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newTitle.trim()) return;
    try {
      const task = await taskService.createTask({
        title: newTitle,
        status: activeModule === "inbox" ? "inbox" : "todo",
        projectId: composerProjectId,
        dueAt: composerDueDate ? dateInputToTimestamp(composerDueDate) : null
      });
      setNewTitle(""); setShowComposer(false); setComposerProjectId(null); setComposerDueDate(null);
      selectTask(task.id);
      await refreshWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create task.");
    }
  };

  const createProject = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newProjectName.trim()) return;
    try {
      const project = await projectService.createProject({
        name: newProjectName,
        description: newProjectDescription,
        color: newProjectColor
      });
      setNewProjectName(""); setNewProjectDescription(""); setNewProjectColor("#827aff");
      setShowProjectComposer(false); setActiveModule("projects"); setSearch("");
      selectProject(project.id);
      await refreshWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create project.");
    }
  };

  const createBoard = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newBoardName.trim()) return;
    try {
      await boardService.createBoard(newBoardName, statuses);
      setNewBoardName(""); setShowBoardComposer(false); setActiveModule("boards"); setSearch("");
      await refreshWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create board.");
    }
  };

  const toggleTask = async (task: Task) => {
    const next = completedStatusIds.has(task.status) ? "todo" : "done";
    await taskService.setTaskStatus(task.id, next);
    await refreshWorkspace();
  };

  const scheduleTaskOnDate = async (taskId: string, day: Date, hour?: number, allDay = false) => {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) throw new Error("This task no longer exists.");
    const patch = getSchedulePatchForDate(task, day, { hour, allDay, defaultDurationMinutes: 30 });
    await taskService.updateTask(task.id, patch);
    await refreshWorkspace();
  };

  const deleteSelectedTask = async () => {
    if (!selectedTask) return;
    try {
      await taskService.deleteTask(selectedTask.id);
      setSelectedTaskId(null);
      await refreshWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete task.");
    }
  };

  const deleteSelectedProject = async () => {
    if (!selectedProject) return;
    if (!window.confirm(`Delete "${selectedProject.name}"? Its tasks will remain in the workspace but will be unassigned.`)) return;
    try {
      await projectService.deleteProject(selectedProject.id);
      setSelectedProjectId(null);
      await refreshWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete project.");
    }
  };

  const createQuickNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = quickNoteTitle.trim();
    if (!title) return;
    try {
      const note = await notesService.createNote({ projectId: null, title, category: "Quick Capture", content: "" });
      setQuickNoteTitle("");
      setTopbarMenu(null);
      setShowGlobalSearch(false);
      setActiveModule("notes");
      setSearch("");
      await notesService.openNote(note);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create quick note.");
    }
  };

  const focusQuickNote = () => {
    setTopbarMenu(null);
    quickNoteInputRef.current?.focus();
  };

  const navigateFromTopbar = (module: ModuleId) => {
    if (activeModule === "appearance" && module !== "appearance") discardAppearanceDraft();
    if (module === "appearance") { setAppearanceDraft(savedAppearanceSettings); updateCustomBackgroundPreview(savedCustomBackgroundUrl); }
    setActiveModule(module);
    setSearch("");
    setSelectedTaskId(null);
    setSelectedProjectId(null);
    setShowGlobalSearch(false);
    setTopbarMenu(null);
  };

  const openQuickTask = () => {
    setTopbarMenu(null);
    openTaskComposer(activeModule === "projects" && selectedProject ? selectedProject.id : null, activeModule === "calendar" ? toDateInput(Date.now()) : null);
  };

  const handleGlobalSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setShowGlobalSearch(false);
      setSearch("");
    }
    if (event.key === "Enter") {
      const firstTask = globalSearchResults.tasks[0];
      const firstProject = globalSearchResults.projects[0];
      const firstNote = globalSearchResults.notes[0];
      if (firstTask) { navigateFromTopbar("tasks"); selectTask(firstTask.id); }
      else if (firstProject) { navigateFromTopbar("projects"); selectProject(firstProject.id); }
      else if (firstNote) { navigateFromTopbar("notes"); void notesService.openNote(firstNote); }
    }
  };

  return (
    <div className="tw-root" data-skin={workspaceSkin} style={skinAwareAppearanceStyle}>
      {workspaceSkin === "emerald-citadel" && <div className="tw-skin-atmosphere" aria-hidden="true" />}
      {customBackgroundUrl && <div className="tw-custom-background" aria-hidden="true" style={{ backgroundImage: `url(${JSON.stringify(customBackgroundUrl)})`, opacity: appearanceDraft.backgroundImageOpacity / 100 }} />}
      <aside className={`tw-sidebar ${sidebarCompact ? "is-compact" : ""}`}>
        <div className="tw-brand">
          <img className="tw-brand-mark" src={brandLogoUrl} alt="Black Flash emblem" draggable={false} />
          {!sidebarCompact && <div className="tw-brand-copy"><strong>ACHERNUS</strong><span>����������</span></div>}
          <button className="tw-icon-button tw-collapse" onClick={() => setSidebarCompact((value) => !value)} title="Toggle sidebar" aria-label="Toggle sidebar">{sidebarCompact ? "»" : "«"}</button>
        </div>
        <div className="tw-nav-scroll">
          <div className="tw-sidebar-task-progress-wrap">
            <button
              type="button"
              className="tw-sidebar-task-progress"
              onClick={() => { setActiveModule("tasks"); setSearch(""); setSelectedTaskId(null); setSelectedProjectId(null); }}
              title={`${sidebarTaskProgress.completed} of ${sidebarTaskProgress.total} non-archived tasks completed`}
              aria-label={`Workspace task completion ${sidebarTaskProgress.percentage} percent. ${sidebarTaskProgress.completed} of ${sidebarTaskProgress.total} tasks completed. Open Task Manager.`}
            >
              <span className="tw-sidebar-task-progress-overline">WORKSPACE</span>
              <span className="tw-sidebar-task-progress-percent">{sidebarTaskProgress.percentage}<small>%</small></span>
              <span
                className="tw-sidebar-task-progress-track"
                role="progressbar"
                aria-label="Workspace task completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={sidebarTaskProgress.percentage}
              >
                <span style={{ width: `${sidebarTaskProgress.percentage}%` }} />
              </span>
              <span className="tw-sidebar-task-progress-meta">
                <span className="tw-sidebar-task-progress-count">{sidebarTaskProgress.completed}/{sidebarTaskProgress.total}</span>
                <span className="tw-sidebar-task-progress-label">{sidebarTaskProgress.total === 0 ? "NO TASKS" : "TO DO"}</span>
              </span>
            </button>
          </div>
          {["WORKSPACE", "TOOLS", "SYSTEM"].map((section) => (
            <div className="tw-nav-section" key={section}>
              {!sidebarCompact && <div className="tw-nav-heading">{section}</div>}
              {NAV_ITEMS.filter((item) => item.section === section).map((item) => (
                <button key={item.id} className={`tw-nav-item ${activeModule === item.id ? "is-active" : ""} ${item.id === "inbox" || item.id === "projects" ? "has-trailing-count" : ""}`}
                  onClick={() => { if (activeModule === "appearance" && item.id !== "appearance") discardAppearanceDraft(); if (item.id === "appearance") { setAppearanceDraft(savedAppearanceSettings); updateCustomBackgroundPreview(savedCustomBackgroundUrl); } setActiveModule(item.id); setSearch(""); setSelectedTaskId(null); setSelectedProjectId(null); setTopbarMenu(null); setShowGlobalSearch(false); }} title={sidebarCompact ? item.label : undefined}>
                  <span className="tw-nav-item-content">
                    <span className="tw-nav-glyph">{item.glyph}</span>
                    {!sidebarCompact && <span className="tw-nav-label">{item.label}</span>}
                  </span>
                  {item.id === "inbox" && !sidebarCompact && tasks.filter((task) => task.status === "inbox").length > 0 && <span className="tw-nav-count">{tasks.filter((task) => task.status === "inbox").length}</span>}
                  {item.id === "projects" && !sidebarCompact && projects.filter((project) => project.archivedAt === null).length > 0 && <span className="tw-nav-count">{projects.filter((project) => project.archivedAt === null).length}</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="tw-sidebar-footer"><span className="tw-live-dot" />{!sidebarCompact && <span>LOCAL DATABASE</span>}{!sidebarCompact && <span className="tw-sidebar-version">v2.0.0</span>}</div>
      </aside>

      <main className="tw-main">
        <header className="tw-topbar" ref={topbarRootRef}>
          <div className="tw-topbar-leading">
            <span className={`tw-topbar-status ${loading ? "is-loading" : error ? "is-error" : ""}`} title={loading ? "Loading local workspace" : error ? "Workspace needs attention" : "Local workspace ready"} />
            <button type="button" className="tw-topbar-icon-button tw-topbar-sidebar-toggle" onClick={() => setSidebarCompact((value) => !value)} title="Toggle navigation" aria-label="Toggle navigation">☰</button>
            <button type="button" className="tw-topbar-timer" onClick={() => navigateFromTopbar("time")} title={runningTimeEntry ? "Open running time entry" : "Open Time Tracking"}>
              <span aria-hidden="true">◷</span><strong>{topbarTimerLabel}</strong>
            </button>
          </div>

          <div className="tw-topbar-center">
            <div className="tw-topbar-search-wrap">
              <label className="tw-topbar-search">
                <span aria-hidden="true">⌕</span>
                <input value={search} onFocus={() => setShowGlobalSearch(true)} onChange={(event) => { setSearch(event.target.value); setShowGlobalSearch(true); }} onKeyDown={handleGlobalSearchKeyDown} placeholder="Search tasks, projects & notes..." aria-label="Search tasks, projects and notes" />
                {search ? <button type="button" title="Clear search" aria-label="Clear search" onClick={() => { setSearch(""); setShowGlobalSearch(false); }}>×</button> : <kbd>Ctrl K</kbd>}
              </label>
              {showGlobalSearch && search.trim().length >= 2 && <div className="tw-global-search-results" role="listbox" aria-label="Global search results" onMouseDown={(event) => event.preventDefault()}>
                {globalSearchResults.tasks.length > 0 && <div className="tw-global-search-group"><span>TASKS</span>{globalSearchResults.tasks.map((task) => <button type="button" key={task.id} onClick={() => { navigateFromTopbar("tasks"); selectTask(task.id); }}><b>{task.issueKey ?? "TASK"}</b><span>{task.title}</span><small>{projects.find((project) => project.id === task.projectId)?.name ?? "No project"}</small></button>)}</div>}
                {globalSearchResults.projects.length > 0 && <div className="tw-global-search-group"><span>PROJECTS</span>{globalSearchResults.projects.map((project) => <button type="button" key={project.id} onClick={() => { navigateFromTopbar("projects"); selectProject(project.id); }}><b>▦</b><span>{project.name}</span><small>Project</small></button>)}</div>}
                {globalSearchResults.notes.length > 0 && <div className="tw-global-search-group"><span>NOTES</span>{globalSearchResults.notes.map((note) => <button type="button" key={note.id} onClick={() => { navigateFromTopbar("notes"); void notesService.openNote(note); }}><b>▤</b><span>{note.title}</span><small>{note.projectId ? projects.find((project) => project.id === note.projectId)?.name ?? "Project note" : "General note"}</small></button>)}</div>}
                {globalSearchResults.tasks.length + globalSearchResults.projects.length + globalSearchResults.notes.length === 0 && <div className="tw-global-search-empty">No matching tasks, projects or notes.</div>}
              </div>}
            </div>
          </div>

          <div className="tw-topbar-actions">
            {workspaceLockService.hasPassword() && <button type="button" className="tw-topbar-icon-button tw-topbar-lock" onClick={() => workspaceLockService.lock()} title="Lock Achernus" aria-label="Lock Achernus">⌑</button>}
            <form className="tw-topbar-quick-note" onSubmit={(event) => void createQuickNote(event)}>
              <input ref={quickNoteInputRef} value={quickNoteTitle} onChange={(event) => setQuickNoteTitle(event.target.value)} placeholder="Quick note..." aria-label="Quick note title" maxLength={120} />
              <button type="submit" disabled={!quickNoteTitle.trim()} title="Create and open note" aria-label="Create quick note">↵</button>
            </form>
            <div className="tw-topbar-menu-wrap">
              <button type="button" className={`tw-topbar-icon-button tw-topbar-cube ${topbarMenu === "shortcuts" ? "is-active" : ""}`} onClick={() => setTopbarMenu((menu) => menu === "shortcuts" ? null : "shortcuts")} title="Quick actions" aria-label="Open quick actions" aria-expanded={topbarMenu === "shortcuts"}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.3 20 7.8v8.4l-8 4.5-8-4.5V7.8l8-4.5Z"/><path d="M4.3 7.9 12 12.2l7.7-4.3M12 12.2v8.1M8.1 5.5l7.9 4.4"/></svg>
              </button>
              {topbarMenu === "shortcuts" && <div className="tw-topbar-popover tw-shortcuts-popover">
                <div className="tw-topbar-popover-heading">QUICK CREATE</div>
                <button type="button" onClick={openQuickTask}><span>＋</span><strong>New task</strong><kbd>UVO</kbd></button>
                <button type="button" onClick={() => { setTopbarMenu(null); setShowProjectComposer(true); }}><span>▦</span><strong>New project</strong></button>
                <button type="button" onClick={() => { setTopbarMenu(null); setNewBoardName(""); setShowBoardComposer(true); }}><span>▤</span><strong>New board</strong></button>
                <button type="button" onClick={focusQuickNote}><span>✎</span><strong>Quick note</strong></button>
                <div className="tw-topbar-popover-divider" />
                <div className="tw-topbar-popover-heading">GO TO</div>
                <button type="button" onClick={() => navigateFromTopbar("gantt")}><span>⌁</span><strong>Gantt</strong></button>
                <button type="button" onClick={() => navigateFromTopbar("crm")}><span>◈</span><strong>CRM</strong></button>
                <button type="button" onClick={() => navigateFromTopbar("goals")}><span>◎</span><strong>Global Goals</strong></button>
                <button type="button" onClick={() => navigateFromTopbar("notes")}><span>▤</span><strong>General Notes</strong></button>
              </div>}
            </div>
            <button type="button" className="tw-topbar-icon-button tw-topbar-appearance" onClick={() => navigateFromTopbar("appearance")} title="Global Appearance" aria-label="Open Global Appearance">☼</button>
            <div className="tw-topbar-menu-wrap">
              <button type="button" className={`tw-topbar-icon-button tw-topbar-more ${topbarMenu === "more" ? "is-active" : ""}`} onClick={() => setTopbarMenu((menu) => menu === "more" ? null : "more")} title="More" aria-label="More workspace actions" aria-expanded={topbarMenu === "more"}>⋮</button>
              {topbarMenu === "more" && <div className="tw-topbar-popover tw-more-popover">
                <div className="tw-topbar-popover-heading">WORKSPACE</div>
                <button type="button" onClick={() => { setTopbarMenu(null); setShowQuickLauncher(true); }}><span>⌘</span><strong>Quick Launcher</strong><kbd>⇧K</kbd></button>
                <button type="button" onClick={() => navigateFromTopbar("pages")}><span>▣</span><strong>Achernus Browser</strong></button>
                <button type="button" onClick={() => navigateFromTopbar("studio")}><span>⚙</span><strong>Workspace Studio</strong></button>
                <button type="button" onClick={() => navigateFromTopbar("activity")}><span>◷</span><strong>Activity History</strong></button>
                <button type="button" onClick={() => navigateFromTopbar("health")}><span>⌁</span><strong>Data Health</strong></button>
                <div className="tw-topbar-popover-divider" />
                <button type="button" onClick={() => { setTopbarMenu(null); setSidebarCompact((value) => !value); }}><span>☰</span><strong>{sidebarCompact ? "Expand sidebar" : "Collapse sidebar"}</strong></button>
              </div>}
            </div>
            <CommunityFeedback />
          </div>
        </header>

        <div className={`tw-content ${selectedTask ? "has-inspector" : ""}`}>
          <section className="tw-canvas">
            {error && <div className="tw-error" role="alert">{error}<button type="button" className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}
            {activeModule === "overview" && <OverviewView tasks={tasks} projects={projects} completedStatusIds={completedStatusIds} statuses={statuses} priorities={priorities} timeEntries={timeEntries} projectWorkspaceService={projectWorkspaceService} loading={loading} onNavigate={setActiveModule} onSelectProject={(id) => { selectProject(id); setActiveModule("projects"); }} onSelectTask={selectTask} onCreateTask={(projectId) => openTaskComposer(projectId ?? null)} onCreateProject={() => setShowProjectComposer(true)} onProjectCrmAction={openProjectCrmAction} writingRhythmData={writingRhythmData} onSetWritingGoal={(value) => writingRhythmService.setDailyGoal(value)} onSetWritingUnit={(unit) => writingRhythmService.setUnit(unit)} onOpenWritingFile={onOpenWritingFile} astronomyLocation={astronomyLocation} onSaveAstronomyLocation={persistAstronomyLocation} />}
            {activeModule === "entropy-garden" && <EntropyGardenView />}
            {activeModule === "sanctuary" && (
              <SanctuaryView
                tasks={tasks}
                projects={projects}
                milestones={milestones}
                projectGoals={projectGoals}
                globalGoals={globalGoals}
                activityRecords={activityRecords}
                timeEntries={timeEntries}
                statuses={statuses}
                onNavigate={(module) => { setActiveModule(module); setSearch(""); setSelectedTaskId(null); setSelectedProjectId(null); }}
                onSelectTask={selectTask}
                onSelectProject={(id) => { setSelectedTaskId(null); setSelectedProjectId(id); setProjectInitialTab("milestones"); setProjectInitialCrmAction(null); setActiveModule("projects"); setSearch(""); }}
                sanctuaryBackgroundUrl={sanctuaryBackgroundUrl}
              />
            )}
            {(activeModule === "tasks" || activeModule === "inbox") && <TaskManagerView title={activeModule === "inbox" ? "Inbox" : "Tasks"} subtitle={activeModule === "inbox" ? "Capture tasks before organizing them." : "Manage and organize all your tasks in one place."} tasks={filteredTasks} projects={projects} tags={tags} taskTagLinks={taskTagLinks} completedStatusIds={completedStatusIds} statuses={statuses} priorities={priorities} projectWorkspaceService={projectWorkspaceService} taskService={taskService} loading={loading} onToggle={(task) => { void toggleTask(task); }} onSelect={selectTask} onCreate={() => openTaskComposer()} onRefresh={refreshWorkspace} />}
            {activeModule === "projects" && !selectedProject && <ProjectManager projects={filteredProjects} tasks={tasks} completedStatusIds={completedStatusIds} loading={loading} onSelect={selectProject} onCreate={() => setShowProjectComposer(true)} />}
            {activeModule === "projects" && selectedProject && <ProjectDashboard project={selectedProject} notesService={notesService} tasks={tasks} statuses={statuses} priorities={priorities} projectService={projectService} projectWorkspaceService={projectWorkspaceService} taskService={taskService} initialTab={projectInitialTab} initialCrmAction={projectInitialCrmAction ?? undefined} onInitialActionHandled={() => setProjectInitialCrmAction(null)} initialProjectGoalId={graphFocusProjectGoalId} initialMilestoneId={graphFocusMilestoneId} onInitialObjectHandled={() => { setGraphFocusProjectGoalId(null); setGraphFocusMilestoneId(null); }} onBack={() => { setSelectedProjectId(null); setSelectedTaskId(null); }} onRefresh={refreshWorkspace} onSelectTask={selectTask} onDelete={() => void deleteSelectedProject()} />}
            {activeModule === "goals" && <GlobalGoalsView service={globalGoalsService} projectWorkspaceService={projectWorkspaceService} projects={projects} tasks={tasks} statuses={statuses} onSelectProject={(id, tab) => { setSelectedTaskId(null); setSelectedProjectId(id); setProjectInitialTab(tab ?? "tasks"); setProjectInitialCrmAction(null); setActiveModule("projects"); setSearch(""); }} onSelectTask={selectTask} initialGoalId={graphFocusGoalId} onInitialGoalHandled={() => setGraphFocusGoalId(null)} />}
            {activeModule === "habits" && <HabitsView service={habitService} initialHabitId={graphFocusHabitId} onInitialHabitHandled={() => setGraphFocusHabitId(null)} />}
            {activeModule === "review" && <ReviewView service={reviewService} ankiImportService={ankiImportService} notes={notes} projects={projects} onOpenNote={onOpenWritingFile} />}
            {activeModule === "calendar" && <CalendarView tasks={tasks} projects={projects} statuses={statuses} priorities={priorities} search={search} onSelectTask={selectTask} onCreateTask={(date) => openTaskComposer(null, date)} onScheduleTask={scheduleTaskOnDate} onCreateTimedTask={async (title, startAt, dueAt) => { await taskService.createTask({ title, status: "todo", projectId: null, startAt, dueAt }); await refreshWorkspace(); }} onUpdateTimedTask={async (taskId, patch) => { await taskService.updateTask(taskId, patch); await refreshWorkspace(); }} />}
            {activeModule === "gantt" && <GanttView tasks={tasks} projects={projects} statuses={statuses} priorities={priorities} search={search} onSelectTask={selectTask} onCreateTask={() => openTaskComposer()} onUpdateTask={async (id, patch) => { await taskService.updateTask(id, patch); await refreshWorkspace(); }} /> }
            {activeModule === "time" && <TimeManagementView tasks={tasks} projects={projects} entries={timeEntries} statuses={statuses} priorities={priorities} timeTrackingService={timeTrackingService} search={search} onSelectTask={selectTask} workspaceSkin={workspaceSkin} />}
            {activeModule === "analytics" && <AnalyticsView tasks={tasks} projects={projects} entries={timeEntries} statuses={statuses} priorities={priorities} search={search} onSelectTask={selectTask} />}
            {activeModule === "pages" && <WorkspaceStudio browserMode dashboardService={dashboardService} crmService={crmService} projectWorkspaceService={projectWorkspaceService} tasks={tasks} projects={projects} statuses={statuses} priorities={priorities} timeEntries={timeEntries} onSelectTask={selectTask} onNavigateToOverview={() => { setSelectedTaskId(null); setSelectedProjectId(null); setActiveModule("overview"); setSearch(""); }} onNavigateToCrm={() => { setSelectedTaskId(null); setActiveModule("crm"); setSearch(""); }} />}
            {activeModule === "studio" && <WorkspaceStudio dashboardService={dashboardService} crmService={crmService} projectWorkspaceService={projectWorkspaceService} tasks={tasks} projects={projects} statuses={statuses} priorities={priorities} timeEntries={timeEntries} onSelectTask={selectTask} onNavigateToCrm={() => { setSelectedTaskId(null); setActiveModule("crm"); setSearch(""); }} />}
            {activeModule === "security" && <WorkspaceSecurityView lockService={workspaceLockService} />}
            {activeModule === "activity" && <ActivityHistoryView service={activityHistoryService} />}
            {activeModule === "health" && <DataHealthView service={dataHealthService} />}
            {activeModule === "object-graph" && <ObjectGraphView service={objectGraphService} vaultService={vaultGraphService} settings={objectGraphSettings} onChangeSettings={persistObjectGraphSettings} onOpenNode={openGraphNode} graphAnalyticsHistory={graphAnalyticsHistory} onSaveGraphAnalyticsHistory={onSaveGraphAnalyticsHistory} />}
            {activeModule === "crm" && <CrmView service={crmService} projects={projects.filter((project) => project.archivedAt === null)} tasks={tasks} onSelectProject={(id) => { selectProject(id); setActiveModule("projects"); }} onSelectTask={selectTask} initialObject={graphFocusCrmObject} onInitialObjectHandled={() => setGraphFocusCrmObject(null)} />}
            {activeModule === "notes" && <GeneralNotesView service={notesService} projects={projects} onOpenProject={(projectId) => { setSelectedTaskId(null); setSelectedProjectId(projectId); setProjectInitialTab("notes"); setProjectInitialCrmAction(null); setActiveModule("projects"); setSearch(""); }} />}
            {activeModule === "notes-dashboard" && <NotesDashboardView service={notesService} projects={projects} onOpenProject={(projectId) => { setSelectedTaskId(null); setSelectedProjectId(projectId); setProjectInitialTab("notes"); setProjectInitialCrmAction(null); setActiveModule("projects"); setSearch(""); }} />}
            {activeModule === "appearance" && <AppearanceView value={appearanceDraft} savedValue={savedAppearanceSettings} activeSkin={workspaceSkin} onSelectSkin={saveWorkspaceSkin} backgroundImageUrl={customBackgroundUrl} savedBackgroundImageUrl={savedCustomBackgroundUrl} onBackgroundPreviewChange={updateCustomBackgroundPreview} onUploadBackground={onUploadAppearanceBackground} onDeleteBackground={onDeleteAppearanceBackground} onChange={setAppearanceDraft} onSave={saveAppearance} />}
            {activeModule === "boards" && <BoardManager boards={boards} tasks={tasks} projects={projects.filter((project) => project.archivedAt === null)} statuses={statuses} priorities={priorities} tags={tags} taskTagLinks={taskTagLinks} search={search} boardService={boardService} taskService={taskService} initialBoardId={graphFocusBoardId} onInitialBoardHandled={() => setGraphFocusBoardId(null)} onSelectTask={selectTask} onCreateBoard={() => { setNewBoardName(""); setShowBoardComposer(true); }} onRefresh={refreshWorkspace} />}
            {!( ["overview", "sanctuary", "tasks", "pages", "inbox", "gantt", "entropy-garden", "projects", "goals", "habits", "review", "crm", "calendar", "boards", "time", "analytics", "studio", "activity", "health", "appearance", "security", "notes", "notes-dashboard", "object-graph"] as ModuleId[]).includes(activeModule) && <ModulePlaceholder module={currentItem.label} />}
          </section>

          {selectedTask && <TaskEditor task={selectedTask} tasks={tasks} projects={projects.filter((project) => project.archivedAt === null || project.id === selectedTask.projectId)} taskService={taskService} onClose={() => setSelectedTaskId(null)} onSaved={refreshWorkspace} onDelete={() => void deleteSelectedTask()} onSelectTask={selectTask} />}
        </div>
        <WorkspaceTelemetryBar
          activeModule={activeModule}
          workspaceName={app.vault.getName()}
          tasks={tasks}
          projects={projects}
          milestones={milestones}
          projectGoals={projectGoals}
          globalGoals={globalGoals}
          activityRecords={activityRecords}
          timeEntries={timeEntries}
          statuses={statuses}
          settings={telemetrySettings}
          onSettingsChange={updateTelemetrySettings}
          onNavigate={(module) => navigateFromTopbar(module)}
          onSelectProject={(id) => { setSelectedTaskId(null); setSelectedProjectId(id); setProjectInitialTab("milestones"); setProjectInitialCrmAction(null); setActiveModule("projects"); setSearch(""); }}
          onSelectTask={selectTask}
        />
      </main>

      {showComposer && (
        <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setShowComposer(false); setComposerProjectId(null); setComposerDueDate(null); } }}>
          <form className="tw-composer" onSubmit={(event) => { void createTask(event); }}>
            <div className="tw-composer-top"><span>QUICK CAPTURE</span><button type="button" className="tw-icon-button" onClick={() => { setShowComposer(false); setComposerProjectId(null); setComposerDueDate(null); }} aria-label="Close">×</button></div>
            <h2>Create a task</h2>
            {composerProjectId && <div className="tw-context-note">Adding to {projects.find((project) => project.id === composerProjectId)?.name ?? "selected project"}</div>}
            <input autoFocus value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="What needs to get done?" maxLength={180} />
            {(composerDueDate !== null || activeModule === "calendar") && <label className="tw-field-label">Scheduled date<input className="tw-field-input" type="date" value={composerDueDate ?? toDateInput(Date.now())} onChange={(event) => setComposerDueDate(event.target.value || null)} /></label>}
            <div className="tw-composer-footer"><span>Stored in your local workspace database</span><button className="tw-primary-button" type="submit" disabled={!newTitle.trim()}>Create task</button></div>
          </form>
        </div>
      )}

      {showBoardComposer && (
        <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowBoardComposer(false); }}>
          <form className="tw-composer" onSubmit={(event) => { void createBoard(event); }}>
            <div className="tw-composer-top"><span>BOARD CREATION</span><button type="button" className="tw-icon-button" onClick={() => setShowBoardComposer(false)} aria-label="Close">×</button></div>
            <h2>Create a board</h2>
            <label className="tw-field-label">Board name<input className="tw-field-input" autoFocus value={newBoardName} onChange={(event) => setNewBoardName(event.target.value)} placeholder="e.g. Product launch" maxLength={80} required /></label>
            <p className="tw-muted-small">The board starts with your workspace statuses. You can add, remove and reorder columns afterwards.</p>
            <div className="tw-composer-footer"><span>Cards remain shared tasks.</span><button className="tw-primary-button" type="submit" disabled={!newBoardName.trim()}>Create board</button></div>
          </form>
        </div>
      )}

      {showProjectComposer && (
        <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowProjectComposer(false); }}>
          <form className="tw-composer" onSubmit={(event) => { void createProject(event); }}>
            <div className="tw-composer-top"><span>PROJECT CREATION</span><button type="button" className="tw-icon-button" onClick={() => setShowProjectComposer(false)} aria-label="Close">×</button></div>
            <h2>Create a project</h2>
            <label className="tw-field-label">Project name<input className="tw-field-input" autoFocus value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} placeholder="e.g. Website redesign" maxLength={100} required /></label>
            <label className="tw-field-label">Description<textarea className="tw-field-input tw-textarea" value={newProjectDescription} onChange={(event) => setNewProjectDescription(event.target.value)} rows={3} placeholder="What is this project about?" /></label>
            <label className="tw-field-label">Project color<input className="tw-color-input" type="color" value={newProjectColor} onChange={(event) => setNewProjectColor(event.target.value)} /></label>
            <div className="tw-composer-footer"><span>Project and task links stay local.</span><button className="tw-primary-button" type="submit" disabled={!newProjectName.trim()}>Create project</button></div>
          </form>
        </div>
      )}

      <QuickLauncher
        app={app}
        open={showQuickLauncher}
        tasks={tasks}
        projects={projects}
        notes={notes}
        taskService={taskService}
        projectService={projectService}
        notesService={notesService}
        onClose={() => setShowQuickLauncher(false)}
        onNavigate={(module) => { navigateFromTopbar(module); }}
        onOpenTask={async (id) => { setShowQuickLauncher(false); setSelectedProjectId(null); setSelectedTaskId(id); setActiveModule("tasks"); setSearch(""); await refreshWorkspace(); }}
        onOpenProject={async (id) => { setShowQuickLauncher(false); setSelectedTaskId(null); setSelectedProjectId(id); setProjectInitialTab("tasks"); setProjectInitialCrmAction(null); setActiveModule("projects"); setSearch(""); await refreshWorkspace(); }}
        onCreatedNote={() => { setShowQuickLauncher(false); setActiveModule("notes"); setSearch(""); }}
      />
    </div>
  );
}

interface TaskEditorProps {
  task: Task;
  tasks: Task[];
  projects: Project[];
  taskService: TaskService;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDelete: () => void;
  onSelectTask: (id: string) => void;
}

function TaskEditor({ task, tasks, projects, taskService, onClose, onSaved, onDelete, onSelectTask }: TaskEditorProps) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [status, setStatus] = useState(task.status);
  const [priority, setPriority] = useState(task.priority);
  const [projectId, setProjectId] = useState(task.projectId ?? "");
  const [startDate, setStartDate] = useState(toDateInput(task.startAt));
  const [dueDate, setDueDate] = useState(toDateInput(task.dueAt));
  const [startTime, setStartTime] = useState(toTimeInput(task.startAt));
  const [dueTime, setDueTime] = useState(toTimeInput(task.dueAt));
  const [recurrenceFrequency, setRecurrenceFrequency] = useState<"" | "daily" | "weekly" | "monthly" | "yearly">("");
  const [recurrenceInterval, setRecurrenceInterval] = useState("1");
  const [recurrenceEndDate, setRecurrenceEndDate] = useState("");
  const [estimate, setEstimate] = useState(task.estimatedMinutes?.toString() ?? "");
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({ ...task.customFields });
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>([]);
  const [priorities, setPriorities] = useState<PriorityDefinition[]>([]);
  const [fields, setFields] = useState<TaskFieldDefinition[]>([]);
  const [tags, setTags] = useState<Array<{ id: string; name: string; color: string | null }>>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [dependencyIds, setDependencyIds] = useState<string[]>([]);
  const [newTagName, setNewTagName] = useState("");
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [newStatusName, setNewStatusName] = useState("");
  const [newStatusCompleted, setNewStatusCompleted] = useState(false);
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldType, setNewFieldType] = useState<TaskFieldType>("text");
  const [priorityLabels, setPriorityLabels] = useState<Record<number, string>>({});
  const [priorityColors, setPriorityColors] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState(false);

  useEffect(() => {
    setTitle(task.title);
    setDescription(task.description);
    setStatus(task.status);
    setPriority(task.priority);
    setProjectId(task.projectId ?? "");
    setStartDate(toDateInput(task.startAt));
    setDueDate(toDateInput(task.dueAt));
    setStartTime(toTimeInput(task.startAt));
    setDueTime(toTimeInput(task.dueAt));
    setEstimate(task.estimatedMinutes?.toString() ?? "");
    setCustomFields({ ...task.customFields });
    setSavedMessage(false);
  }, [task.id, task.updatedAt]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [statusRows, priorityRows, fieldRows, tagRows, tagIds, dependencies, recurrence] = await Promise.all([
          taskService.listStatuses(), taskService.listPriorities(), taskService.listFieldDefinitions(),
          taskService.listTags(), taskService.listTaskTagIds(task.id), taskService.listTaskDependencies(task.id), taskService.getRecurrenceRule(task.id)
        ]);
        if (!active) return;
        setStatuses(statusRows);
        setPriorities(priorityRows);
        setFields(fieldRows);
        setTags(tagRows);
        setSelectedTagIds(tagIds);
        setDependencyIds(dependencies.map((item) => item.dependsOnTaskId));
        setRecurrenceFrequency(recurrence?.frequency ?? "");
        setRecurrenceInterval(String(recurrence?.interval ?? 1));
        setRecurrenceEndDate(toDateInput(recurrence?.endsAt ?? null));
        setPriorityLabels(Object.fromEntries(priorityRows.map((item) => [item.level, item.label])));
        setPriorityColors(Object.fromEntries(priorityRows.map((item) => [item.level, item.color])));
      } catch (cause) {
        if (active) setLocalError(cause instanceof Error ? cause.message : "Could not load task properties.");
      }
    };
    void load();
    return () => { active = false; };
  }, [task.id, taskService]);

  const subtasks = tasks.filter((item) => item.parentId === task.id && item.archivedAt === null);
  const dependencyCandidates = tasks.filter((item) => item.id !== task.id && item.archivedAt === null);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setLocalError(null);
    setSavedMessage(false);
    try {
      await taskService.validateTaskDependencies(task.id, dependencyIds);
      await taskService.updateTask(task.id, {
        title, description, priority, projectId: projectId || null,
        startAt: combineDateAndTime(startDate, startTime), dueAt: combineDateAndTime(dueDate, dueTime),
        estimatedMinutes: estimate.trim() ? Math.max(0, Number(estimate)) : null,
        customFields
      });
      if (recurrenceFrequency) {
        const endDay = recurrenceEndDate ? dateInputToTimestamp(recurrenceEndDate) : null;
        const endDate = endDay === null ? null : new Date(endDay);
        if (endDate) endDate.setHours(23, 59, 59, 999);
        const endsAt = endDate?.getTime() ?? null;
        await taskService.setRecurrenceRule(task.id, recurrenceFrequency, Number(recurrenceInterval), endsAt);
      } else {
        await taskService.deleteRecurrenceRule(task.id);
      }
      if (status !== task.status) await taskService.setTaskStatus(task.id, status);
      await taskService.setTaskTags(task.id, selectedTagIds);
      await taskService.setTaskDependencies(task.id, dependencyIds);
      for (const item of priorities) {
        const label = (priorityLabels[item.level] ?? item.label).trim();
        const color = priorityColors[item.level] ?? item.color;
        if (label && (label !== item.label || color !== item.color)) await taskService.updatePriorityDefinition(item.level, label, color);
      }
      await onSaved();
      setSavedMessage(true);
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Could not save task properties.");
    } finally {
      setSaving(false);
    }
  };

  const addTag = async () => {
    if (!newTagName.trim()) return;
    try {
      const tag = await taskService.createTag(newTagName);
      const next = Array.from(new Set([...selectedTagIds, tag.id]));
      setTags(await taskService.listTags());
      setSelectedTagIds(next);
      setNewTagName("");
      await taskService.setTaskTags(task.id, next);
      await onSaved();
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Could not add tag.");
    }
  };

  const addSubtask = async () => {
    if (!newSubtaskTitle.trim()) return;
    try {
      const child = await taskService.createTask({ title: newSubtaskTitle, parentId: task.id, status: "todo" });
      setNewSubtaskTitle("");
      await onSaved();
      onSelectTask(child.id);
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Could not create subtask.");
    }
  };

  const addStatus = async () => {
    if (!newStatusName.trim()) return;
    try {
      const created = await taskService.createStatus(newStatusName, newStatusCompleted);
      const rows = await taskService.listStatuses();
      setStatuses(rows);
      setStatus(created.id);
      setNewStatusName("");
      setNewStatusCompleted(false);
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Could not create status.");
    }
  };

  const addField = async () => {
    if (!newFieldName.trim()) return;
    try {
      const created = await taskService.createFieldDefinition(newFieldName, newFieldType);
      setFields(await taskService.listFieldDefinitions());
      setCustomFields((current) => ({ ...current, [created.key]: created.type === "checkbox" ? false : "" }));
      setNewFieldName("");
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Could not create property.");
    }
  };

  const updateCustomField = (key: string, value: unknown) => setCustomFields((current) => ({ ...current, [key]: value }));
  const removeField = async (field: TaskFieldDefinition) => {
    try {
      await taskService.deleteFieldDefinition(field.id);
      setFields(await taskService.listFieldDefinitions());
      setCustomFields((current) => { const next = { ...current }; delete next[field.key]; return next; });
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "Could not remove property.");
    }
  };

  return (
    <aside className="tw-inspector tw-task-editor">
      <div className="tw-inspector-head"><span>TASK EDITOR</span><button type="button" className="tw-icon-button" onClick={onClose} aria-label="Close task editor">×</button></div>
      <form className="tw-editor-form" onSubmit={(event) => { void save(event); }}>
        <div className="tw-inspector-body">
          <div className="tw-inspector-label">TASK DETAILS</div>
          {task.issueKey && <div className="tw-task-issue-panel"><span>PERMANENT TASK ID</span><strong>{task.issueKey}</strong></div>}
          <label className="tw-field-label">Title<input className="tw-field-input tw-title-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required /></label>
          <label className="tw-field-label">Description<textarea className="tw-field-input tw-textarea" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} placeholder="Add details, context or notes..." /></label>

          <div className="tw-editor-grid">
            <label className="tw-field-label">Status<select className="tw-field-input" value={status} onChange={(event) => setStatus(event.target.value)}>{statuses.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label className="tw-field-label">Priority<select className="tw-field-input" value={priority} onChange={(event) => setPriority(Number(event.target.value))}>{priorities.map((item) => <option key={item.level} value={item.level}>{item.label}</option>)}</select></label>
          </div>
          <label className="tw-field-label">Project<select className="tw-field-input" value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">No project</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>

          <details className="tw-editor-section">
            <summary>Customize statuses</summary>
            <div className="tw-section-content">
              <div className="tw-status-list">{statuses.map((item) => <span key={item.id} className="tw-status-chip"><i style={{ background: item.color }} />{item.label}{item.isCompleted ? " · completed" : ""}</span>)}</div>
              <div className="tw-inline-create"><input className="tw-field-input" value={newStatusName} onChange={(event) => setNewStatusName(event.target.value)} placeholder="New status name" /><button className="tw-small-button" type="button" onClick={() => void addStatus()} disabled={!newStatusName.trim()}>Add</button></div>
              <label className="tw-custom-check"><input type="checkbox" checked={newStatusCompleted} onChange={(event) => setNewStatusCompleted(event.target.checked)} />Treat this status as completed</label>
            </div>
          </details>

          <div className="tw-editor-grid">
            <label className="tw-field-label">Start date<input className="tw-field-input" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
            <label className="tw-field-label">Start time<input className="tw-field-input" type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} disabled={!startDate} /></label>
            <label className="tw-field-label">Due date<input className="tw-field-input" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
            <label className="tw-field-label">Due time<input className="tw-field-input" type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} disabled={!dueDate} /></label>
          </div>
          <label className="tw-field-label">Estimated time (minutes)<input className="tw-field-input" type="number" min="0" step="5" value={estimate} onChange={(event) => setEstimate(event.target.value)} placeholder="e.g. 60" /></label>

          <details className="tw-editor-section" open={Boolean(recurrenceFrequency)}>
            <summary>Recurrence <span className="tw-summary-count">{recurrenceFrequency ? "On" : "Off"}</span></summary>
            <div className="tw-section-content">
              <div className="tw-muted-small">When this task is completed, the next occurrence is created automatically. The completed task remains in your history.</div>
              <div className="tw-editor-grid">
                <label className="tw-field-label">Repeat<select className="tw-field-input" value={recurrenceFrequency} onChange={(event) => setRecurrenceFrequency(event.target.value as typeof recurrenceFrequency)}><option value="">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
                <label className="tw-field-label">Every<input className="tw-field-input" type="number" min="1" max="365" value={recurrenceInterval} onChange={(event) => setRecurrenceInterval(event.target.value)} disabled={!recurrenceFrequency} /></label>
              </div>
              <label className="tw-field-label">Repeat until<input className="tw-field-input" type="date" value={recurrenceEndDate} onChange={(event) => setRecurrenceEndDate(event.target.value)} disabled={!recurrenceFrequency} /></label>
            </div>
          </details>

          <details className="tw-editor-section" open>
            <summary>Tags <span className="tw-summary-count">{selectedTagIds.length}</span></summary>
            <div className="tw-section-content">
              {tags.length === 0 ? <div className="tw-muted-small">No tags created yet.</div> : <div className="tw-tag-picker">{tags.map((tag) => <label key={tag.id} className={`tw-tag-option ${selectedTagIds.includes(tag.id) ? "is-selected" : ""}`}><input type="checkbox" checked={selectedTagIds.includes(tag.id)} onChange={(event) => setSelectedTagIds((current) => event.target.checked ? [...current, tag.id] : current.filter((id) => id !== tag.id))} /><span style={{ background: tag.color ?? "#827aff" }} />{tag.name}</label>)}</div>}
              <div className="tw-inline-create"><input className="tw-field-input" value={newTagName} onChange={(event) => setNewTagName(event.target.value)} placeholder="Create or add a tag" /><button className="tw-small-button" type="button" onClick={() => void addTag()} disabled={!newTagName.trim()}>Add</button></div>
            </div>
          </details>

          <details className="tw-editor-section">
            <summary>Subtasks <span className="tw-summary-count">{subtasks.length}</span></summary>
            <div className="tw-section-content">
              {subtasks.length === 0 ? <div className="tw-muted-small">No subtasks yet.</div> : <div className="tw-subtask-list">{subtasks.map((child) => <button type="button" key={child.id} className="tw-subtask-item" onClick={() => onSelectTask(child.id)}><span className={statuses.find((item) => item.id === child.status)?.isCompleted ? "is-complete" : ""}>{child.issueKey && <small className="tw-task-issue-key">{child.issueKey}</small>}{child.title}</span><b>↗</b></button>)}</div>}
              <div className="tw-inline-create"><input className="tw-field-input" value={newSubtaskTitle} onChange={(event) => setNewSubtaskTitle(event.target.value)} placeholder="New subtask" /><button className="tw-small-button" type="button" onClick={() => void addSubtask()} disabled={!newSubtaskTitle.trim()}>Add</button></div>
            </div>
          </details>

          <details className="tw-editor-section">
            <summary>Dependencies <span className="tw-summary-count">{dependencyIds.length}</span></summary>
            <div className="tw-section-content">
              <div className="tw-muted-small">Select tasks that must be completed first. Circular dependencies are blocked.</div>
              {dependencyCandidates.length === 0 ? <div className="tw-muted-small">No other tasks available.</div> : <div className="tw-dependency-list">{dependencyCandidates.map((candidate) => <label key={candidate.id} className="tw-dependency-option"><input type="checkbox" checked={dependencyIds.includes(candidate.id)} onChange={(event) => setDependencyIds((current) => event.target.checked ? [...current, candidate.id] : current.filter((id) => id !== candidate.id))} /><span>{candidate.issueKey && <small className="tw-task-issue-key">{candidate.issueKey}</small>}{candidate.title}</span></label>)}</div>}
            </div>
          </details>

          <details className="tw-editor-section" open={fields.length > 0}>
            <summary>Custom properties <span className="tw-summary-count">{fields.length}</span></summary>
            <div className="tw-section-content">
              {fields.length === 0 ? <div className="tw-muted-small">Create properties for information specific to your workflow.</div> : fields.map((field) => <CustomFieldEditor key={field.id} field={field} value={customFields[field.key]} onChange={(value) => updateCustomField(field.key, value)} onRemove={() => void removeField(field)} />)}
              <div className="tw-inline-create tw-field-create">
                <input className="tw-field-input" value={newFieldName} onChange={(event) => setNewFieldName(event.target.value)} placeholder="Property name" />
                <select className="tw-field-input tw-type-select" value={newFieldType} onChange={(event) => setNewFieldType(event.target.value as TaskFieldType)}><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option><option value="checkbox">Checkbox</option><option value="url">URL</option></select>
                <button className="tw-small-button" type="button" onClick={() => void addField()} disabled={!newFieldName.trim()}>Add</button>
              </div>
            </div>
          </details>

          <details className="tw-editor-section">
            <summary>Priority labels</summary>
            <div className="tw-section-content">
              {priorities.map((item) => <div className="tw-priority-setting-row" key={item.level}><label className="tw-field-label">{`Level ${item.level}`}<input className="tw-field-input" value={priorityLabels[item.level] ?? item.label} onChange={(event) => setPriorityLabels((current) => ({ ...current, [item.level]: event.target.value }))} /></label><input className="tw-color-input" type="color" aria-label={`${item.label} priority color`} value={priorityColors[item.level] ?? item.color} onChange={(event) => setPriorityColors((current) => ({ ...current, [item.level]: event.target.value }))} /></div>)}
              <div className="tw-muted-small">These labels are shared across the workspace.</div>
            </div>
          </details>

          {localError && <div className="tw-error" role="alert">{localError}</div>}
          {savedMessage && <div className="tw-saved-message">Changes saved to your local database.</div>}
          <div className="tw-editor-actions"><button className="tw-primary-button tw-save-button" type="submit" disabled={saving || !title.trim()}>{saving ? "Saving…" : "Save changes"}</button><button type="button" className="tw-danger-button" onClick={onDelete}>Delete task</button></div>
          <div className="tw-editor-footnote">Created {formatDate(task.createdAt)} · Updated {formatDate(task.updatedAt)}</div>
        </div>
      </form>
    </aside>
  );
}

function CustomFieldEditor({ field, value, onChange, onRemove }: { field: TaskFieldDefinition; value: unknown; onChange: (value: unknown) => void; onRemove: () => void }) {
  if (field.type === "checkbox") return <div className="tw-custom-field-row"><label className="tw-custom-check"><input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />{field.name}</label><button type="button" className="tw-remove-property" onClick={onRemove} aria-label={`Remove ${field.name}`}>×</button></div>;
  const inputType = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "url" ? "url" : "text";
  return <div className="tw-custom-field-row"><label className="tw-field-label">{field.name}<input className="tw-field-input" type={inputType} value={value === undefined || value === null ? "" : String(value)} onChange={(event) => onChange(field.type === "number" ? (event.target.value === "" ? null : Number(event.target.value)) : event.target.value)} /></label><button type="button" className="tw-remove-property" onClick={onRemove} aria-label={`Remove ${field.name}`}>×</button></div>;
}

function ProjectManager({ projects, tasks, completedStatusIds, loading, onSelect, onCreate }: {
  projects: Project[]; tasks: Task[]; completedStatusIds: Set<string>; loading: boolean; onSelect: (id: string) => void; onCreate: () => void;
}) {
  const active = projects.filter((project) => project.archivedAt === null && project.status !== "completed");
  const completed = projects.filter((project) => project.archivedAt === null && project.status === "completed");
  const archived = projects.filter((project) => project.archivedAt !== null);
  const renderCard = (project: Project) => {
    const projectTasks = tasks.filter((task) => task.projectId === project.id && task.archivedAt === null);
    const completed = projectTasks.filter((task) => completedStatusIds.has(task.status)).length;
    const progress = projectTasks.length ? Math.round((completed / projectTasks.length) * 100) : 0;
    return <button type="button" key={project.id} className={`tw-project-card ${project.archivedAt !== null ? "is-archived" : ""}`} onClick={() => onSelect(project.id)}>
      <div className="tw-project-card-top"><span className="tw-project-color" style={{ background: project.color ?? "#827aff" }} /><span className={`tw-project-status status-${project.status}`}>{project.archivedAt !== null ? "Archived" : projectStatusLabel(project.status)}</span></div>
      <strong>{project.name}</strong>
      <p>{project.description || "No description yet."}</p>
      <div className="tw-project-card-meta"><span>{projectTasks.length} {projectTasks.length === 1 ? "task" : "tasks"}</span><span>{progress}% complete</span></div>
      <div className="tw-progress-track"><span style={{ width: `${progress}%`, background: project.color ?? undefined }} /></div>
      <div className="tw-project-card-footer"><span>{project.dueAt ? `Due ${formatDate(project.dueAt)}` : "No due date"}</span><span>Open project ↗</span></div>
    </button>;
  };

  return <div className="tw-page tw-project-page">
    <div className="tw-page-heading"><div><div className="tw-eyebrow">WORKSPACE / PROJECT MANAGEMENT</div><h1>Projects</h1><p>Organize work into outcomes, milestones and connected tasks.</p></div><button className="tw-primary-button" onClick={onCreate}>＋ New project</button></div>
    <div className="tw-project-summary"><div><strong>{active.length}</strong><span>Active projects</span></div><div><strong>{tasks.filter((task) => task.projectId && task.archivedAt === null).length}</strong><span>Assigned tasks</span></div><div><strong>{completed.length}</strong><span>Completed projects</span></div></div>
    {loading ? <div className="tw-empty-inline">Loading projects…</div> : active.length === 0 && completed.length === 0 && archived.length === 0 ? <div className="tw-empty-state"><span className="tw-empty-symbol">▦</span><h2>No projects yet.</h2><p>Create a project to group tasks, track progress and keep related work together.</p><button className="tw-primary-button" onClick={onCreate}>Create your first project</button></div> : <>
      <div className="tw-project-section-heading"><div><h2>Active projects</h2><p>Your current areas of work</p></div><span>{active.length} projects</span></div>
      {active.length ? <div className="tw-project-grid">{active.map(renderCard)}</div> : <div className="tw-muted-block">No active projects.</div>}
      {completed.length > 0 && <><div className="tw-project-section-heading archived-heading"><div><h2>Completed</h2><p>Finished projects</p></div><span>{completed.length} completed</span></div><div className="tw-project-grid">{completed.map(renderCard)}</div></>}
      {archived.length > 0 && <><div className="tw-project-section-heading archived-heading"><div><h2>Archived</h2><p>Projects kept for reference</p></div><span>{archived.length} archived</span></div><div className="tw-project-grid">{archived.map(renderCard)}</div></>}
    </>}
  </div>;
}

function ProjectEditor({ project, tasks, statuses, projectService, onClose, onSaved, onCreateTask, onSelectTask, onDelete }: {
  project: Project; tasks: Task[]; statuses: TaskStatusDefinition[]; projectService: ProjectService;
  onClose: () => void; onSaved: () => Promise<void>; onCreateTask: () => void; onSelectTask: (id: string) => void; onDelete: () => void;
}) {
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [status, setStatus] = useState(project.status);
  const [color, setColor] = useState(project.color ?? "#827aff");
  const [startDate, setStartDate] = useState(toDateInput(project.startAt));
  const [dueDate, setDueDate] = useState(toDateInput(project.dueAt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setName(project.name); setDescription(project.description); setStatus(project.status);
    setColor(project.color ?? "#827aff"); setStartDate(toDateInput(project.startAt));
    setDueDate(toDateInput(project.dueAt)); setError(null); setSaved(false);
  }, [project.id, project.updatedAt]);

  const linkedTasks = tasks.filter((task) => task.projectId === project.id && task.archivedAt === null);
  const completedIds = new Set(statuses.filter((item) => item.isCompleted).map((item) => item.id));
  const completed = linkedTasks.filter((task) => completedIds.has(task.status)).length;
  const progress = linkedTasks.length ? Math.round((completed / linkedTasks.length) * 100) : 0;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaving(true); setError(null); setSaved(false);
    try {
      await projectService.updateProject(project.id, {
        name, description, status, color,
        startAt: dateInputToTimestamp(startDate), dueAt: dateInputToTimestamp(dueDate)
      });
      await onSaved(); setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save project.");
    } finally { setSaving(false); }
  };

  const toggleArchive = async () => {
    try {
      await projectService.updateProject(project.id, { archivedAt: project.archivedAt === null ? Date.now() : null });
      await onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update project archive state."); }
  };

  return <aside className="tw-inspector tw-project-editor">
    <div className="tw-inspector-head"><span>PROJECT INSPECTOR</span><button type="button" className="tw-icon-button" onClick={onClose} aria-label="Close project inspector">×</button></div>
    <form onSubmit={(event) => { void save(event); }}>
      <div className="tw-inspector-body">
        <div className="tw-project-inspector-mark" style={{ background: project.color ?? "#827aff" }} />
        <div className="tw-inspector-label">PROJECT DETAILS</div>
        <label className="tw-field-label">Project name<input className="tw-field-input tw-title-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required /></label>
        <label className="tw-field-label">Description<textarea className="tw-field-input tw-textarea" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} placeholder="Describe the outcome or scope..." /></label>
        <div className="tw-editor-grid">
          <label className="tw-field-label">Status<select className="tw-field-input" value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">Active</option><option value="on-hold">On hold</option><option value="completed">Completed</option></select></label>
          <label className="tw-field-label">Color<input className="tw-color-input" type="color" value={color} onChange={(event) => setColor(event.target.value)} /></label>
        </div>
        <div className="tw-editor-grid">
          <label className="tw-field-label">Start date<input className="tw-field-input" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
          <label className="tw-field-label">Due date<input className="tw-field-input" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
        </div>
        <div className="tw-project-progress-box">
          <div className="tw-project-progress-heading"><span>Task completion</span><strong>{progress}%</strong></div>
          <div className="tw-progress-track"><span style={{ width: `${progress}%`, background: color }} /></div>
          <div className="tw-progress-caption"><span>{completed} completed</span><span>{linkedTasks.length - completed} remaining</span></div>
        </div>
        <div className="tw-project-tasks-heading"><strong>Project tasks</strong><button type="button" className="tw-text-button" onClick={onCreateTask} disabled={project.archivedAt !== null}>＋ Add task</button></div>
        {linkedTasks.length ? <div className="tw-project-task-list">{linkedTasks.map((task) => <button type="button" className="tw-project-task-row" key={task.id} onClick={() => onSelectTask(task.id)}><span className={completedIds.has(task.status) ? "is-complete" : ""}>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</span><small>{statusLabel(task.status, statuses)}</small></button>)}</div> : <div className="tw-muted-small">No tasks assigned yet. Add a task to start tracking progress.</div>}
        {error && <div className="tw-error" role="alert">{error}</div>}
        {saved && <div className="tw-saved-message">Project changes saved.</div>}
        <div className="tw-editor-actions"><button className="tw-primary-button tw-save-button" type="submit" disabled={saving || !name.trim()}>{saving ? "Saving…" : "Save project"}</button><button className="tw-small-button" type="button" onClick={() => void toggleArchive()}>{project.archivedAt === null ? "Archive project" : "Restore project"}</button><button className="tw-danger-button" type="button" onClick={onDelete}>Delete project & unassign tasks</button></div>
        <div className="tw-editor-footnote">Created {formatDate(project.createdAt)} · Updated {formatDate(project.updatedAt)}</div>
      </div>
    </form>
  </aside>;
}

function BoardManager({ boards, tasks, projects, statuses, priorities, tags, taskTagLinks, search, boardService, taskService, initialBoardId, onInitialBoardHandled, onSelectTask, onCreateBoard, onRefresh }: {
  boards: Board[]; tasks: Task[]; projects: Project[]; statuses: TaskStatusDefinition[]; priorities: PriorityDefinition[];
  tags: Tag[]; taskTagLinks: TaskTag[]; search: string; boardService: BoardService; taskService: TaskService;
  initialBoardId?: string | null; onInitialBoardHandled?: () => void;
  onSelectTask: (id: string) => void; onCreateBoard: () => void; onRefresh: () => Promise<void>;
}) {
  const [selectedBoardId, setSelectedBoardId] = useState(initialBoardId ?? boards[0]?.id ?? "");
  const [newStatusName, setNewStatusName] = useState("");
  const [newColumnStatusId, setNewColumnStatusId] = useState("");
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatusId, setDragOverStatusId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialBoardId) {
      if (boards.some((board) => board.id === initialBoardId)) { setSelectedBoardId(initialBoardId); onInitialBoardHandled?.(); }
      else if (boards.length > 0) onInitialBoardHandled?.();
    }
    if (!boards.length) { setSelectedBoardId(""); return; }
    if (!boards.some((board) => board.id === selectedBoardId) && !initialBoardId) setSelectedBoardId(boards[0].id);
  }, [boards, initialBoardId, onInitialBoardHandled, selectedBoardId]);

  const board = boards.find((item) => item.id === selectedBoardId) ?? boards[0] ?? null;
  const orderedColumns = board ? board.columns.slice().sort((a, b) => a.order - b.order) : [];
  const usedStatusIds = new Set(orderedColumns.map((column) => column.statusId));
  const availableStatuses = statuses.filter((status) => !usedStatusIds.has(status.id)).sort((a, b) => a.order - b.order);
  const query = search.trim().toLowerCase();
  const boardTasks = tasks.filter((task) => {
    if (task.archivedAt !== null) return false;
    if (query && !`${task.issueKey ?? ""} ${task.title} ${task.description}`.toLowerCase().includes(query)) return false;
    if (board?.filters.projectId === "unassigned" && task.projectId !== null) return false;
    if (board?.filters.projectId && board.filters.projectId !== "unassigned" && task.projectId !== board.filters.projectId) return false;
    if (board?.filters.priority !== null && board?.filters.priority !== undefined && task.priority !== board.filters.priority) return false;
    if (board?.filters.tagId && !taskTagLinks.some((link) => link.taskId === task.id && link.tagId === board.filters.tagId)) return false;
    return true;
  });

  const updateFilters = async (next: Partial<BoardFilters>) => {
    if (!board) return;
    try { await boardService.setFilters(board.id, { ...board.filters, ...next }); }
    catch (cause) { setLocalError(cause instanceof Error ? cause.message : "Could not update board filters."); }
  };

  const addStatus = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!board || !newStatusName.trim()) return;
    setBusy(true); setLocalError(null);
    try {
      const status = await taskService.createStatus(newStatusName);
      await boardService.addColumn(board.id, status.id);
      setNewStatusName("");
      await onRefresh();
    } catch (cause) { setLocalError(cause instanceof Error ? cause.message : "Could not create status column."); }
    finally { setBusy(false); }
  };

  const addExistingColumn = async () => {
    if (!board || !newColumnStatusId) return;
    setBusy(true); setLocalError(null);
    try { await boardService.addColumn(board.id, newColumnStatusId); setNewColumnStatusId(""); await onRefresh(); }
    catch (cause) { setLocalError(cause instanceof Error ? cause.message : "Could not add column."); }
    finally { setBusy(false); }
  };

  const reorderColumn = async (columnId: string, direction: -1 | 1) => {
    if (!board) return;
    try { await boardService.moveColumn(board.id, columnId, direction); }
    catch (cause) { setLocalError(cause instanceof Error ? cause.message : "Could not reorder columns."); }
  };

  const removeColumn = async (columnId: string, label: string) => {
    if (!board) return;
    if (!window.confirm(`Remove the "${label}" column from this board? Tasks will keep their status and remain in your workspace.`)) return;
    try { await boardService.removeColumn(board.id, columnId); }
    catch (cause) { setLocalError(cause instanceof Error ? cause.message : "Could not remove column."); }
  };

  const renameBoard = async () => {
    if (!board) return;
    const name = window.prompt("Board name", board.name);
    if (name === null || !name.trim()) return;
    try { await boardService.updateBoard(board.id, { name }); }
    catch (cause) { setLocalError(cause instanceof Error ? cause.message : "Could not rename board."); }
  };

  const deleteBoard = async () => {
    if (!board) return;
    if (!window.confirm(`Delete board "${board.name}"? Tasks and projects will not be deleted.`)) return;
    try { await boardService.deleteBoard(board.id); setSelectedBoardId(boards.find((item) => item.id !== board.id)?.id ?? ""); }
    catch (cause) { setLocalError(cause instanceof Error ? cause.message : "Could not delete board."); }
  };

  const dropTask = async (event: React.DragEvent<HTMLDivElement>, statusId: string) => {
    event.preventDefault();
    setDragOverStatusId(null);
    const id = event.dataTransfer.getData("text/task-workspace-task") || draggedTaskId;
    setDraggedTaskId(null);
    if (!id) return;
    const task = tasks.find((item) => item.id === id);
    if (!task || task.status === statusId) return;
    try { await taskService.setTaskStatus(id, statusId); await onRefresh(); }
    catch (cause) { setLocalError(cause instanceof Error ? cause.message : "Could not move task."); }
  };

  if (!board) {
    return <div className="tw-page tw-board-page"><div className="tw-page-heading"><div><div className="tw-eyebrow">WORKSPACE / VISUAL TASK FLOW</div><h1>Boards</h1><p>Organize tasks across customizable status columns.</p></div><button className="tw-primary-button" onClick={onCreateBoard}>＋ New board</button></div><div className="tw-empty-state"><span className="tw-empty-symbol">▤</span><h2>No boards yet.</h2><p>Create your first board to arrange tasks visually.</p><button className="tw-primary-button" onClick={onCreateBoard}>Create your first board</button></div></div>;
  }

  return <div className="tw-page tw-board-page">
    <div className="tw-page-heading tw-board-heading">
      <div><div className="tw-eyebrow">WORKSPACE / VISUAL TASK FLOW</div><h1>{board.name}</h1><p>{board.description || "Move tasks through your workflow. Every card is connected to the shared task database."}</p></div>
      <div className="tw-board-actions"><select className="tw-field-input tw-board-select" aria-label="Select board" value={board.id} onChange={(event) => setSelectedBoardId(event.target.value)}>{boards.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button className="tw-small-button" onClick={() => { void renameBoard(); }}>Rename</button><button className="tw-small-button" onClick={onCreateBoard}>＋ Board</button><button className="tw-danger-button tw-board-delete" onClick={() => void deleteBoard()}>Delete</button></div>
    </div>
    <div className="tw-board-toolbar">
      <label className="tw-board-filter">Project<select className="tw-field-input" value={board.filters.projectId ?? ""} onChange={(event) => void updateFilters({ projectId: event.target.value || null })}><option value="">All projects</option><option value="unassigned">Unassigned</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
      <label className="tw-board-filter">Priority<select className="tw-field-input" value={board.filters.priority === null ? "" : String(board.filters.priority)} onChange={(event) => void updateFilters({ priority: event.target.value === "" ? null : Number(event.target.value) })}><option value="">All priorities</option>{priorities.map((priority) => <option key={priority.level} value={priority.level}>{priority.label}</option>)}</select></label>
      <label className="tw-board-filter">Tag<select className="tw-field-input" value={board.filters.tagId ?? ""} onChange={(event) => void updateFilters({ tagId: event.target.value || null })}><option value="">All tags</option>{tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}</select></label>
      <span className="tw-board-result-count">{boardTasks.length} {boardTasks.length === 1 ? "task" : "tasks"}</span>
    </div>
    {localError && <div className="tw-error" role="alert">{localError}<button className="tw-error-dismiss" onClick={() => setLocalError(null)}>Dismiss</button></div>}
    <div className="tw-kanban-scroll">
      {orderedColumns.map((column, index) => {
        const status = statuses.find((item) => item.id === column.statusId);
        if (!status) return null;
        const columnTasks = boardTasks.filter((task) => task.status === status.id).sort((a, b) => a.order - b.order);
        const isOver = dragOverStatusId === status.id;
        return <div key={column.id} className={`tw-kanban-column ${isOver ? "is-drop-target" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragOverStatusId(status.id); }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDragOverStatusId(null); }} onDrop={(event) => void dropTask(event, status.id)}>
          <div className="tw-kanban-column-head"><div className="tw-kanban-column-title"><span className="tw-kanban-status-dot" style={{ background: status.color }} /><strong>{status.label}</strong><span className="tw-kanban-count">{columnTasks.length}</span></div><div className="tw-kanban-column-tools"><button className="tw-icon-button" title="Move column left" disabled={index === 0} onClick={() => void reorderColumn(column.id, -1)}>‹</button><button className="tw-icon-button" title="Move column right" disabled={index === orderedColumns.length - 1} onClick={() => void reorderColumn(column.id, 1)}>›</button><button className="tw-icon-button" title="Remove column from this board" onClick={() => void removeColumn(column.id, status.label)}>×</button></div></div>
          <div className="tw-kanban-column-body">
            {columnTasks.map((task) => {
              const priority = priorities.find((item) => item.level === task.priority);
              const project = projects.find((item) => item.id === task.projectId);
              const taskTagNames = taskTagLinks.filter((link) => link.taskId === task.id).map((link) => tags.find((tag) => tag.id === link.tagId)).filter((tag): tag is Tag => Boolean(tag));
              return <div key={task.id} className={`tw-kanban-card ${draggedTaskId === task.id ? "is-dragging" : ""}`} draggable onDragStart={(event) => { setDraggedTaskId(task.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/task-workspace-task", task.id); }} onDragEnd={() => { setDraggedTaskId(null); setDragOverStatusId(null); }} onClick={() => onSelectTask(task.id)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectTask(task.id); } }}>
                <div className="tw-kanban-card-top"><span className="tw-priority-dot" style={{ background: priority?.color ?? "#9aa5ba" }} /><span>{priority?.label ?? priorityLabel(task.priority, priorities)}</span>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.dueAt && <time>{formatDate(task.dueAt)}</time>}</div>
                <strong>{task.title}</strong>
                {task.description && <p>{task.description}</p>}
                <div className="tw-kanban-card-footer">{project && <span className="tw-kanban-project" style={{ "--project-color": project.color ?? "#827aff" } as React.CSSProperties}>{project.name}</span>}<span>{taskTagNames.slice(0, 2).map((tag) => <i key={tag.id} style={{ "--tag-color": tag.color ?? "#827aff" } as React.CSSProperties}>{tag.name}</i>)}</span></div>
              </div>;
            })}
            {columnTasks.length === 0 && <div className="tw-kanban-empty">Drop tasks here</div>}
          </div>
        </div>;
      })}
    </div>
    <div className="tw-board-column-add">
      <form onSubmit={(event) => { void addStatus(event); }} className="tw-board-add-status"><input className="tw-field-input" value={newStatusName} onChange={(event) => setNewStatusName(event.target.value)} placeholder="Create a new status…" maxLength={40}/><button className="tw-small-button" type="submit" disabled={busy || !newStatusName.trim()}>＋ Create column</button></form>
      {availableStatuses.length > 0 && <div className="tw-board-add-existing"><select className="tw-field-input" value={newColumnStatusId} onChange={(event) => setNewColumnStatusId(event.target.value)}><option value="">Add an existing status…</option>{availableStatuses.map((status) => <option key={status.id} value={status.id}>{status.label}</option>)}</select><button className="tw-small-button" disabled={!newColumnStatusId || busy} onClick={() => void addExistingColumn()}>Add</button></div>}
      <p>Columns represent shared task statuses. Removing a column only removes it from this board; it does not delete the status or tasks.</p>
    </div>
  </div>;
}

function projectStatusLabel(status: string): string {
  return ({ active: "Active", "on-hold": "On hold", completed: "Completed" } as Record<string, string>)[status] ?? status;
}

function formatTopbarDuration(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function ModulePlaceholder({ module }: { module: string }) {
  return (
    <div className="tw-page tw-placeholder-page">
      <div className="tw-eyebrow">WORKSPACE / MODULE</div><h1>{module}</h1>
      <p>This module has its place in the architecture. Its full functionality will be implemented in a later phase.</p>
      <div className="tw-placeholder-card"><div className="tw-placeholder-icon">⌘</div><strong>Module foundation reserved</strong><span>The shared database and application shell are already prepared for this area.</span></div>
    </div>
  );
}

function statusLabel(status: string, definitions: TaskStatusDefinition[] = []): string {
  return definitions.find((item) => item.id === status)?.label ?? ({ inbox: "Inbox", todo: "To do", "in-progress": "In progress", done: "Completed", cancelled: "Cancelled" } as Record<string, string>)[status] ?? status;
}

function priorityLabel(priority: number, definitions: PriorityDefinition[] = []): string {
  return definitions.find((item) => item.level === priority)?.label ?? ({ 0: "Low", 1: "Normal", 2: "High", 3: "Urgent" } as Record<number, string>)[priority] ?? `Level ${priority}`;
}

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(timestamp));
}

function toDateInput(timestamp: number | null): string {
  if (timestamp === null) return "";
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toTimeInput(timestamp: number | null): string {
  if (timestamp === null) return "";
  const date = new Date(timestamp);
  if (date.getHours() === 0 && date.getMinutes() === 0) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function combineDateAndTime(dateValue: string, timeValue: string): number | null {
  if (!dateValue) return null;
  const [year, month, day] = dateValue.split("-").map(Number);
  const [hours, minutes] = (timeValue || "00:00").split(":").map(Number);
  const timestamp = new Date(year, month - 1, day, hours || 0, minutes || 0, 0, 0).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function dateInputToTimestamp(value: string): number | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  const timestamp = new Date(year, month - 1, day).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function startOfToday(): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today.getTime();
}
