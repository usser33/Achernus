import type {
  ActivityRecord,
  Habit,
  HabitTrackingRevision,
  HabitScheduleRevision,
  HabitEntry,
  HabitException,
  ReviewCard,
  ReviewLog,
  ReviewDeck,
  ReviewMediaFile,
  CrmActivity,
  CrmCompany,
  CrmContact,
  CrmDeal,
  GlobalGoal,
  Board,
  Dashboard,
  DashboardWidget,
  PriorityDefinition,
  Project,
  ProjectGoal,
  ProjectMilestone,
  ProjectWorkspaceData,
  RecurrenceRule,
  SavedView,
  SyncChange,
  Tag,
  Task,
  TaskDependency,
  TaskFieldDefinition,
  TaskStatusDefinition,
  TimeEntry,
  WorkspaceSnapshot
} from "../models/entities";

/** Storage boundary. Domain services never depend on a concrete database engine. */
export interface PersistenceAdapter {
  initialize(): Promise<void>;
  listTasks(): Promise<Task[]>;
  listActivityRecords(limit?: number): Promise<ActivityRecord[]>;
  listTaskStatusChangeRecords(limit?: number): Promise<ActivityRecord[]>;
  saveActivityRecord(record: ActivityRecord): Promise<void>;
  listProjects(): Promise<Project[]>;
  listCrmContacts(): Promise<CrmContact[]>;
  getCrmContact(id: string): Promise<CrmContact | undefined>;
  saveCrmContact(contact: CrmContact): Promise<void>;
  deleteCrmContact(id: string): Promise<void>;
  listCrmCompanies(): Promise<CrmCompany[]>;
  getCrmCompany(id: string): Promise<CrmCompany | undefined>;
  saveCrmCompany(company: CrmCompany): Promise<void>;
  deleteCrmCompany(id: string): Promise<void>;
  listCrmDeals(): Promise<CrmDeal[]>;
  getCrmDeal(id: string): Promise<CrmDeal | undefined>;
  saveCrmDeal(deal: CrmDeal): Promise<void>;
  deleteCrmDeal(id: string): Promise<void>;
  listCrmActivities(): Promise<CrmActivity[]>;
  saveCrmActivity(activity: CrmActivity): Promise<void>;
  deleteCrmActivity(id: string): Promise<void>;
  listReviewCards(): Promise<ReviewCard[]>;
  getReviewCard(id: string): Promise<ReviewCard | undefined>;
  getReviewCardBySourceKey(sourceKey: string): Promise<ReviewCard | undefined>;
  saveReviewCard(card: ReviewCard): Promise<void>;
  listReviewDecks(): Promise<ReviewDeck[]>;
  getReviewDeck(id: string): Promise<ReviewDeck | undefined>;
  saveReviewDeck(deck: ReviewDeck): Promise<void>;
  importReviewDeck(deck: ReviewDeck, cards: ReviewCard[], mediaFiles: ReviewMediaFile[]): Promise<void>;
  deleteReviewDeck(id: string): Promise<ReviewMediaFile[]>;
  listReviewMediaFiles(deckId?: string): Promise<ReviewMediaFile[]>;
  recordReview(card: ReviewCard, log: ReviewLog): Promise<void>;
  deleteReviewCard(id: string): Promise<void>;
  listReviewLogs(limit?: number): Promise<ReviewLog[]>;
  listAllReviewLogs(): Promise<ReviewLog[]>;
  listHabits(): Promise<Habit[]>;
  getHabit(id: string): Promise<Habit | undefined>;
  saveHabit(habit: Habit): Promise<void>;
  createHabitBundle(habit: Habit, tracking: HabitTrackingRevision, schedule: HabitScheduleRevision): Promise<void>;
  saveHabitWithTrackingRevision(habit: Habit, revision: HabitTrackingRevision): Promise<void>;
  saveHabitWithScheduleRevision(habit: Habit, revision: HabitScheduleRevision): Promise<void>;
  deleteHabit(id: string): Promise<void>;
  listHabitTrackingRevisions(habitId: string): Promise<HabitTrackingRevision[]>;
  saveHabitTrackingRevision(revision: HabitTrackingRevision): Promise<void>;
  listHabitScheduleRevisions(habitId: string): Promise<HabitScheduleRevision[]>;
  saveHabitScheduleRevision(revision: HabitScheduleRevision): Promise<void>;
  listHabitEntries(habitId: string, startDate?: string, endDate?: string): Promise<HabitEntry[]>;
  getHabitEntry(id: string): Promise<HabitEntry | undefined>;
  saveHabitEntry(entry: HabitEntry): Promise<void>;
  deleteHabitEntry(id: string): Promise<void>;
  listHabitExceptions(habitId: string): Promise<HabitException[]>;
  saveHabitException(exception: HabitException): Promise<void>;
  deleteHabitException(id: string): Promise<void>;
  listGlobalGoals(): Promise<GlobalGoal[]>;
  getGlobalGoal(id: string): Promise<GlobalGoal | undefined>;
  saveGlobalGoal(goal: GlobalGoal): Promise<void>;
  deleteGlobalGoal(id: string): Promise<void>;
  listBoards(): Promise<Board[]>;
  getBoard(id: string): Promise<Board | undefined>;
  saveBoard(board: Board): Promise<void>;
  deleteBoard(id: string): Promise<void>;
  listDashboards(): Promise<Dashboard[]>;
  getDashboard(id: string): Promise<Dashboard | undefined>;
  saveDashboard(dashboard: Dashboard): Promise<void>;
  deleteDashboard(id: string): Promise<void>;
  listDashboardWidgets(dashboardId: string): Promise<DashboardWidget[]>;
  listSavedViews(module: string): Promise<SavedView[]>;
  saveSavedView(view: SavedView): Promise<void>;
  deleteSavedView(id: string): Promise<void>;
  saveDashboardWidget(widget: DashboardWidget): Promise<void>;
  deleteDashboardWidget(id: string): Promise<void>;
  getProject(id: string): Promise<Project | undefined>;
  saveProject(project: Project): Promise<void>;
  deleteProject(id: string): Promise<void>;
  getProjectWorkspaceData(projectId: string): Promise<ProjectWorkspaceData>;
  listProjectGoals(): Promise<ProjectGoal[]>;
  listProjectMilestones(): Promise<ProjectMilestone[]>;
  saveProjectWorkspaceData(projectId: string, data: ProjectWorkspaceData): Promise<void>;
  clearLegacyProjectNotes(projectId: string): Promise<void>;
  getTask(id: string): Promise<Task | undefined>;
  saveTask(task: Task): Promise<Task>;
  deleteTask(id: string): Promise<void>;
  listTimeEntries(): Promise<TimeEntry[]>;
  startTimeEntry(entry: TimeEntry): Promise<void>;
  stopTimeEntry(id: string, endedAt: number): Promise<TimeEntry>;
  saveTimeEntry(entry: TimeEntry): Promise<void>;
  deleteTimeEntry(id: string): Promise<void>;
  listTags(): Promise<Tag[]>;
  listTaskTagIds(taskId: string): Promise<string[]>;
  listAllTaskTags(): Promise<import("../models/entities").TaskTag[]>;
  saveTag(tag: Tag): Promise<void>;
  setTaskTags(taskId: string, tagIds: string[]): Promise<void>;
  listTaskDependencies(taskId: string): Promise<TaskDependency[]>;
  listAllDependencies(): Promise<TaskDependency[]>;
  replaceTaskDependencies(taskId: string, dependencies: TaskDependency[]): Promise<void>;
  listStatuses(): Promise<TaskStatusDefinition[]>;
  saveStatus(status: TaskStatusDefinition): Promise<void>;
  listPriorities(): Promise<PriorityDefinition[]>;
  savePriority(priority: PriorityDefinition): Promise<void>;
  listFieldDefinitions(): Promise<TaskFieldDefinition[]>;
  saveFieldDefinition(field: TaskFieldDefinition): Promise<void>;
  deleteFieldDefinition(id: string): Promise<void>;
  getRecurrenceRuleForTask(taskId: string): Promise<RecurrenceRule | undefined>;
  saveRecurrenceRule(rule: RecurrenceRule): Promise<void>;
  deleteRecurrenceRuleForTask(taskId: string): Promise<void>;
  getPendingSyncChanges(): Promise<SyncChange[]>;
  markSyncChangesSynced(ids: string[]): Promise<void>;
  exportSnapshot(): Promise<WorkspaceSnapshot>;
  importSnapshot(snapshot: WorkspaceSnapshot): Promise<void>;
  close(): void;
}
