export const BACKUP_FORMAT = 'task-workspace-backup';
export const BACKUP_FORMAT_VERSION = 1;

const COLLECTIONS = [
  'tasks', 'projects', 'boards', 'tags', 'taskTags', 'dependencies', 'timeEntries',
  'recurrenceRules', 'savedViews', 'dashboards', 'widgets', 'activityLog', 'syncChanges',
  'projectGoals', 'projectMilestones', 'projectCrmRecords', 'projectCrmActivities', 'projectFields',
  'projectMetrics', 'projectTeamMembers', 'projectTaskTypes', 'projectNotes', 'taskSequences',
  'crmContacts', 'crmCompanies', 'crmDeals', 'crmActivities', 'globalGoals',
  'habits', 'habitTrackingRevisions', 'habitScheduleRevisions', 'habitEntries', 'habitExceptions',
  'reviewCards', 'reviewLogs'
];

const REQUIRED_FIELDS = {
  tasks: ['id', 'title', 'status'],
  projects: ['id', 'name'],
  boards: ['id', 'name'],
  tags: ['id', 'name'],
  taskTags: ['taskId', 'tagId'],
  dependencies: ['taskId', 'dependsOnTaskId', 'relationType'],
  timeEntries: ['id', 'taskId'],
  recurrenceRules: ['id', 'taskId', 'frequency'],
  savedViews: ['id', 'name', 'module'],
  dashboards: ['id', 'name'],
  widgets: ['id', 'dashboardId', 'type'],
  activityLog: ['id', 'entityType', 'entityId', 'action'],
  syncChanges: ['id', 'entityType', 'entityId', 'operation', 'syncStatus'],
  projectGoals: ['id', 'projectId', 'title'],
  projectMilestones: ['id', 'projectId', 'title'],
  projectCrmRecords: ['id', 'projectId', 'type', 'name'],
  projectCrmActivities: ['id', 'projectId', 'type', 'title'],
  projectFields: ['id', 'projectId', 'key', 'name'],
  projectMetrics: ['id', 'projectId', 'name'],
  projectTeamMembers: ['id', 'projectId', 'name'],
  projectTaskTypes: ['id', 'projectId', 'name'],
  projectNotes: ['id', 'projectId', 'title'],
  taskSequences: ['id', 'prefix'],
  crmContacts: ['id', 'name'],
  crmCompanies: ['id', 'name'],
  crmDeals: ['id', 'title', 'stage'],
  crmActivities: ['id', 'title', 'type'],
  globalGoals: ['id', 'title', 'status'],
  habits: ['id', 'name', 'status', 'currentTrackingRevisionId', 'currentScheduleRevisionId'],
  habitTrackingRevisions: ['id', 'habitId', 'effectiveFrom'],
  habitScheduleRevisions: ['id', 'habitId', 'effectiveFrom'],
  habitEntries: ['id', 'habitId', 'localDate', 'trackingRevisionId'],
  habitExceptions: ['id', 'habitId', 'startDate', 'endDate', 'kind'],
  reviewCards: ['id', 'title', 'prompt', 'answer', 'state'],
  reviewLogs: ['id', 'cardId', 'rating', 'previousState', 'nextState']
};

/** Parse and normalize a Achernus backup envelope without touching storage. */
export function parseBackup(raw, defaults = {}) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!isRecord(parsed) || parsed.format !== BACKUP_FORMAT || parsed.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error('This file is not a supported Achernus backup.');
  }
  if (!Number.isFinite(parsed.exportedAt)) {
    throw new Error('The backup has an invalid export timestamp.');
  }

  const snapshot = parsed.snapshot;
  if (!isRecord(snapshot) || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10].includes(snapshot.schemaVersion)
    || typeof snapshot.exportedAt !== 'number' || !Number.isFinite(snapshot.exportedAt)) {
    throw new Error('The backup has an invalid or unsupported snapshot header.');
  }

  for (const name of COLLECTIONS) {
    if (!Array.isArray(snapshot[name])) {
      const legacyOptional = (name === 'boards' && snapshot.schemaVersion < 3)
        || (name.startsWith('project') && snapshot.schemaVersion < 4)
        || (name === 'projectTaskTypes' && snapshot.schemaVersion < 5)
        || (name === 'taskSequences' && snapshot.schemaVersion < 6)
        || (name.startsWith('crm') && snapshot.schemaVersion < 7)
        || (name === 'globalGoals' && snapshot.schemaVersion < 8)
        || (name.startsWith('habit') && snapshot.schemaVersion < 9)
        || (name.startsWith('review') && snapshot.schemaVersion < 10);
      if (!legacyOptional) throw new Error(`The backup is incomplete: "${name}" is missing or invalid.`);
    }
  }

  if (snapshot.schemaVersion >= 6 && Array.isArray(snapshot.taskSequences) && snapshot.taskSequences.some((row) => !Number.isSafeInteger(row?.nextNumber) || row.nextNumber < 1)) {
    throw new Error('The backup contains an invalid task issue-key sequence.');
  }

  for (const [collection, fields] of Object.entries(REQUIRED_FIELDS)) {
    const records = snapshot[collection];
    if (!Array.isArray(records)) continue;
    const invalid = records.some((record) => !isRecord(record) || fields.some((field) => typeof record[field] !== 'string'));
    if (invalid) throw new Error(`The backup contains an invalid record in "${collection}".`);
  }

  return {
    ...snapshot,
    schemaVersion: snapshot.schemaVersion >= 10 ? 10 : snapshot.schemaVersion === 9 ? 9 : 8,
    boards: arrayOrEmpty(snapshot.boards),
    statuses: arrayOrFallback(snapshot.statuses, defaults.statuses),
    priorities: arrayOrFallback(snapshot.priorities, defaults.priorities),
    fieldDefinitions: arrayOrEmpty(snapshot.fieldDefinitions),
    projectGoals: arrayOrEmpty(snapshot.projectGoals),
    projectMilestones: arrayOrEmpty(snapshot.projectMilestones),
    projectCrmRecords: arrayOrEmpty(snapshot.projectCrmRecords),
    projectCrmActivities: arrayOrEmpty(snapshot.projectCrmActivities),
    projectFields: arrayOrEmpty(snapshot.projectFields),
    projectMetrics: arrayOrEmpty(snapshot.projectMetrics),
    projectTeamMembers: arrayOrEmpty(snapshot.projectTeamMembers),
    projectTaskTypes: arrayOrEmpty(snapshot.projectTaskTypes),
    projectNotes: arrayOrEmpty(snapshot.projectNotes),
    taskSequences: arrayOrEmpty(snapshot.taskSequences),
    crmContacts: arrayOrEmpty(snapshot.crmContacts),
    crmCompanies: arrayOrEmpty(snapshot.crmCompanies),
    crmDeals: arrayOrEmpty(snapshot.crmDeals),
    crmActivities: arrayOrEmpty(snapshot.crmActivities),
    globalGoals: arrayOrEmpty(snapshot.globalGoals),
    habits: arrayOrEmpty(snapshot.habits),
    habitTrackingRevisions: arrayOrEmpty(snapshot.habitTrackingRevisions),
    habitScheduleRevisions: arrayOrEmpty(snapshot.habitScheduleRevisions),
    habitEntries: arrayOrEmpty(snapshot.habitEntries),
    habitExceptions: arrayOrEmpty(snapshot.habitExceptions),
    reviewCards: arrayOrEmpty(snapshot.reviewCards),
    reviewLogs: arrayOrEmpty(snapshot.reviewLogs)
  };
}

function arrayOrEmpty(value) {
  return Array.isArray(value) ? value : [];
}

function arrayOrFallback(value, fallback) {
  return Array.isArray(value) ? value : (Array.isArray(fallback) ? fallback : []);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
