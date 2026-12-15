import { normalizeGoalKeyResults, normalizeMilestoneDependencies } from "./project-operations.mjs";

const COLLECTIONS = [
  "goals", "milestones", "crmRecords", "crmActivities", "fields",
  "metrics", "teamMembers", "taskTypes", "notes"
];

const EMPTY_DATA = Object.freeze({
  goals: [], milestones: [], crmRecords: [], crmActivities: [], fields: [],
  metrics: [], teamMembers: [], taskTypes: [], notes: []
});

/**
 * Normalizes legacy project-space data and protects per-project relationships.
 * Missing optional links are cleared; cross-project records and duplicate IDs/keys are rejected.
 */
export function normalizeProjectWorkspaceData(projectId, input) {
  if (typeof projectId !== "string" || !projectId.trim()) throw new Error("A valid project ID is required.");
  if (input !== undefined && input !== null && (typeof input !== "object" || Array.isArray(input))) {
    throw new Error("Project workspace data must be an object.");
  }

  const source = input ?? {};
  const normalized = { ...EMPTY_DATA };
  for (const name of COLLECTIONS) {
    const rows = source[name] ?? [];
    if (!Array.isArray(rows)) throw new Error(`Project ${name} must be a list.`);
    const ids = new Set();
    normalized[name] = rows.map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Invalid record in project ${name}.`);
      }
      const id = typeof row.id === "string" ? row.id.trim() : "";
      if (!id || ids.has(id)) throw new Error(`Invalid or duplicate record in project ${name}.`);
      if (row.projectId && row.projectId !== projectId) {
        throw new Error(`Record “${id}” belongs to another project.`);
      }
      ids.add(id);
      return { ...row, id, projectId };
    });
  }

  const fieldKeys = new Set();
  for (const field of normalized.fields) {
    const key = typeof field.key === "string" ? field.key.trim() : "";
    const normalizedKey = key.toLowerCase();
    if (!key || fieldKeys.has(normalizedKey)) throw new Error("Project field keys must be unique and non-empty.");
    fieldKeys.add(normalizedKey);
    field.key = key;
    if (Array.isArray(field.options)) field.options = Array.from(new Set(field.options.map(String).map((item) => item.trim()).filter(Boolean)));
  }

  const memberIds = new Set(normalized.teamMembers.map((member) => member.id));
  normalized.goals = normalized.goals.map((goal) => ({
    ...goal,
    ownerMemberId: memberIds.has(goal.ownerMemberId) ? goal.ownerMemberId : null,
    linkedTaskIds: normalizeStringIds(goal.linkedTaskIds),
    keyResults: normalizeGoalKeyResults(goal.keyResults)
  }));
  normalized.milestones = normalizeMilestoneDependencies(normalized.milestones.map((milestone) => ({
    ...milestone,
    ownerMemberId: memberIds.has(milestone.ownerMemberId) ? milestone.ownerMemberId : null,
    linkedTaskIds: normalizeStringIds(milestone.linkedTaskIds),
    dependsOnMilestoneIds: normalizeStringIds(milestone.dependsOnMilestoneIds)
  })));

  const recordById = new Map(normalized.crmRecords.map((record) => [record.id, record]));
  normalized.crmRecords = normalized.crmRecords.map((record) => {
    const lifecycleStage = ["lead", "prospect", "customer", "partner", "inactive"].includes(record.lifecycleStage) ? record.lifecycleStage : "lead";
    const common = {
      ...record,
      lifecycleStage,
      nextFollowUpAt: Number.isFinite(record.nextFollowUpAt) ? record.nextFollowUpAt : null,
      ownerMemberId: memberIds.has(record.ownerMemberId) ? record.ownerMemberId : null
    };
    if (record.type === "company") return { ...common, companyId: null };
    const company = recordById.get(record.companyId);
    const validCompany = company?.type === "company" && company.id !== record.id ? company : null;
    return { ...common, companyId: validCompany?.id ?? null, companyName: validCompany?.name ?? String(record.companyName ?? "") };
  });
  const crmRecordIds = new Set(normalized.crmRecords.map((record) => record.id));
  normalized.crmActivities = normalized.crmActivities.map((activity) => ({
    ...activity,
    recordId: crmRecordIds.has(activity.recordId) ? activity.recordId : null
  }));
  normalized.notes = normalized.notes.map((note) => ({ ...note, tags: normalizeStringIds(note.tags), relatedTaskIds: normalizeStringIds(note.relatedTaskIds) }));
  normalized.taskTypes = normalized.taskTypes.map((type, index) => ({ ...type, order: Number.isFinite(type.order) ? type.order : index }));
  normalized.metrics = normalized.metrics.map((metric) => ({
    ...metric,
    history: Array.isArray(metric.history) ? metric.history.filter((point) => point && Number.isFinite(point.value) && Number.isFinite(point.recordedAt)) : []
  }));

  return normalized;
}

function normalizeStringIds(value) {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim())));
}
