import test from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, parseBackup } from '../src/core/storage/backup-format.mjs';

const timestamp = 1_800_000_000_000;
const baseCollections = {
  tasks: [{ id: 'task-1', title: 'Preserve the project archive', status: 'todo' }],
  projects: [{ id: 'project-1', name: 'Archive' }],
  tags: [], taskTags: [], dependencies: [], timeEntries: [], recurrenceRules: [],
  savedViews: [], dashboards: [], widgets: [], activityLog: [], syncChanges: [], taskSequences: [{ id: 'tasks', prefix: 'UVO', nextNumber: 2 }], globalGoals: []
};
const envelope = (snapshot, extra = {}, schemaVersion = 8) => JSON.stringify({
  format: BACKUP_FORMAT,
  formatVersion: BACKUP_FORMAT_VERSION,
  exportedAt: timestamp,
  snapshot: { schemaVersion, exportedAt: timestamp, ...baseCollections, ...snapshot },
  ...extra
});
const crmCollections = { crmContacts: [], crmCompanies: [], crmDeals: [], crmActivities: [] };
const projectCollections = {
  boards: [], projectGoals: [], projectMilestones: [], projectCrmRecords: [], projectCrmActivities: [],
  projectFields: [], projectMetrics: [], projectTeamMembers: [], projectTaskTypes: [], projectNotes: []
};
const defaults = {
  statuses: [{ id: 'todo', label: 'To do', order: 0, isCompleted: false, isDefault: true, color: '#888888' }],
  priorities: [{ level: 1, label: 'Normal', color: '#888888', order: 0 }]
};

test('parses a complete current backup without dropping collections', () => {
  const parsed = parseBackup(envelope({
    boards: [{ id: 'board-1', name: 'Main' }], statuses: defaults.statuses,
    priorities: defaults.priorities, fieldDefinitions: [],
    projectGoals: [], projectMilestones: [], projectCrmRecords: [], projectCrmActivities: [],
    projectFields: [], projectMetrics: [], projectTeamMembers: [], projectTaskTypes: [], projectNotes: [], ...crmCollections
  }), defaults);
  assert.equal(parsed.schemaVersion, 8);
  assert.equal(parsed.tasks[0].id, 'task-1');
  assert.equal(parsed.boards[0].id, 'board-1');
});

test('normalizes a schema 1 backup and supplies later collections and defaults', () => {
  const legacy = JSON.stringify({ format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, exportedAt: timestamp, snapshot: { schemaVersion: 1, exportedAt: timestamp, ...baseCollections } });
  const parsed = parseBackup(legacy, defaults);
  assert.equal(parsed.schemaVersion, 8);
  assert.deepEqual(parsed.boards, []);
  assert.deepEqual(parsed.projectGoals, []);
  assert.deepEqual(parsed.projectTaskTypes, []);
  assert.deepEqual(parsed.statuses, defaults.statuses);
  assert.deepEqual(parsed.priorities, defaults.priorities);
});

test('normalizes schema 2 backups that predate boards and project dashboards', () => {
  const schema2 = JSON.stringify({ format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, exportedAt: timestamp, snapshot: { schemaVersion: 2, exportedAt: timestamp, ...baseCollections } });
  const parsed = parseBackup(schema2, defaults);
  assert.deepEqual(parsed.boards, []);
  assert.deepEqual(parsed.projectGoals, []);
  assert.equal(parsed.schemaVersion, 8);
});

test('accepts schema 3 backups with boards but without project-space collections', () => {
  const schema3 = JSON.stringify({ format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, exportedAt: timestamp, snapshot: { schemaVersion: 3, exportedAt: timestamp, ...baseCollections, boards: [{ id: 'board-3', name: 'Legacy board' }] } });
  const parsed = parseBackup(schema3, defaults);
  assert.equal(parsed.boards[0].id, 'board-3');
  assert.deepEqual(parsed.projectGoals, []);
  assert.equal(parsed.schemaVersion, 8);
});

test('normalizes schema 4 backups that predate project task types', () => {
  const schema4 = { ...baseCollections, ...projectCollections, projectTaskTypes: undefined };
  delete schema4.projectTaskTypes;
  const parsed = parseBackup(envelope(schema4, {}, 4), defaults);
  assert.deepEqual(parsed.projectTaskTypes, []);
  assert.equal(parsed.schemaVersion, 8);
});

test('schema 7 backups without the Global Goals collection remain restorable', () => {
  const legacy = { ...baseCollections, ...projectCollections, ...crmCollections };
  delete legacy.globalGoals;
  const parsed = parseBackup(envelope(legacy, {}, 7), defaults);
  assert.deepEqual(parsed.globalGoals, []);
  assert.equal(parsed.schemaVersion, 8);
});

test('schema 8 backups remain compatible and receive empty habit collections', () => {
  const parsed = parseBackup(envelope({
    ...projectCollections, ...crmCollections, statuses: defaults.statuses,
    priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 8), defaults);
  assert.equal(parsed.schemaVersion, 8);
  assert.deepEqual(parsed.habits, []);
  assert.deepEqual(parsed.habitTrackingRevisions, []);
  assert.deepEqual(parsed.habitScheduleRevisions, []);
  assert.deepEqual(parsed.habitEntries, []);
  assert.deepEqual(parsed.habitExceptions, []);
});


const habitCollections = {
  habits: [{ id: 'habit-1', name: 'Read', status: 'active', currentTrackingRevisionId: 'tracking-1', currentScheduleRevisionId: 'schedule-1' }],
  habitTrackingRevisions: [{ id: 'tracking-1', habitId: 'habit-1', effectiveFrom: '2026-12-31' }],
  habitScheduleRevisions: [{ id: 'schedule-1', habitId: 'habit-1', effectiveFrom: '2026-12-31' }],
  habitEntries: [{ id: 'entry-1', habitId: 'habit-1', localDate: '2026-12-31', trackingRevisionId: 'tracking-1' }],
  habitExceptions: [{ id: 'exception-1', habitId: 'habit-1', startDate: '2026-12-31', endDate: '2026-12-31', kind: 'rest' }]
};

test('schema 9 backups preserve every Habits collection', () => {
  const parsed = parseBackup(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections,
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 9), defaults);
  assert.equal(parsed.schemaVersion, 9);
  assert.equal(parsed.habits[0].id, 'habit-1');
  assert.equal(parsed.habitTrackingRevisions[0].id, 'tracking-1');
  assert.equal(parsed.habitScheduleRevisions[0].id, 'schedule-1');
  assert.equal(parsed.habitEntries[0].id, 'entry-1');
  assert.equal(parsed.habitExceptions[0].id, 'exception-1');
});

test('schema 9 backups require every Habits collection', () => {
  const payload = JSON.parse(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections,
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 9));
  delete payload.snapshot.habitEntries;
  assert.throws(() => parseBackup(JSON.stringify(payload), defaults), /"habitEntries" is missing or invalid/);
});

test('rejects malformed Habits records before restore', () => {
  assert.throws(() => parseBackup(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections,
    habits: [{ id: 'habit-1', name: 'Read', status: 'active' }],
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 9), defaults), /invalid record in "habits"/);
});

test('schema 8 backups require the Global Goals collection', () => {
  const payload = JSON.parse(envelope({ ...projectCollections, ...crmCollections }));
  delete payload.snapshot.globalGoals;
  assert.throws(() => parseBackup(JSON.stringify(payload), defaults), /"globalGoals" is missing or invalid/);
});

test('rejects malformed JSON', () => {
  assert.throws(() => parseBackup('{broken'), /not valid JSON/);
});

test('rejects unknown format identifiers and envelope versions', () => {
  assert.throws(() => parseBackup(envelope({}, { format: 'other' })), /not a supported/);
  assert.throws(() => parseBackup(envelope({}, { formatVersion: 2 })), /not a supported/);
});

test('rejects invalid envelope timestamps and unsupported schema versions', () => {
  assert.throws(() => parseBackup(envelope({}, { exportedAt: 'today' })), /export timestamp/);
  assert.throws(() => parseBackup(envelope({}, {}, 12)), /invalid or unsupported/);
});

test('rejects backups missing required current-schema collections', () => {
  const broken = { ...baseCollections, ...projectCollections, ...crmCollections, statuses: [], priorities: [], fieldDefinitions: [] };
  delete broken.tasks;
  const malformed = JSON.parse(envelope(broken));
  delete malformed.snapshot.tasks;
  assert.throws(() => parseBackup(JSON.stringify(malformed)), /"tasks" is missing or invalid/);
});

test('schema 5 backups remain restorable without task sequences', () => {
  const legacy = JSON.stringify({ format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, exportedAt: timestamp, snapshot: { schemaVersion: 5, exportedAt: timestamp, ...baseCollections, ...projectCollections, boards: [], fieldDefinitions: [], statuses: [], priorities: [], taskSequences: undefined } });
  const payload = JSON.parse(legacy);
  delete payload.snapshot.taskSequences;
  const parsed = parseBackup(JSON.stringify(payload), defaults);
  assert.deepEqual(parsed.taskSequences, []);
  assert.equal(parsed.schemaVersion, 8);
});

test('schema 6 backups reject an invalid task sequence counter', () => {
  assert.throws(() => parseBackup(envelope({ ...projectCollections, ...crmCollections, boards: [], fieldDefinitions: [], statuses: [], priorities: [], taskSequences: [{ id: 'tasks', prefix: 'UVO', nextNumber: 0 }] }, {}, 6), defaults), /invalid task issue-key sequence/);
});

test('rejects malformed task and project records before restore', () => {
  assert.throws(() => parseBackup(envelope({ ...projectCollections, ...crmCollections, tasks: [{ id: 'task-1', title: 42, status: 'todo' }] })), /invalid record in "tasks"/);
  assert.throws(() => parseBackup(envelope({ ...projectCollections, ...crmCollections, projects: [{ id: 'project-1' }] })), /invalid record in "projects"/);
});


const reviewCollections = {
  reviewCards: [{
    id: 'review-1', title: 'Cell', prompt: 'What is a cell?', answer: 'The basic unit of life.',
    state: 'new', sourcePath: null, projectId: null, tags: [], dueAt: timestamp,
    intervalDays: 0, easeFactor: 2.5, repetitions: 0, lapses: 0,
    lastReviewedAt: null, createdAt: timestamp, updatedAt: timestamp
  }],
  reviewLogs: [{
    id: 'review-log-1', cardId: 'review-1', rating: 'good', reviewedAt: timestamp,
    previousState: 'new', nextState: 'review', previousDueAt: timestamp, nextDueAt: timestamp + 86400000, intervalDays: 1
  }]
};

test('schema 10 backups preserve Review cards and scheduling history', () => {
  const parsed = parseBackup(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections, ...reviewCollections,
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 10), defaults);
  assert.equal(parsed.schemaVersion, 10);
  assert.equal(parsed.reviewCards[0].id, 'review-1');
  assert.equal(parsed.reviewLogs[0].cardId, 'review-1');
});

test('schema 10 backups require both Review collections', () => {
  const payload = JSON.parse(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections, ...reviewCollections,
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 10));
  delete payload.snapshot.reviewLogs;
  assert.throws(() => parseBackup(JSON.stringify(payload), defaults), /"reviewLogs" is missing or invalid/);
});

test('older schema 9 backups remain compatible and receive empty Review collections', () => {
  const parsed = parseBackup(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections,
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 9), defaults);
  assert.equal(parsed.schemaVersion, 9);
  assert.deepEqual(parsed.reviewCards, []);
  assert.deepEqual(parsed.reviewLogs, []);
});

test('rejects malformed Review cards and history records in schema 10 backups', () => {
  const malformedCard = JSON.parse(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections, ...reviewCollections,
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 10));
  malformedCard.snapshot.reviewCards[0].state = 'unknown';
  assert.throws(() => parseBackup(JSON.stringify(malformedCard), defaults), /invalid Review record/);

  const malformedLog = JSON.parse(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections, ...reviewCollections,
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 10));
  malformedLog.snapshot.reviewLogs[0].rating = 'perfect';
  assert.throws(() => parseBackup(JSON.stringify(malformedLog), defaults), /invalid Review record/);
});

test('schema 11 backups preserve imported Anki deck metadata and media index', () => {
  const parsed = parseBackup(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections, ...reviewCollections,
    reviewDecks: [{
      id: 'anki-deck', name: 'Biology', description: 'Shared deck', sourcePackageName: 'biology.apkg',
      sourceFingerprint: 'abc123', packageFormat: 3, importedAt: timestamp, updatedAt: timestamp,
      noteCount: 4, cardCount: 5, mediaCount: 2, deckNames: ['Biology'], noteTypes: []
    }],
    reviewMediaFiles: [{
      id: 'anki-deck:audio.mp3', deckId: 'anki-deck', originalName: 'audio.mp3',
      vaultPath: 'Achernus/Review Media/anki-deck/audio.mp3', mimeType: 'audio/mpeg',
      sizeBytes: 1024, createdAt: timestamp
    }],
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 11), defaults);
  assert.equal(parsed.schemaVersion, 11);
  assert.equal(parsed.reviewDecks[0].id, 'anki-deck');
  assert.equal(parsed.reviewMediaFiles[0].originalName, 'audio.mp3');
});

test('schema 10 backups remain compatible with empty Anki deck collections', () => {
  const parsed = parseBackup(envelope({
    ...projectCollections, ...crmCollections, ...habitCollections, ...reviewCollections,
    statuses: defaults.statuses, priorities: defaults.priorities, fieldDefinitions: []
  }, {}, 10), defaults);
  assert.equal(parsed.schemaVersion, 10);
  assert.deepEqual(parsed.reviewDecks, []);
  assert.deepEqual(parsed.reviewMediaFiles, []);
});
