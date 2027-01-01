export type WorkspaceEvent =
  | { type: "tasks.changed"; taskId: string }
  | { type: "tasks.deleted"; taskId: string }
  | { type: "projects.changed"; projectId: string }
  | { type: "projects.deleted"; projectId: string }
  | { type: "boards.changed"; boardId: string }
  | { type: "boards.deleted"; boardId: string }
  | { type: "dashboards.changed"; dashboardId: string }
  | { type: "dashboards.deleted"; dashboardId: string }
  | { type: "time-entries.changed"; entryId: string }
  | { type: "crm.changed"; entityType: "contact" | "company" | "deal" | "activity"; entityId: string }
  | { type: "crm.deleted"; entityType: "contact" | "company" | "deal" | "activity"; entityId: string }
  | { type: "global-goals.changed"; goalId: string }
  | { type: "global-goals.deleted"; goalId: string }
  | { type: "habits.changed"; habitId: string }
  | { type: "habits.deleted"; habitId: string }
  | { type: "reviews.changed"; cardId: string }
  | { type: "reviews.deleted"; cardId: string }
  | { type: "reviews.decks.changed"; deckId: string }
  | { type: "reviews.decks.deleted"; deckId: string }
  | { type: "habits.entries.changed"; habitId: string; entryId: string }
  | { type: "workspace.restored" }
  | { type: "workspace.metadata.changed" };

type Listener = (event: WorkspaceEvent) => void;

export class EventBus {
  private readonly listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: WorkspaceEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
