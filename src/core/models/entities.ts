export type TaskStatus = string;
export type TaskPriority = number;
export type TaskFieldType = "text" | "number" | "date" | "checkbox" | "url";
export type ProjectPriority = "low" | "normal" | "high" | "critical";
export type ProjectHealth = "on-track" | "at-risk" | "off-track" | "on-hold";
export type ProjectProgressMode = "tasks" | "manual";
export type ProjectCrmRecordType = "company" | "contact";
export type ProjectCrmActivityType = "call" | "meeting" | "email" | "note" | "task";
export type ProjectFieldType = TaskFieldType | "select" | "multi-select" | "email" | "phone" | "currency" | "rating";

export interface Task {
  id: string;
  /** Stable Linear-style workspace identifier (for example UVO-42). */
  issueKey?: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  projectId: string | null;
  parentId: string | null;
  dueAt: number | null;
  startAt: number | null;
  completedAt: number | null;
  estimatedMinutes: number | null;
  actualMinutes: number;
  customFields: Record<string, unknown>;
  /** Optional project-specific task classification; absent on tasks created before v0.8. */
  taskTypeId?: string | null;
  /** Project team member IDs assigned to this task. */
  assigneeIds?: string[];
  order: number;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
}

export interface BoardColumn {
  id: string;
  statusId: string;
  order: number;
}

export interface BoardFilters {
  projectId: string | null;
  priority: number | null;
  tagId: string | null;
}

export interface Board {
  id: string;
  name: string;
  description: string;
  columns: BoardColumn[];
  filters: BoardFilters;
  createdAt: number;
  updatedAt: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  status: string;
  color: string | null;
  startAt: number | null;
  dueAt: number | null;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
  coverImage: string | null;
  /** Opacity of the project cover image, from 0 (hidden) to 100 (fully visible). */
  coverOpacity: number;
  /** Cover image zoom, from 100 (cover fit) to 200 (2x zoom). */
  coverScale: number;
  /** Vertical space occupied by the project cover, in CSS pixels (100–360). */
  coverHeight: number;
  priority: ProjectPriority;
  health: ProjectHealth;
  progressMode: ProjectProgressMode;
  manualProgress: number | null;
  customFields: Record<string, unknown>;
}

export interface ProjectGoalKeyResult {
  id: string;
  title: string;
  currentValue: number;
  targetValue: number;
  unit: string;
}

export interface ProjectGoal {
  id: string;
  projectId: string;
  title: string;
  description: string;
  currentValue: number | null;
  targetValue: number | null;
  unit: string;
  status: "active" | "completed" | "on-hold";
  dueAt: number | null;
  createdAt: number;
  updatedAt: number;
  ownerMemberId?: string | null;
  linkedTaskIds?: string[];
  keyResults?: ProjectGoalKeyResult[];
}


export type GlobalGoalStatus = "active" | "completed" | "on-hold";
export type GlobalGoalPriority = "low" | "normal" | "high" | "critical";

/** Workspace-wide objective that can roll up outcomes from multiple project goals and tasks. */
export interface GlobalGoal {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: GlobalGoalPriority;
  status: GlobalGoalStatus;
  dueAt: number | null;
  currentValue: number | null;
  targetValue: number | null;
  unit: string;
  owner: string;
  linkedProjectIds: string[];
  linkedProjectGoalIds: string[];
  linkedTaskIds: string[];
  keyResults: ProjectGoalKeyResult[];
  createdAt: number;
  updatedAt: number;
}

export type ProjectMilestoneStatus = "pending" | "in-progress" | "completed" | "cancelled";
export type ProjectMilestoneProgressMode = "tasks" | "manual";

export interface ProjectMilestone {
  id: string;
  projectId: string;
  title: string;
  description: string;
  /** Optional planned start date; absent on milestones created before roadmap scheduling. */
  startAt?: number | null;
  dueAt: number | null;
  status: ProjectMilestoneStatus;
  priority?: ProjectPriority;
  /** Manual percentage, used when progressMode is manual or no linked tasks are available. */
  progress?: number;
  progressMode?: ProjectMilestoneProgressMode;
  completedAt: number | null;
  order: number;
  createdAt: number;
  updatedAt: number;
  ownerMemberId?: string | null;
  linkedTaskIds?: string[];
  /** Milestones that must be completed before this checkpoint can be delivered. */
  dependsOnMilestoneIds?: string[];
}

export type ProjectCrmLifecycleStage = "lead" | "prospect" | "customer" | "partner" | "inactive";

export interface ProjectCrmRecord {
  id: string;
  projectId: string;
  type: ProjectCrmRecordType;
  name: string;
  email: string;
  role: string;
  companyName: string;
  website: string;
  notes: string;
  phone?: string;
  companyId?: string | null;
  lifecycleStage?: ProjectCrmLifecycleStage;
  nextFollowUpAt?: number | null;
  ownerMemberId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectCrmActivity {
  id: string;
  projectId: string;
  type: ProjectCrmActivityType;
  title: string;
  description: string;
  recordId: string | null;
  occurredAt: number;
  createdAt: number;
}

export type CrmDealStage = "lead" | "qualified" | "proposal" | "negotiation" | "won" | "lost";
export type CrmContactLifecycle = "lead" | "prospect" | "customer" | "partner" | "inactive";
export type CrmActivityType = "call" | "email" | "meeting" | "note" | "task";

/** Workspace-level CRM contact. Project/task relations are stable internal IDs. */
export interface CrmContact {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  companyId: string | null;
  lifecycleStage: CrmContactLifecycle;
  owner: string;
  nextFollowUpAt: number | null;
  tags: string[];
  projectIds: string[];
  linkedTaskIds: string[];
  notes: string;
  createdAt: number;
  updatedAt: number;
}

/** Workspace-level CRM company / account. */
export interface CrmCompany {
  id: string;
  name: string;
  website: string;
  domain: string;
  industry: string;
  size: string;
  owner: string;
  tags: string[];
  projectIds: string[];
  notes: string;
  createdAt: number;
  updatedAt: number;
}

/** A commercial opportunity with explicit close timestamps for reliable reporting. */
export interface CrmDeal {
  id: string;
  title: string;
  value: number;
  currency: string;
  stage: CrmDealStage;
  probability: number;
  companyId: string | null;
  contactId: string | null;
  projectId: string | null;
  linkedTaskIds: string[];
  owner: string;
  expectedCloseAt: number | null;
  nextStep: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  wonAt: number | null;
  lostAt: number | null;
}

/** Commercial interactions are first-class CRM records, separate from system Activity History. */
export interface CrmActivity {
  id: string;
  type: CrmActivityType;
  title: string;
  description: string;
  contactId: string | null;
  companyId: string | null;
  dealId: string | null;
  projectId: string | null;
  taskId: string | null;
  occurredAt: number;
  createdAt: number;
}

export interface CrmWorkspaceData {
  contacts: CrmContact[];
  companies: CrmCompany[];
  deals: CrmDeal[];
  activities: CrmActivity[];
}

export const EMPTY_CRM_WORKSPACE_DATA: CrmWorkspaceData = { contacts: [], companies: [], deals: [], activities: [] };

export interface ProjectFieldDefinition {
  id: string;
  projectId: string;
  key: string;
  name: string;
  type: ProjectFieldType;
  order: number;
  createdAt: number;
  description?: string;
  required?: boolean;
  options?: string[];
}

export interface ProjectMetricHistoryPoint {
  id: string;
  value: number;
  recordedAt: number;
  note: string;
}

export interface ProjectMetric {
  id: string;
  projectId: string;
  name: string;
  value: number;
  unit: string;
  description: string;
  updatedAt: number;
  createdAt: number;
  targetValue?: number | null;
  history?: ProjectMetricHistoryPoint[];
}

export interface ProjectTeamMember {
  id: string;
  projectId: string;
  name: string;
  role: string;
  email: string;
  color: string;
  isLead: boolean;
  createdAt: number;
  weeklyCapacityHours?: number;
  avatarUrl?: string | null;
}

export interface ProjectTaskType {
  id: string;
  projectId: string;
  name: string;
  color: string;
  order: number;
  createdAt: number;
}

export interface ProjectNote {
  id: string;
  projectId: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  category?: string;
  tags?: string[];
  relatedTaskIds?: string[];
}

export interface ProjectWorkspaceData {
  goals: ProjectGoal[];
  milestones: ProjectMilestone[];
  crmRecords: ProjectCrmRecord[];
  crmActivities: ProjectCrmActivity[];
  fields: ProjectFieldDefinition[];
  metrics: ProjectMetric[];
  teamMembers: ProjectTeamMember[];
  taskTypes: ProjectTaskType[];
  notes: ProjectNote[];
}

export const EMPTY_PROJECT_WORKSPACE_DATA: ProjectWorkspaceData = {
  goals: [], milestones: [], crmRecords: [], crmActivities: [], fields: [], metrics: [], teamMembers: [], taskTypes: [], notes: []
};

export interface Tag {
  id: string;
  name: string;
  color: string | null;
  createdAt: number;
}

export interface TaskTag {
  taskId: string;
  tagId: string;
}

/** Persistent counter used to allocate unique task issue keys. */
export interface TaskSequence {
  id: string;
  prefix: string;
  nextNumber: number;
}

/** A taskId depends on dependsOnTaskId. */
export interface TaskDependency {
  taskId: string;
  dependsOnTaskId: string;
  relationType: "blocks" | "depends-on" | "relates-to";
  createdAt: number;
}

export interface TaskStatusDefinition {
  id: string;
  label: string;
  color: string;
  order: number;
  isCompleted: boolean;
  isDefault: boolean;
}

export interface PriorityDefinition {
  level: number;
  label: string;
  color: string;
  order: number;
}

export interface TaskFieldDefinition {
  id: string;
  key: string;
  name: string;
  type: TaskFieldType;
  order: number;
  createdAt: number;
}

export interface TimeEntry {
  id: string;
  taskId: string;
  startedAt: number;
  endedAt: number | null;
  durationMinutes: number | null;
  note: string;
}

export interface RecurrenceRule {
  id: string;
  /** The current open occurrence to which this rule is attached. */
  taskId: string;
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  endsAt: number | null;
  /** Original calendar day/month are retained when short months or leap years require clamping. */
  anchorDay?: number;
  anchorMonth?: number;
}

export interface SavedView {
  id: string;
  name: string;
  module: string;
  configuration: Record<string, unknown>;
  updatedAt: number;
}

export type WorkspacePageKind = "general" | "company" | "project" | "team" | "person";
export type WorkspaceEntityReferenceType = "crm-company" | "project" | "project-team" | "crm-contact";

/** A stable reference to an existing Achernus object; pages never own copies of entity data. */
export interface WorkspaceEntityReference {
  type: WorkspaceEntityReferenceType;
  id: string;
}

export type WorkspaceLayoutMode = "freeform" | "single" | "two-column" | "three-column";

export interface Dashboard {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  /** Optional page classification. Missing values are treated as legacy general pages. */
  pageKind?: WorkspacePageKind;
  /** Optional binding to an existing entity in the Achernus data layer. */
  entityRef?: WorkspaceEntityReference | null;
  icon?: string | null;
  coverImage?: string | null;
  /** Optional saved canvas composition; old pages default to freeform. */
  layoutMode?: WorkspaceLayoutMode;
  /** Reusable visual blueprint; hidden from page navigation. */
  isTemplate?: boolean;
  templatePageKind?: WorkspacePageKind;
}

export interface DashboardWidget {
  id: string;
  dashboardId: string;
  type: string;
  order: number;
  configuration: Record<string, unknown>;
}

export interface ActivityRecord {
  id: string;
  entityType: "task" | "project" | "board" | "time-entry" | "dashboard" | "note" | "system" | "crm-contact" | "crm-company" | "crm-deal" | "crm-activity" | "global-goal" | "habit";
  entityId: string;
  action: string;
  timestamp: number;
  metadata: Record<string, unknown>;
}

export type SyncEntityType = "habit" | "habit-tracking-revision" | "habit-schedule-revision" | "habit-entry" | "habit-exception" | "task" | "time-entry" | "project" | "board" | "dashboard" | "dashboard-widget" | "saved-view" | "tag" | "task-tags" | "task-dependencies" | "task-status" | "priority-definition" | "task-field-definition" | "project-workspace-data" | "recurrence-rule" | "crm-contact" | "crm-company" | "crm-deal" | "crm-activity" | "global-goal";
export type SyncOperation = "upsert" | "delete";

export interface SyncChange {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  localUpdatedAt: number;
  syncStatus: "pending" | "synced";
  payload: unknown;
}


export type HabitStatus = "active" | "paused" | "archived";
export type HabitTrackingConfig =
  | { mode: "binary" }
  | { mode: "measurable"; metric: "duration" | "quantity" | "numeric"; unit: string; targetValue: number | null; targetOperator: "at-least" | "at-most" | "exact"; aggregation: "sum" | "latest" | "max" };
export interface Habit { id: string; name: string; description: string; icon: string; color: string; category: string; status: HabitStatus; currentTrackingRevisionId: string; currentScheduleRevisionId: string; linkedGlobalGoalIds: string[]; linkedProjectIds: string[]; order: number; createdAt: number; updatedAt: number; archivedAt: number | null; }
export interface HabitTrackingRevision { id: string; habitId: string; effectiveFrom: string; config: HabitTrackingConfig; createdAt: number; }
export interface HabitScheduleRevision { id: string; habitId: string; effectiveFrom: string; rule: import("../../domain/habits/habit-scheduling.mjs").HabitScheduleRule; timeZone: string; weekStartsOn: import("../../domain/habits/habit-scheduling.mjs").HabitIsoWeekday; state: "active" | "paused"; createdAt: number; }
export interface HabitEntry { id: string; habitId: string; localDate: string; trackingRevisionId: string; recordedAt: number; value: number | null; unitSnapshot: string | null; note: string; source: "manual" | "timer" | "task"; sourceId: string | null; createdAt: number; updatedAt: number; }
export interface HabitException { id: string; habitId: string; startDate: string; endDate: string; kind: "rest" | "excused" | "skipped"; note: string; createdAt: number; }

export type ReviewCardState = "new" | "learning" | "review" | "suspended";
export type ReviewRating = "again" | "hard" | "good" | "easy";
export type ReviewConfidence = "guess" | "unsure" | "sure";

export type ReviewFSRSStateValue = 0 | 1 | 2 | 3;
export type ReviewFSRSMigration = "fresh" | "replayed" | "estimated";

/** Persisted FSRS-6 memory state. The due date is retained on SM-2 migration. */
export interface ReviewFSRSState {
  version: 1;
  model: "FSRS-6";
  state: ReviewFSRSStateValue;
  dueAt: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  repetitions: number;
  lapses: number;
  lastReviewedAt: number | null;
  migration: ReviewFSRSMigration;
}

export interface ReviewFSRSLog {
  model: "FSRS-6";
  before: ReviewFSRSState;
  after: ReviewFSRSState;
  schedulerLog: {
    state: ReviewFSRSStateValue;
    dueAt: number;
    stability: number;
    difficulty: number;
    elapsedDays: number;
    lastElapsedDays: number;
    scheduledDays: number;
    learningSteps: number;
    reviewedAt: number;
  };
}

/** A local-first flashcard linked to an optional Vault note and project. */
export interface ReviewAnkiTemplate {
  name: string;
  ord: number;
  front: string;
  back: string;
}

export interface ReviewAnkiNoteType {
  id: string;
  name: string;
  fields: string[];
  css: string;
  templates: ReviewAnkiTemplate[];
  kind: "standard" | "cloze" | "image-occlusion" | "unknown";
}

export interface ReviewAnkiCardSource {
  deckId: string;
  sourceKey: string;
  sourceDeckName: string;
  sourceNoteGuid: string;
  sourceNoteId: number;
  sourceCardId: number;
  sourceModifiedAt: number;
  noteTypeId: string;
  cardOrdinal: number;
  templateName: string;
  cardFlag?: number;
  fields: Record<string, string>;
}

export interface ReviewDeck {
  id: string;
  name: string;
  description: string;
  sourcePackageName: string;
  sourceFingerprint: string;
  packageFormat: 1 | 2 | 3;
  importedAt: number;
  updatedAt: number;
  noteCount: number;
  cardCount: number;
  mediaCount: number;
  deckNames: string[];
  noteTypes: ReviewAnkiNoteType[];
}

export interface ReviewMediaFile {
  id: string;
  deckId: string;
  originalName: string;
  vaultPath: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
}

export interface ReviewCard {
  id: string;
  title: string;
  prompt: string;
  answer: string;
  sourcePath: string | null;
  projectId: string | null;
  tags: string[];
  /** User-defined competency axis used by the FSRS-aware Skill Radar. */
  skillArea?: string | null;
  /** Stable importer key (Anki GUID + card ordinal) for safe re-imports. */
  sourceKey?: string;
  sourceDeckId?: string;
  /** Rich source metadata for an imported Anki card. */
  anki?: ReviewAnkiCardSource;
  /** Canonical FSRS-6 memory state; absent only on legacy records awaiting migration. */
  fsrs?: ReviewFSRSState;
  state: ReviewCardState;
  dueAt: number;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  lastReviewedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/** Immutable scheduling history for one review response. */
export interface ReviewLog {
  id: string;
  cardId: string;
  rating: ReviewRating;
  /** User-declared confidence before revealing the FSRS grade. */
  confidence?: ReviewConfidence;
  /** Button selected before confidence mapping; rating remains the actual FSRS input. */
  selectedRating?: ReviewRating;
  /** Time from card presentation to grade selection; capped at 60 seconds. */
  timeSpentMs?: number;
  reviewedAt: number;
  previousState: ReviewCardState;
  nextState: ReviewCardState;
  previousDueAt: number;
  nextDueAt: number;
  intervalDays: number;
  /** FSRS memory-state transition and scheduler log; absent on pre-FSRS history. */
  fsrs?: ReviewFSRSLog;
}

export interface WorkspaceSnapshot {
  schemaVersion: number;
  exportedAt: number;
  tasks: Task[];
  projects: Project[];
  boards: Board[];
  tags: Tag[];
  taskTags: TaskTag[];
  dependencies: TaskDependency[];
  statuses: TaskStatusDefinition[];
  priorities: PriorityDefinition[];
  fieldDefinitions: TaskFieldDefinition[];
  timeEntries: TimeEntry[];
  recurrenceRules: RecurrenceRule[];
  savedViews: SavedView[];
  dashboards: Dashboard[];
  widgets: DashboardWidget[];
  activityLog: ActivityRecord[];
  syncChanges: SyncChange[];
  /** Persisted task issue-key counter; absent in backups created before schema v6. */
  taskSequences?: TaskSequence[];
  projectGoals: ProjectGoal[];
  projectMilestones: ProjectMilestone[];
  projectCrmRecords: ProjectCrmRecord[];
  projectCrmActivities: ProjectCrmActivity[];
  projectFields: ProjectFieldDefinition[];
  projectMetrics: ProjectMetric[];
  projectTeamMembers: ProjectTeamMember[];
  projectTaskTypes: ProjectTaskType[];
  projectNotes: ProjectNote[];
  crmContacts?: CrmContact[];
  crmCompanies?: CrmCompany[];
  crmDeals?: CrmDeal[];
  crmActivities?: CrmActivity[];
  /** Workspace-wide goals introduced in snapshot schema v8. */
  globalGoals?: GlobalGoal[];
  habits?: Habit[];
  habitTrackingRevisions?: HabitTrackingRevision[];
  habitScheduleRevisions?: HabitScheduleRevision[];
  habitEntries?: HabitEntry[];
  habitExceptions?: HabitException[];
  /** Review cards and their scheduling history introduced in snapshot schema v10. */
  reviewCards?: ReviewCard[];
  reviewLogs?: ReviewLog[];
  /** Imported Anki deck metadata and local media references introduced in schema v11. */
  reviewDecks?: ReviewDeck[];
  reviewMediaFiles?: ReviewMediaFile[];
}

export const DEFAULT_STATUSES: TaskStatusDefinition[] = [
  { id: "inbox", label: "Inbox", color: "#70a9e8", order: 0, isCompleted: false, isDefault: true },
  { id: "todo", label: "To do", color: "#9aa5ba", order: 1, isCompleted: false, isDefault: true },
  { id: "in-progress", label: "In progress", color: "#827aff", order: 2, isCompleted: false, isDefault: true },
  { id: "done", label: "Completed", color: "#60c7a0", order: 3, isCompleted: true, isDefault: true },
  { id: "cancelled", label: "Cancelled", color: "#7b8495", order: 4, isCompleted: false, isDefault: true }
];

export const DEFAULT_PRIORITIES: PriorityDefinition[] = [
  { level: 0, label: "Low", color: "#70a9e8", order: 0 },
  { level: 1, label: "Normal", color: "#9aa5ba", order: 1 },
  { level: 2, label: "High", color: "#e3b46a", order: 2 },
  { level: 3, label: "Urgent", color: "#e47782", order: 3 }
];
