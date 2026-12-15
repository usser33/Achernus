import type { WorkspaceSnapshot } from "../../core/models/entities";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";

export type HealthSeverity = "error" | "warning" | "info";

export interface DataHealthFinding {
  id: string;
  severity: HealthSeverity;
  category: string;
  title: string;
  detail: string;
  recommendation: string;
  entityType: string;
  entityId: string;
}

export interface DataHealthNote {
  id: string;
  projectId: string | null;
  title: string;
  relatedTaskIds: string[];
  createdAt: number;
  updatedAt: number;
  filePath: string;
  sizeBytes: number;
}

export interface DataHealthNotesIndex {
  notes: DataHealthNote[];
  unindexedFiles: Array<{ filePath: string; reason: string }>;
}

export interface DataHealthNotesSource {
  inspectForHealth(): Promise<DataHealthNotesIndex>;
}

export interface DataHealthReport {
  scannedAt: number;
  durationMs: number;
  totalRecords: number;
  noteFilesScanned: number;
  findings: DataHealthFinding[];
  counts: Record<HealthSeverity, number>;
  truncated: boolean;
}

const MAX_FINDINGS = 2000;

/** Read-only integrity inspection. No record is modified or removed by a scan. */
export class DataHealthService {
  constructor(
    private readonly persistence: PersistenceAdapter,
    private readonly notesSource?: DataHealthNotesSource
  ) {}

  async scan(): Promise<DataHealthReport> {
    const startedAt = Date.now();
    const [snapshot, noteIndex] = await Promise.all([
      this.persistence.exportSnapshot(),
      this.notesSource?.inspectForHealth() ?? Promise.resolve({ notes: [], unindexedFiles: [] })
    ]);
    const findings: DataHealthFinding[] = [];
    let sequence = 0;
    let truncated = false;
    const add = (
      severity: HealthSeverity,
      category: string,
      title: string,
      detail: string,
      recommendation: string,
      entityType: string,
      entityId: string
    ) => {
      if (findings.length >= MAX_FINDINGS) { truncated = true; return; }
      findings.push({ id: `${category}:${entityType}:${entityId}:${sequence++}`, severity, category, title, detail, recommendation, entityType, entityId });
    };

    const tasks = snapshot.tasks ?? [];
    const projects = snapshot.projects ?? [];
    const statuses = snapshot.statuses ?? [];
    const tags = snapshot.tags ?? [];
    const taskIds = new Set(tasks.map((item) => item.id));
    const taskById = new Map(tasks.map((item) => [item.id, item]));
    const taskNames = new Map(tasks.map((item) => [item.id, item.title || item.id]));
    const projectIds = new Set(projects.map((item) => item.id));
    const statusIds = new Set(statuses.map((item) => item.id));
    const priorityLevels = new Set((snapshot.priorities ?? []).map((item) => item.level));
    const tagIds = new Set(tags.map((item) => item.id));

    for (const task of tasks) {
      if (!Number.isFinite(task.createdAt) || !Number.isFinite(task.updatedAt)) {
        add("error", "timestamps", "Task has an invalid timestamp", `Task “${task.title || task.id}” has a non-finite creation or update timestamp.`, "Review this task's dates before editing or exporting it.", "task", task.id);
      }
      if (task.projectId && !projectIds.has(task.projectId)) {
        add("error", "relationships", "Task references a missing project", `Task “${task.title || task.id}” points to project ${task.projectId}, which is not present.`, "Reassign the task to an existing project or leave it unassigned.", "task", task.id);
      }
      if (task.parentId && !taskIds.has(task.parentId)) {
        add("error", "relationships", "Task has a missing parent", `Task “${task.title || task.id}” points to parent task ${task.parentId}, which is not present.`, "Choose an existing parent task or remove the parent link.", "task", task.id);
      }
      if (task.status && statuses.length && !statusIds.has(task.status)) {
        add("warning", "configuration", "Task uses an unknown status", `Task “${task.title || task.id}” uses status “${task.status}”, which is not defined.`, "Select an existing status or recreate the missing status definition.", "task", task.id);
      }
      if (priorityLevels.size && !priorityLevels.has(task.priority)) {
        add("warning", "configuration", "Task uses an unknown priority", `Task “${task.title || task.id}” uses priority level ${task.priority}, which is not defined.`, "Choose an available priority level or recreate the missing definition.", "task", task.id);
      }
      if (task.parentId && taskIds.has(task.parentId)) {
        const parent = taskById.get(task.parentId);
        if (parent && (parent.projectId ?? null) !== (task.projectId ?? null)) {
          add("warning", "relationships", "Parent and child belong to different projects", `Task “${task.title || task.id}” and its parent “${parent.title || parent.id}” are assigned to different projects.`, "Move both tasks into the same project or remove the parent link.", "task", task.id);
        }
      }
      if (task.startAt !== null && task.startAt !== undefined && !Number.isFinite(task.startAt)) {
        add("error", "timestamps", "Task start date is invalid", `Task “${task.title || task.id}” has an invalid start timestamp.`, "Set a valid start date or clear the field.", "task", task.id);
      }
      if (task.dueAt !== null && task.dueAt !== undefined && !Number.isFinite(task.dueAt)) {
        add("error", "timestamps", "Task due date is invalid", `Task “${task.title || task.id}” has an invalid due timestamp.`, "Set a valid due date or clear the field.", "task", task.id);
      }
      if (Number.isFinite(task.startAt) && Number.isFinite(task.dueAt) && task.startAt !== null && task.dueAt !== null && task.startAt > task.dueAt) {
        add("warning", "timestamps", "Task schedule is inverted", `Task “${task.title || task.id}” starts after its due date.`, "Review the start and due dates.", "task", task.id);
      }
    }

    for (const cycle of findParentCycles(tasks)) {
      add("error", "cycles", "Circular parent-task relationship", `The parent chain contains a cycle: ${formatTaskPath(cycle, taskNames)}.`, "Break one parent link in this cycle. The scan does not change it automatically.", "task", cycle[0]);
    }

    const dependencies = snapshot.dependencies ?? [];
    const dependencyGraph = new Map<string, string[]>();
    for (const edge of dependencies) {
      if (!taskIds.has(edge.taskId) || !taskIds.has(edge.dependsOnTaskId)) {
        add("error", "relationships", "Dependency references a missing task", `Dependency ${edge.taskId} → ${edge.dependsOnTaskId} contains a missing task reference.`, "Remove the invalid dependency or restore the missing task from a trusted backup.", "task-dependency", edge.taskId);
      }
      if (edge.taskId === edge.dependsOnTaskId) {
        add("error", "cycles", "Task depends on itself", `Task “${taskNames.get(edge.taskId) ?? edge.taskId}” has a dependency on itself.`, "Remove the self-dependency.", "task-dependency", edge.taskId);
      }
      if (edge.taskId !== edge.dependsOnTaskId && taskIds.has(edge.taskId) && taskIds.has(edge.dependsOnTaskId)) {
        const list = dependencyGraph.get(edge.taskId) ?? [];
        list.push(edge.dependsOnTaskId);
        dependencyGraph.set(edge.taskId, list);
      }
    }
    for (const cycle of findGraphCycles(taskIds, dependencyGraph)) {
      add("error", "cycles", "Circular task dependency", `The dependency graph contains a cycle: ${formatTaskPath(cycle, taskNames)}.`, "Remove one dependency edge in this cycle. The scan does not change it automatically.", "task-dependency", cycle[0]);
    }

    for (const link of snapshot.taskTags ?? []) {
      if (!taskIds.has(link.taskId) || !tagIds.has(link.tagId)) {
        add("warning", "relationships", "Tag link points to a missing record", `Task-tag link references task ${link.taskId} and tag ${link.tagId}; at least one is missing.`, "Remove the orphaned tag link or restore the missing record.", "task-tag", link.taskId);
      }
    }

    for (const board of snapshot.boards ?? []) {
      for (const column of board.columns ?? []) {
        if (statuses.length && !statusIds.has(column.statusId)) {
          add("warning", "configuration", "Board column uses a missing status", `Board “${board.name}” contains a column for status ${column.statusId}, which is not defined.`, "Add the missing status or remove that board column.", "board", board.id);
        }
      }
    }

    for (const project of projects) {
      if (!Number.isFinite(project.createdAt) || !Number.isFinite(project.updatedAt)) {
        add("error", "timestamps", "Project has an invalid timestamp", `Project “${project.name || project.id}” has a non-finite creation or update timestamp.`, "Review the project record before editing or exporting it.", "project", project.id);
      }
      if (Number.isFinite(project.startAt) && Number.isFinite(project.dueAt) && project.startAt !== null && project.dueAt !== null && project.startAt > project.dueAt) {
        add("warning", "timestamps", "Project date range is inverted", `Project “${project.name}” starts after its due date.`, "Review the project's start and due dates.", "project", project.id);
      }
    }

    const projectTables: Array<[string, Array<{ id: string; projectId: string }>, string]> = [
      ["goal", snapshot.projectGoals ?? [], "Project goal"],
      ["milestone", snapshot.projectMilestones ?? [], "Project milestone"],
      ["CRM record", snapshot.projectCrmRecords ?? [], "CRM record"],
      ["CRM activity", snapshot.projectCrmActivities ?? [], "CRM activity"],
      ["project field", snapshot.projectFields ?? [], "Project field"],
      ["project metric", snapshot.projectMetrics ?? [], "Project metric"],
      ["team member", snapshot.projectTeamMembers ?? [], "Project team member"],
      ["task type", snapshot.projectTaskTypes ?? [], "Project task type"],
      ["project note", snapshot.projectNotes ?? [], "Project note"]
    ];
    for (const [kind, rows] of projectTables) {
      for (const row of rows) {
        if (!projectIds.has(row.projectId)) {
          add("error", "relationships", `${kind} references a missing project`, `${kind} ${row.id} belongs to project ${row.projectId}, which is not present.`, "Restore the missing project or remove the orphaned project record after creating a backup.", kind, row.id);
        }
      }
    }

    const crmRecordIds = new Set((snapshot.projectCrmRecords ?? []).map((record) => record.id));
    for (const activity of snapshot.projectCrmActivities ?? []) {
      if (activity.recordId && !crmRecordIds.has(activity.recordId)) {
        add("warning", "relationships", "CRM activity references a missing record", `CRM activity “${activity.title}” points to record ${activity.recordId}, which is not present.`, "Clear the record link or restore the missing CRM record.", "crm-activity", activity.id);
      }
    }

    const crmContacts = snapshot.crmContacts ?? [];
    const crmCompanies = snapshot.crmCompanies ?? [];
    const crmDeals = snapshot.crmDeals ?? [];
    const crmActivities = snapshot.crmActivities ?? [];
    const crmContactIds = new Set(crmContacts.map((item) => item.id));
    const crmCompanyIds = new Set(crmCompanies.map((item) => item.id));
    const crmDealIds = new Set(crmDeals.map((item) => item.id));
    const findDuplicates = (rows: Array<{ id: string }>, label: string) => {
      const seen = new Set<string>();
      for (const row of rows) {
        if (seen.has(row.id)) add("error", "duplicates", `Duplicate CRM ${label} identifier`, `More than one ${label} uses identifier ${row.id}.`, "Keep one record with this identifier and review its relationships.", `crm-${label}`, row.id);
        seen.add(row.id);
      }
    };
    findDuplicates(crmContacts, "contact"); findDuplicates(crmCompanies, "company"); findDuplicates(crmDeals, "deal"); findDuplicates(crmActivities, "activity");
    for (const contact of crmContacts) {
      if (contact.companyId && !crmCompanyIds.has(contact.companyId)) add("warning", "relationships", "CRM contact references a missing company", `Contact “${contact.name}” points to company ${contact.companyId}, which is not present.`, "Select an existing company or clear the company link.", "crm-contact", contact.id);
      for (const projectId of contact.projectIds ?? []) if (!projectIds.has(projectId)) add("warning", "relationships", "CRM contact references a missing project", `Contact “${contact.name}” is linked to missing project ${projectId}.`, "Link the contact to an existing project or remove the stale association.", "crm-contact", contact.id);
      for (const taskId of contact.linkedTaskIds ?? []) if (!taskIds.has(taskId)) add("warning", "relationships", "CRM contact references a missing task", `Contact “${contact.name}” is linked to missing task ${taskId}.`, "Link the contact to an existing task or remove the stale association.", "crm-contact", contact.id);
    }
    for (const company of crmCompanies) for (const projectId of company.projectIds ?? []) if (!projectIds.has(projectId)) add("warning", "relationships", "CRM company references a missing project", `Company “${company.name}” is linked to missing project ${projectId}.`, "Link the company to an existing project or remove the stale association.", "crm-company", company.id);
    for (const deal of crmDeals) {
      if (deal.companyId && !crmCompanyIds.has(deal.companyId)) add("warning", "relationships", "CRM deal references a missing company", `Opportunity “${deal.title}” points to missing company ${deal.companyId}.`, "Select an existing company or clear the company link.", "crm-deal", deal.id);
      if (deal.contactId && !crmContactIds.has(deal.contactId)) add("warning", "relationships", "CRM deal references a missing contact", `Opportunity “${deal.title}” points to missing contact ${deal.contactId}.`, "Select an existing contact or clear the contact link.", "crm-deal", deal.id);
      if (deal.projectId && !projectIds.has(deal.projectId)) add("warning", "relationships", "CRM deal references a missing project", `Opportunity “${deal.title}” is linked to missing project ${deal.projectId}.`, "Link the opportunity to an existing project or clear the project link.", "crm-deal", deal.id);
      for (const taskId of deal.linkedTaskIds ?? []) if (!taskIds.has(taskId)) add("warning", "relationships", "CRM deal references a missing task", `Opportunity “${deal.title}” is linked to missing task ${taskId}.`, "Link the opportunity to an existing task or remove the stale association.", "crm-deal", deal.id);
      if (!Number.isFinite(deal.value) || deal.value < 0) add("error", "values", "CRM deal has an invalid value", `Opportunity “${deal.title}” has an invalid or negative value.`, "Enter a finite value of zero or greater.", "crm-deal", deal.id);
      if (!Number.isFinite(deal.probability) || deal.probability < 0 || deal.probability > 100) add("warning", "values", "CRM deal probability is out of range", `Opportunity “${deal.title}” has probability ${deal.probability}.`, "Set a probability between 0 and 100.", "crm-deal", deal.id);
    }
    for (const activity of crmActivities) {
      if (activity.contactId && !crmContactIds.has(activity.contactId)) add("warning", "relationships", "CRM activity references a missing contact", `Activity “${activity.title}” points to missing contact ${activity.contactId}.`, "Restore the contact or clear the link.", "crm-activity", activity.id);
      if (activity.companyId && !crmCompanyIds.has(activity.companyId)) add("warning", "relationships", "CRM activity references a missing company", `Activity “${activity.title}” points to missing company ${activity.companyId}.`, "Restore the company or clear the link.", "crm-activity", activity.id);
      if (activity.dealId && !crmDealIds.has(activity.dealId)) add("warning", "relationships", "CRM activity references a missing deal", `Activity “${activity.title}” points to missing opportunity ${activity.dealId}.`, "Restore the opportunity or clear the link.", "crm-activity", activity.id);
      if (activity.projectId && !projectIds.has(activity.projectId)) add("warning", "relationships", "CRM activity references a missing project", `Activity “${activity.title}” points to missing project ${activity.projectId}.`, "Restore the project or clear the link.", "crm-activity", activity.id);
      if (activity.taskId && !taskIds.has(activity.taskId)) add("warning", "relationships", "CRM activity references a missing task", `Activity “${activity.title}” points to missing task ${activity.taskId}.`, "Restore the task or clear the link.", "crm-activity", activity.id);
    }

    const milestoneIdsByProject = new Map<string, Set<string>>();
    for (const milestone of snapshot.projectMilestones ?? []) {
      const ids = milestoneIdsByProject.get(milestone.projectId) ?? new Set<string>();
      ids.add(milestone.id);
      milestoneIdsByProject.set(milestone.projectId, ids);
    }
    for (const milestone of snapshot.projectMilestones ?? []) {
      for (const dependencyId of milestone.dependsOnMilestoneIds ?? []) {
        if (!milestoneIdsByProject.get(milestone.projectId)?.has(dependencyId)) {
          add("warning", "relationships", "Milestone dependency is missing", `Milestone “${milestone.title}” depends on missing milestone ${dependencyId}.`, "Remove the missing dependency or restore its milestone.", "milestone", milestone.id);
        }
      }
    }

    const teamIdsByProject = new Map<string, Set<string>>();
    for (const member of snapshot.projectTeamMembers ?? []) {
      const ids = teamIdsByProject.get(member.projectId) ?? new Set<string>();
      ids.add(member.id);
      teamIdsByProject.set(member.projectId, ids);
    }
    const taskTypesByProject = new Map<string, Set<string>>();
    for (const type of snapshot.projectTaskTypes ?? []) {
      const ids = taskTypesByProject.get(type.projectId) ?? new Set<string>();
      ids.add(type.id);
      taskTypesByProject.set(type.projectId, ids);
    }
    const crmRecords = snapshot.projectCrmRecords ?? [];
    const companyRecordIds = new Set(crmRecords.filter((record) => record.type === "company").map((record) => record.id));
    for (const record of crmRecords) {
      if (record.companyId && !companyRecordIds.has(record.companyId)) {
        add("warning", "relationships", "CRM contact references a missing company", `CRM record “${record.name}” points to company ${record.companyId}, which is not present.`, "Select an existing company or clear the company link.", "crm-record", record.id);
      }
    }
    for (const goal of snapshot.projectGoals ?? []) {
      if (goal.ownerMemberId && !teamIdsByProject.get(goal.projectId)?.has(goal.ownerMemberId)) {
        add("warning", "relationships", "Goal owner is not in the project team", `Goal “${goal.title}” references owner ${goal.ownerMemberId}, who is not in this project team.`, "Assign a current project member or clear the owner.", "goal", goal.id);
      }
      for (const taskId of goal.linkedTaskIds ?? []) if (!taskIds.has(taskId)) {
        add("warning", "relationships", "Goal references a missing task", `Goal “${goal.title}” links to missing task ${taskId}.`, "Remove the broken task link or restore the task.", "goal", goal.id);
      }
    }
    for (const milestone of snapshot.projectMilestones ?? []) {
      if (milestone.ownerMemberId && !teamIdsByProject.get(milestone.projectId)?.has(milestone.ownerMemberId)) {
        add("warning", "relationships", "Milestone owner is not in the project team", `Milestone “${milestone.title}” references owner ${milestone.ownerMemberId}, who is not in this project team.`, "Assign a current project member or clear the owner.", "milestone", milestone.id);
      }
      if (!["pending", "in-progress", "completed", "cancelled"].includes(milestone.status)) {
        add("warning", "values", "Milestone has an unknown status", `Milestone “${milestone.title}” uses status “${String(milestone.status)}”.`, "Choose Pending, In progress, Completed or Cancelled.", "milestone", milestone.id);
      }
      if (milestone.startAt != null && milestone.dueAt != null && localDay(milestone.startAt) > localDay(milestone.dueAt)) {
        add("error", "values", "Milestone schedule is inverted", `Milestone “${milestone.title}” starts after its target date.`, "Move the start date earlier or the target date later.", "milestone", milestone.id);
      }
      if (milestone.progress != null && (!Number.isFinite(milestone.progress) || milestone.progress < 0 || milestone.progress > 100)) {
        add("warning", "values", "Milestone progress is out of range", `Milestone “${milestone.title}” has progress ${String(milestone.progress)}.`, "Set milestone progress between 0 and 100.", "milestone", milestone.id);
      }
      if (milestone.priority != null && !["low", "normal", "high", "critical"].includes(milestone.priority)) {
        add("warning", "values", "Milestone has an unknown priority", `Milestone “${milestone.title}” uses priority “${String(milestone.priority)}”.`, "Choose Low, Normal, High or Critical.", "milestone", milestone.id);
      }
      for (const taskId of milestone.linkedTaskIds ?? []) if (!taskIds.has(taskId)) {
        add("warning", "relationships", "Milestone references a missing task", `Milestone “${milestone.title}” links to missing task ${taskId}.`, "Remove the broken task link or restore the task.", "milestone", milestone.id);
      }
      if (milestone.status === "completed" && (milestone.dependsOnMilestoneIds ?? []).some((id) => (snapshot.projectMilestones ?? []).some((dependency) => dependency.id === id && dependency.status !== "completed"))) {
        add("warning", "relationships", "Completed milestone has incomplete prerequisites", `Milestone “${milestone.title}” is marked completed while one or more prerequisites remain incomplete.`, "Complete its prerequisites or return the milestone to In progress.", "milestone", milestone.id);
      }
    }
    const noteIdCounts = new Map<string, number>();
    for (const note of noteIndex.notes) {
      if (!note.id || !note.id.trim()) {
        add("error", "notes", "Markdown note has no stable ID", `Note “${note.title || note.filePath}” does not have a valid Achernus note ID.`, "Restore the achernus_note_id frontmatter property or move this file outside the managed Achernus Notes folder.", "note", note.filePath);
      } else {
        noteIdCounts.set(note.id, (noteIdCounts.get(note.id) ?? 0) + 1);
      }
      if (note.projectId && !projectIds.has(note.projectId)) {
        add("warning", "relationships", "Markdown note references a missing project", `Note “${note.title}” points to project ${note.projectId}, which is not present in Achernus.`, "Restore the project from a trusted backup or review the note's achernus_project_id property.", "note", note.id || note.filePath);
      }
      for (const taskId of note.relatedTaskIds ?? []) if (!taskIds.has(taskId)) {
        add("warning", "relationships", "Markdown note references a missing task", `Note “${note.title}” links to missing task ${taskId}.`, "Restore the task or remove the stale task ID from the note's achernus_related_task_ids property.", "note", note.id || note.filePath);
      }
      if (!Number.isFinite(note.createdAt) || !Number.isFinite(note.updatedAt) || !Number.isFinite(note.sizeBytes) || note.sizeBytes < 0) {
        add("warning", "notes", "Markdown note metadata is invalid", `Note “${note.title}” has an invalid timestamp or file-size value.`, "Re-save the note in Obsidian and review its Achernus frontmatter properties.", "note", note.id || note.filePath);
      }
    }
    for (const [noteId, count] of noteIdCounts) {
      if (count > 1) add("error", "notes", "Duplicate Markdown note ID", `${count} Markdown files share the stable Achernus note ID ${noteId}.`, "Keep one canonical note ID and assign a new unique ID to the duplicate document.", "note", noteId);
    }
    for (const file of noteIndex.unindexedFiles) {
      const missingId = file.reason === "missing-note-id";
      add(missingId ? "warning" : "error", "notes", missingId ? "Managed Markdown file is missing its note ID" : "Managed Markdown file could not be indexed", `File “${file.filePath}” is inside the Achernus Notes folder but is not available in the document index.`, missingId ? "Add a unique achernus_note_id property or move the file outside the managed Achernus Notes folder." : "Check that the Markdown file can be read and that its frontmatter is valid.", "note-file", file.filePath);
    }

    for (const note of snapshot.projectNotes ?? []) {
      add("warning", "notes", "Legacy project note is waiting for migration", `Legacy note “${note.title}” is still stored in the old workspace database instead of a Markdown file.`, "Keep a backup and reopen Achernus to retry the idempotent Markdown migration.", "legacy-project-note", note.id);
      for (const taskId of note.relatedTaskIds ?? []) if (!taskIds.has(taskId)) {
        add("warning", "relationships", "Legacy project note references a missing task", `Note “${note.title}” links to missing task ${taskId}.`, "Restore the task or review the legacy note before migration.", "legacy-project-note", note.id);
      }
    }

    for (const task of tasks) {
      if (!task.projectId) continue;
      for (const memberId of task.assigneeIds ?? []) {
        if (!teamIdsByProject.get(task.projectId)?.has(memberId)) {
          add("warning", "relationships", "Task assignee is not in its project team", `Task “${task.title}” has assignee ${memberId}, which is not a member of its project.`, "Assign a current project member or remove the invalid assignee.", "task", task.id);
        }
      }
      if (task.taskTypeId && !task.taskTypeId.startsWith("builtin-") && !taskTypesByProject.get(task.projectId)?.has(task.taskTypeId)) {
        add("warning", "relationships", "Task uses a missing project task type", `Task “${task.title}” references task type ${task.taskTypeId}, which is not present in its project.`, "Select an existing task type or recreate the missing one.", "task", task.id);
      }
    }

    for (const recurrence of snapshot.recurrenceRules ?? []) {
      if (!taskIds.has(recurrence.taskId)) {
        add("warning", "relationships", "Recurrence rule references a missing task", `Recurrence rule ${recurrence.id} points to task ${recurrence.taskId}, which is not present.`, "Remove the orphaned recurrence rule or restore its task.", "recurrence-rule", recurrence.id);
      }
      if (!Number.isFinite(recurrence.interval) || recurrence.interval < 1) {
        add("warning", "configuration", "Recurrence interval is invalid", `Recurrence rule ${recurrence.id} has interval ${recurrence.interval}.`, "Set an interval of at least one.", "recurrence-rule", recurrence.id);
      }
    }

    const dashboardIds = new Set((snapshot.dashboards ?? []).map((item) => item.id));
    for (const widget of snapshot.widgets ?? []) {
      if (!dashboardIds.has(widget.dashboardId)) {
        add("error", "relationships", "Dashboard widget has no dashboard", `Widget ${widget.id} points to dashboard ${widget.dashboardId}, which is not present.`, "Restore the dashboard or remove the orphaned widget.", "dashboard-widget", widget.id);
      }
    }

    const timeEntries = snapshot.timeEntries ?? [];
    let activeTimerCount = 0;
    const sortedEntries = [...timeEntries].sort((a, b) => a.startedAt - b.startedAt);
    let furthestEnd = Number.NEGATIVE_INFINITY;
    let furthestEntryId = "";
    for (const entry of sortedEntries) {
      if (!taskIds.has(entry.taskId)) {
        add("error", "relationships", "Time entry references a missing task", `Time entry ${entry.id} points to task ${entry.taskId}, which is not present.`, "Restore the task or review the time entry before removing it.", "time-entry", entry.id);
      }
      if (!Number.isFinite(entry.startedAt) || (entry.endedAt !== null && !Number.isFinite(entry.endedAt))) {
        add("error", "timestamps", "Time entry has an invalid timestamp", `Time entry ${entry.id} contains a non-finite start or end timestamp.`, "Correct the time range using the time-entry editor or a verified backup.", "time-entry", entry.id);
        continue;
      }
      if (entry.endedAt === null) activeTimerCount += 1;
      const end = entry.endedAt ?? Date.now();
      if (end <= entry.startedAt) {
        add("error", "timestamps", "Time entry has an invalid duration", `Time entry ${entry.id} ends before it starts or has zero duration.`, "Correct the start and end times.", "time-entry", entry.id);
      }
      if (entry.startedAt < furthestEnd && end > entry.startedAt) {
        add("warning", "overlaps", "Time entries overlap", `Time entry ${entry.id} overlaps another entry (${furthestEntryId}).`, "Review both sessions and correct the overlapping interval.", "time-entry", entry.id);
      }
      if (end > furthestEnd) { furthestEnd = end; furthestEntryId = entry.id; }
    }
    if (activeTimerCount > 1) {
      add("error", "timers", "Multiple active timers", `${activeTimerCount} time entries are still running. Only one active timer is expected.`, "Stop the unintended timer after confirming which session is correct.", "time-entry", "active-timers");
    }

    const globalGoals = snapshot.globalGoals ?? [];
    const globalGoalIds = new Set<string>();
    const projectGoalIds = new Set((snapshot.projectGoals ?? []).map((goal) => goal.id));
    for (const goal of globalGoals) {
      if (globalGoalIds.has(goal.id)) {
        add("error", "duplicates", "Duplicate global goal ID", `More than one global goal uses ID ${goal.id}.`, "Keep one canonical goal and assign a unique ID to the duplicate.", "global-goal", goal.id);
      }
      globalGoalIds.add(goal.id);
      if (!Number.isFinite(goal.createdAt) || !Number.isFinite(goal.updatedAt)) {
        add("error", "timestamps", "Global goal has an invalid timestamp", `Goal “${goal.title || goal.id}” has a non-finite creation or update timestamp.`, "Review the goal dates before editing or exporting it.", "global-goal", goal.id);
      }
      if (goal.dueAt !== null && goal.dueAt !== undefined && !Number.isFinite(goal.dueAt)) {
        add("warning", "timestamps", "Global goal due date is invalid", `Goal “${goal.title || goal.id}” has an invalid due date.`, "Set a valid due date or clear the field.", "global-goal", goal.id);
      }
      for (const projectId of goal.linkedProjectIds ?? []) {
        if (!projectIds.has(projectId)) add("warning", "relationships", "Global goal references a missing project", `Goal “${goal.title || goal.id}” points to project ${projectId}, which is not present.`, "Link the goal to an existing project or remove the stale project reference.", "global-goal", goal.id);
      }
      for (const projectGoalId of goal.linkedProjectGoalIds ?? []) {
        if (!projectGoalIds.has(projectGoalId)) add("warning", "relationships", "Global goal references a missing project goal", `Goal “${goal.title || goal.id}” points to project goal ${projectGoalId}, which is not present.`, "Restore the project goal or remove the stale contribution link.", "global-goal", goal.id);
      }
      for (const taskId of goal.linkedTaskIds ?? []) {
        if (!taskIds.has(taskId)) add("warning", "relationships", "Global goal references a missing task", `Goal “${goal.title || goal.id}” points to task ${taskId}, which is not present.`, "Restore the task or remove the stale task link.", "global-goal", goal.id);
      }
      if (goal.targetValue != null && (!Number.isFinite(goal.targetValue) || goal.targetValue <= 0)) {
        add("warning", "configuration", "Global goal target is invalid", `Goal “${goal.title || goal.id}” has target ${goal.targetValue}.`, "Use a target greater than zero or clear the numeric target.", "global-goal", goal.id);
      }
    }

    const activityRows = snapshot.activityLog ?? [];
    const activityIds = new Set<string>();
    for (const rawActivity of activityRows as unknown[]) {
      if (!rawActivity || typeof rawActivity !== "object") {
        add("warning", "activity", "Activity record is malformed", "An activity-log entry is not a valid record object.", "Keep a backup and review the activity log before removing the malformed entry.", "activity", "unknown");
        continue;
      }
      const activity = rawActivity as { id?: unknown; entityId?: unknown; action?: unknown; timestamp?: unknown };
      const activityId = typeof activity.id === "string" ? activity.id : "";
      if (!Number.isFinite(activity.timestamp) || !activityId || typeof activity.entityId !== "string" || !activity.entityId || typeof activity.action !== "string" || !activity.action.trim()) {
        add("warning", "activity", "Activity record has incomplete data", `Activity record ${activityId || "(missing id)"} has an invalid timestamp or missing identifier/action.`, "Retain a backup and review the affected activity record.", "activity", activityId || "unknown");
      }
      if (activityId && activityIds.has(activityId)) {
        add("error", "activity", "Duplicate activity record ID", `More than one activity record uses ID ${activityId}.`, "Keep one canonical activity record and assign a unique ID to the duplicate.", "activity", activityId);
      }
      if (activityId) activityIds.add(activityId);
    }

    const totalRecords = countSnapshotRecords(snapshot) + noteIndex.notes.length + noteIndex.unindexedFiles.length;
    return {
      scannedAt: Date.now(),
      durationMs: Date.now() - startedAt,
      totalRecords,
      noteFilesScanned: noteIndex.notes.length + noteIndex.unindexedFiles.length,
      findings,
      counts: {
        error: findings.filter((item) => item.severity === "error").length,
        warning: findings.filter((item) => item.severity === "warning").length,
        info: findings.filter((item) => item.severity === "info").length
      },
      truncated
    };
  }
}

function countSnapshotRecords(snapshot: WorkspaceSnapshot): number {
  const keys: Array<keyof WorkspaceSnapshot> = [
    "tasks", "projects", "boards", "tags", "taskTags", "dependencies", "statuses", "priorities",
    "fieldDefinitions", "timeEntries", "recurrenceRules", "savedViews", "dashboards", "widgets", "activityLog",
    "syncChanges", "projectGoals", "projectMilestones", "projectCrmRecords", "projectCrmActivities", "projectFields",
    "projectMetrics", "projectTeamMembers", "projectTaskTypes", "projectNotes", "globalGoals"
  ];
  return keys.reduce((total, key) => total + (Array.isArray(snapshot[key]) ? (snapshot[key] as unknown[]).length : 0), 0);
}

function formatTaskPath(ids: string[], names: Map<string, string>): string {
  return ids.map((id) => `“${names.get(id) ?? id}”`).join(" → ");
}

/** Parent links form a functional graph (at most one outgoing edge per task), so this
 * iterative walk is O(V) and safe for deeply nested workspaces. */
function findParentCycles(tasks: WorkspaceSnapshot["tasks"]): string[][] {
  const parentById = new Map(tasks.map((task) => [task.id, task.parentId]));
  const state = new Map<string, 1 | 2>();
  const cycles: string[][] = [];
  for (const task of tasks) {
    if (state.has(task.id)) continue;
    const path: string[] = [];
    const position = new Map<string, number>();
    let current: string | null = task.id;
    while (current && parentById.has(current) && !state.has(current) && !position.has(current)) {
      position.set(current, path.length);
      path.push(current);
      current = parentById.get(current) ?? null;
    }
    if (current && position.has(current)) cycles.push(path.slice(position.get(current)));
    for (const id of path) state.set(id, 2);
  }
  return cycles;
}

/** Iterative depth-first search avoids recursive stack growth on large dependency graphs. */
function findGraphCycles(nodes: Set<string>, graph: Map<string, string[]>): string[][] {
  const state = new Map<string, 1 | 2>();
  const cycles: string[][] = [];
  for (const start of nodes) {
    if (state.has(start)) continue;
    const stack: Array<{ id: string; nextIndex: number }> = [{ id: start, nextIndex: 0 }];
    const activePath: string[] = [start];
    const activePosition = new Map<string, number>([[start, 0]]);
    state.set(start, 1);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const neighbors = graph.get(frame.id) ?? [];
      if (frame.nextIndex >= neighbors.length) {
        state.set(frame.id, 2);
        stack.pop();
        activePosition.delete(frame.id);
        activePath.pop();
        continue;
      }
      const next = neighbors[frame.nextIndex++];
      if (state.get(next) === 1) {
        const index = activePosition.get(next);
        if (index !== undefined) cycles.push(activePath.slice(index).concat(next));
      } else if (!state.has(next)) {
        state.set(next, 1);
        activePosition.set(next, activePath.length);
        activePath.push(next);
        stack.push({ id: next, nextIndex: 0 });
      }
    }
  }
  return cycles;
}

function localDay(value: number): number {
  const date = new Date(value);
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
