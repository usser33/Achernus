import test from "node:test";
import assert from "node:assert/strict";
import { normalizeProjectWorkspaceData } from "../src/domain/projects/project-workspace-validation.mjs";

const base = (overrides = {}) => ({
  goals: [], milestones: [], crmRecords: [], crmActivities: [], fields: [], metrics: [],
  teamMembers: [], taskTypes: [], notes: [], ...overrides
});

test("legacy or partial project workspace data receives every missing collection", () => {
  const result = normalizeProjectWorkspaceData("p1", { goals: [{ id: "g1", title: "Goal" }] });
  assert.equal(result.goals[0].projectId, "p1");
  assert.deepEqual(result.milestones, []);
  assert.deepEqual(result.crmRecords, []);
  assert.deepEqual(result.notes, []);
});

test("records cannot be saved under a different project owner", () => {
  assert.throws(
    () => normalizeProjectWorkspaceData("p1", base({ goals: [{ id: "g1", projectId: "p2", title: "Foreign" }] })),
    /belongs to another project/
  );
});

test("duplicate IDs and duplicate custom field keys are rejected", () => {
  assert.throws(() => normalizeProjectWorkspaceData("p1", base({ notes: [{ id: "n1" }, { id: "n1" }] })), /duplicate record/);
  assert.throws(() => normalizeProjectWorkspaceData("p1", base({ fields: [{ id: "f1", key: "budget" }, { id: "f2", key: "Budget" }] })), /keys must be unique/);
});

test("missing team owners are cleared and linked task IDs are deduplicated", () => {
  const result = normalizeProjectWorkspaceData("p1", base({
    teamMembers: [{ id: "m1", name: "A" }],
    goals: [{ id: "g1", ownerMemberId: "missing", linkedTaskIds: ["t1", "t1", "t2", ""] }],
    milestones: [{ id: "ms1", ownerMemberId: "m1", linkedTaskIds: "invalid" }]
  }));
  assert.equal(result.goals[0].ownerMemberId, null);
  assert.deepEqual(result.goals[0].linkedTaskIds, ["t1", "t2"]);
  assert.equal(result.milestones[0].ownerMemberId, "m1");
  assert.deepEqual(result.milestones[0].linkedTaskIds, []);
});

test("company relationships only point to valid company records and preserve legacy company names", () => {
  const result = normalizeProjectWorkspaceData("p1", base({
    crmRecords: [
      { id: "co1", type: "company", name: "Acme", companyId: "co1" },
      { id: "c1", type: "contact", name: "Sam", companyId: "co1", companyName: "Old Acme" },
      { id: "c2", type: "contact", name: "Lee", companyId: "missing", companyName: "Legacy Co" },
      { id: "c3", type: "contact", name: "Jo", companyId: "c1", companyName: "Wrong relation" }
    ]
  }));
  assert.equal(result.crmRecords[0].companyId, null);
  assert.equal(result.crmRecords[1].companyId, "co1");
  assert.equal(result.crmRecords[1].companyName, "Acme");
  assert.equal(result.crmRecords[2].companyId, null);
  assert.equal(result.crmRecords[2].companyName, "Legacy Co");
  assert.equal(result.crmRecords[3].companyId, null);
  assert.equal(result.crmRecords[3].companyName, "Wrong relation");
});

test("CRM activity references to deleted records are cleared", () => {
  const result = normalizeProjectWorkspaceData("p1", base({
    crmActivities: [{ id: "a1", recordId: "missing" }, { id: "a2", recordId: null }]
  }));
  assert.equal(result.crmActivities[0].recordId, null);
  assert.equal(result.crmActivities[1].recordId, null);
});

test("note tags are unique non-empty strings and metric histories are sanitized", () => {
  const result = normalizeProjectWorkspaceData("p1", base({
    notes: [{ id: "n1", tags: ["brief", " brief ", "", 3] }],
    metrics: [{ id: "m1", history: [{ id: "h1", value: 1, recordedAt: 10 }, { id: "bad", value: Infinity, recordedAt: 11 }] }]
  }));
  assert.deepEqual(result.notes[0].tags, ["brief"]);
  assert.deepEqual(result.metrics[0].history, [{ id: "h1", value: 1, recordedAt: 10 }]);
});
