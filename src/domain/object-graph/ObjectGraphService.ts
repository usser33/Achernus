import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { buildNativeObjectGraph } from "./object-graph.mjs";
import type { ObjectGraphSnapshot } from "./object-graph.mjs";

/** Read-only adapter over Achernus' canonical stores. It is inert until invoked by the enabled view. */
export class ObjectGraphService {
  constructor(private readonly persistence: PersistenceAdapter) {}

  async buildNativeGraph(options: { includeArchived?: boolean } = {}): Promise<ObjectGraphSnapshot> {
    const [tasks, projects, habits, goals, boards, dependencies, taskTags, projectGoals, milestones, crmContacts, crmCompanies, crmDeals, crmActivities] = await Promise.all([
      this.persistence.listTasks(),
      this.persistence.listProjects(),
      this.persistence.listHabits(),
      this.persistence.listGlobalGoals(),
      this.persistence.listBoards(),
      this.persistence.listAllDependencies(),
      this.persistence.listAllTaskTags(),
      this.persistence.listProjectGoals(),
      this.persistence.listProjectMilestones(),
      this.persistence.listCrmContacts(),
      this.persistence.listCrmCompanies(),
      this.persistence.listCrmDeals(),
      this.persistence.listCrmActivities()
    ]);
    return buildNativeObjectGraph(
      { tasks, projects, habits, goals, boards, dependencies, taskTags, projectGoals, milestones, crmContacts, crmCompanies, crmDeals, crmActivities },
      { includeArchived: options.includeArchived === true }
    );
  }
}
