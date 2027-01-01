export const BACKUP_FORMAT = 'task-workspace-backup';
export const BACKUP_FORMAT_VERSION = 1;

const COLLECTIONS = [
  'tasks', 'projects', 'boards', 'tags', 'taskTags', 'dependencies', 'timeEntries',
  'recurrenceRules', 'savedViews', 'dashboards', 'widgets', 'activityLog', 'syncChanges',
  'projectGoals', 'projectMilestones', 'projectCrmRecords', 'projectCrmActivities', 'projectFields',
  'projectMetrics', 'projectTeamMembers', 'projectTaskTypes', 'projectNotes', 'taskSequences',
  'crmContacts', 'crmCompanies', 'crmDeals', 'crmActivities', 'globalGoals',
  'habits', 'habitTrackingRevisions', 'habitScheduleRevisions', 'habitEntries', 'habitExceptions',
  'reviewCards', 'reviewLogs', 'reviewDecks', 'reviewMediaFiles'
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
  reviewLogs: ['id', 'cardId', 'rating', 'previousState', 'nextState'],
  reviewDecks: ['id', 'name', 'sourceFingerprint'],
  reviewMediaFiles: ['id', 'deckId', 'originalName', 'vaultPath']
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
  if (!isRecord(snapshot) || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(snapshot.schemaVersion)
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
        || (name.startsWith('review') && snapshot.schemaVersion < (name === 'reviewCards' || name === 'reviewLogs' ? 10 : 11));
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

  if (snapshot.schemaVersion >= 10) {
    const states = new Set(['new', 'learning', 'review', 'suspended']);
    const ratings = new Set(['again', 'hard', 'good', 'easy']);
    const invalidCard = snapshot.reviewCards.some((card) =>
      !states.has(card.state)
      || !(card.sourcePath === null || typeof card.sourcePath === 'string')
      || !(card.projectId === null || typeof card.projectId === 'string')
      || !Array.isArray(card.tags) || card.tags.some((tag) => typeof tag !== 'string')
      || !['dueAt', 'intervalDays', 'easeFactor', 'repetitions', 'lapses', 'createdAt', 'updatedAt'].every((key) => Number.isFinite(card[key]))
      || !(card.lastReviewedAt === null || Number.isFinite(card.lastReviewedAt))
    );
    const invalidLog = snapshot.reviewLogs.some((log) =>
      !ratings.has(log.rating) || !states.has(log.previousState) || !states.has(log.nextState)
      || !['reviewedAt', 'previousDueAt', 'nextDueAt', 'intervalDays'].every((key) => Number.isFinite(log[key]))
    );
    if (invalidCard || invalidLog) throw new Error('The backup contains an invalid Review record.');
  }

  if (snapshot.schemaVersion >= 11) {
    const invalidDeck = snapshot.reviewDecks.some((deck) =>
      typeof deck.description !== 'string'
      || typeof deck.sourcePackageName !== 'string'
      || typeof deck.sourceFingerprint !== 'string'
      || ![1, 2, 3].includes(deck.packageFormat)
      || !['importedAt', 'updatedAt', 'noteCount', 'cardCount', 'mediaCount'].every((key) => Number.isFinite(deck[key]))
      || !Array.isArray(deck.deckNames) || !Array.isArray(deck.noteTypes)
    );
    const invalidMedia = snapshot.reviewMediaFiles.some((media) =>
      typeof media.originalName !== 'string' || typeof media.vaultPath !== 'string'
      || typeof media.mimeType !== 'string'
      || !Number.isFinite(media.sizeBytes) || media.sizeBytes < 0
      || !Number.isFinite(media.createdAt)
    );
    if (invalidDeck || invalidMedia) throw new Error('The backup contains invalid imported Anki deck metadata.');
  }

  return {
    ...snapshot,
    schemaVersion: snapshot.schemaVersion >= 11 ? 11 : snapshot.schemaVersion >= 10 ? 10 : snapshot.schemaVersion === 9 ? 9 : 8,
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
    reviewLogs: arrayOrEmpty(snapshot.reviewLogs),
    reviewDecks: arrayOrEmpty(snapshot.reviewDecks),
    reviewMediaFiles: arrayOrEmpty(snapshot.reviewMediaFiles)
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
