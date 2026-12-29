import type { GlobalGoal } from '../../core/models/entities';
import { EventBus } from '../../core/events/EventBus';
import type { PersistenceAdapter } from '../../core/storage/PersistenceAdapter';
import { ActivityHistoryService } from '../activity/ActivityHistoryService';
import { normalizeGlobalGoal } from './global-goals.mjs';

export type GlobalGoalInput = Partial<Omit<GlobalGoal, 'id' | 'createdAt' | 'updatedAt'>> & { title: string };

/** Workspace-wide goals, with safe links to project outcomes and existing tasks. */
export class GlobalGoalsService {
  private readonly activity: ActivityHistoryService;
  constructor(private readonly persistence: PersistenceAdapter, private readonly events: EventBus, activity?: ActivityHistoryService) {
    this.activity = activity ?? new ActivityHistoryService(persistence);
  }

  subscribe(listener: () => void): () => void {
    return this.events.subscribe((event) => {
      if (event.type === 'global-goals.changed' || event.type === 'global-goals.deleted' || event.type === 'workspace.restored' || event.type === 'projects.changed' || event.type === 'projects.deleted' || event.type === 'tasks.deleted') listener();
    });
  }

  async list(): Promise<GlobalGoal[]> {
    return (await this.persistence.listGlobalGoals()).map((goal) => normalizeGlobalGoal(goal));
  }

  async create(input: GlobalGoalInput): Promise<GlobalGoal> {
    const now = Date.now();
    const goal = normalizeGlobalGoal({ ...input, id: createId(), createdAt: now, updatedAt: now });
    await this.validate(goal);
    await this.persistence.saveGlobalGoal(goal);
    await this.activity.record('global-goal', goal.id, 'global-goal.created', { title: goal.title, priority: goal.priority, linkedProjectIds: goal.linkedProjectIds });
    this.events.emit({ type: 'global-goals.changed', goalId: goal.id });
    return goal;
  }

  async update(id: string, input: Partial<GlobalGoalInput>): Promise<GlobalGoal> {
    const current = await this.persistence.getGlobalGoal(id);
    if (!current) throw new Error('This global goal no longer exists.');
    const next = normalizeGlobalGoal({ ...current, ...input, id, createdAt: current.createdAt, updatedAt: Date.now() });
    await this.validate(next);
    await this.persistence.saveGlobalGoal(next);
    await this.activity.record('global-goal', id, 'global-goal.updated', { title: next.title, status: next.status, priority: next.priority });
    this.events.emit({ type: 'global-goals.changed', goalId: id });
    return next;
  }

  async delete(id: string): Promise<void> {
    const current = await this.persistence.getGlobalGoal(id);
    if (!current) return;
    await this.persistence.deleteGlobalGoal(id);
    await this.activity.record('global-goal', id, 'global-goal.deleted', { title: current.title });
    this.events.emit({ type: 'global-goals.deleted', goalId: id });
  }

  private async validate(goal: GlobalGoal): Promise<void> {
    const projectIds = new Set((await this.persistence.listProjects()).map((project) => project.id));
    for (const projectId of goal.linkedProjectIds) if (!projectIds.has(projectId)) throw new Error(`Linked project ${projectId} no longer exists.`);
    for (const taskId of goal.linkedTaskIds) if (!(await this.persistence.getTask(taskId))) throw new Error(`Linked task ${taskId} no longer exists.`);
    if (goal.linkedProjectGoalIds.length) {
      const allGoals = await Promise.all([...projectIds].map(async (projectId) => (await this.persistence.getProjectWorkspaceData(projectId)).goals));
      const existingGoalIds = new Set(allGoals.flat().map((item) => item.id));
      for (const linkedId of goal.linkedProjectGoalIds) if (!existingGoalIds.has(linkedId)) throw new Error(`Linked project goal ${linkedId} no longer exists.`);
    }
    const linkedProjectGoalIds = new Set(goal.linkedProjectGoalIds);
    if (linkedProjectGoalIds.size !== goal.linkedProjectGoalIds.length) throw new Error('A project goal can only be linked once.');
  }
}

function createId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
