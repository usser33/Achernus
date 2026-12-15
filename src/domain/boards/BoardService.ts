import type { Board, BoardColumn, BoardFilters, TaskStatusDefinition } from "../../core/models/entities";
import { EventBus } from "../../core/events/EventBus";
import type { PersistenceAdapter } from "../../core/storage/PersistenceAdapter";
import { ActivityHistoryService } from "../activity/ActivityHistoryService";

export type UpdateBoardInput = Partial<Pick<Board, "name" | "description" | "filters" | "columns">>;

const EMPTY_FILTERS: BoardFilters = { projectId: null, priority: null, tagId: null };

/** Owns board definitions; cards remain canonical Task records in the shared task database. */
export class BoardService {
  private readonly activity: ActivityHistoryService;
  constructor(private readonly persistence: PersistenceAdapter, private readonly events: EventBus, activity?: ActivityHistoryService) {
    this.activity = activity ?? new ActivityHistoryService(persistence);
  }

  async initialize(statuses: TaskStatusDefinition[]): Promise<void> {
    const boards = await this.persistence.listBoards();
    if (boards.length) return;
    const now = Date.now();
    const columns = statuses.slice().sort((a, b) => a.order - b.order).map((status, index) => ({
      id: createId(), statusId: status.id, order: index
    }));
    const board: Board = {
      id: createId(), name: "Main board", description: "Your primary task flow.",
      columns, filters: { ...EMPTY_FILTERS }, createdAt: now, updatedAt: now
    };
    await this.persistence.saveBoard(board);
  }

  listBoards(): Promise<Board[]> { return this.persistence.listBoards(); }
  getBoard(id: string): Promise<Board | undefined> { return this.persistence.getBoard(id); }

  subscribe(listener: () => void): () => void {
    return this.events.subscribe((event) => {
      if (event.type.startsWith("boards.") || event.type === "workspace.restored" || event.type === "workspace.metadata.changed") listener();
    });
  }

  async createBoard(name: string, statuses: TaskStatusDefinition[]): Promise<Board> {
    const normalized = name.trim();
    if (!normalized) throw new Error("A board needs a name.");
    const existing = (await this.persistence.listBoards()).find((board) => board.name.toLowerCase() === normalized.toLowerCase());
    if (existing) throw new Error("A board with this name already exists.");
    const now = Date.now();
    const board: Board = {
      id: createId(), name: normalized, description: "",
      columns: statuses.slice().sort((a, b) => a.order - b.order).map((status, index) => ({ id: createId(), statusId: status.id, order: index })),
      filters: { ...EMPTY_FILTERS }, createdAt: now, updatedAt: now
    };
    await this.persistence.saveBoard(board);
    await this.activity.record("board", board.id, "board.created", { name: board.name });
    this.events.emit({ type: "boards.changed", boardId: board.id });
    return board;
  }

  async updateBoard(id: string, input: UpdateBoardInput): Promise<Board> {
    const current = await this.persistence.getBoard(id);
    if (!current) throw new Error("This board no longer exists.");
    const name = input.name === undefined ? current.name : input.name.trim();
    if (!name) throw new Error("A board needs a name.");
    const duplicate = (await this.persistence.listBoards()).find((board) => board.id !== id && board.name.toLowerCase() === name.toLowerCase());
    if (duplicate) throw new Error("Another board already uses this name.");
    const columns = input.columns === undefined ? current.columns : normalizeColumns(input.columns);
    const next: Board = {
      ...current, ...input, name,
      description: input.description === undefined ? current.description : input.description.trim(),
      filters: input.filters === undefined ? current.filters : { ...EMPTY_FILTERS, ...input.filters },
      columns, updatedAt: Date.now()
    };
    await this.persistence.saveBoard(next);
    const changedFields = ["name", "description", "filters", "columns"].filter((key) => JSON.stringify((current as unknown as Record<string, unknown>)[key]) !== JSON.stringify((next as unknown as Record<string, unknown>)[key]));
    if (changedFields.length) await this.activity.record("board", id, "board.updated", { name: next.name, changedFields });
    this.events.emit({ type: "boards.changed", boardId: id });
    return next;
  }

  async setFilters(id: string, filters: BoardFilters): Promise<void> {
    await this.updateBoard(id, { filters });
  }

  async addColumn(id: string, statusId: string): Promise<Board> {
    const current = await this.persistence.getBoard(id);
    if (!current) throw new Error("This board no longer exists.");
    if (current.columns.some((column) => column.statusId === statusId)) return current;
    return this.updateBoard(id, { columns: [...current.columns, { id: createId(), statusId, order: current.columns.length }] });
  }

  async removeColumn(id: string, columnId: string): Promise<Board> {
    const current = await this.persistence.getBoard(id);
    if (!current) throw new Error("This board no longer exists.");
    if (current.columns.length <= 1) throw new Error("A board must keep at least one column.");
    return this.updateBoard(id, { columns: current.columns.filter((column) => column.id !== columnId) });
  }

  async moveColumn(id: string, columnId: string, direction: -1 | 1): Promise<Board> {
    const current = await this.persistence.getBoard(id);
    if (!current) throw new Error("This board no longer exists.");
    const columns = current.columns.slice().sort((a, b) => a.order - b.order);
    const index = columns.findIndex((column) => column.id === columnId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= columns.length) return current;
    [columns[index], columns[target]] = [columns[target], columns[index]];
    return this.updateBoard(id, { columns: columns.map((column, order) => ({ ...column, order })) });
  }

  async deleteBoard(id: string): Promise<void> {
    const boards = await this.persistence.listBoards();
    if (boards.length <= 1) throw new Error("Keep at least one board in your workspace.");
    const deleted = boards.find((board) => board.id === id);
    await this.persistence.deleteBoard(id);
    await this.activity.record("board", id, "board.deleted", { name: deleted?.name ?? id });
    this.events.emit({ type: "boards.deleted", boardId: id });
  }
}

function normalizeColumns(columns: BoardColumn[]): BoardColumn[] {
  const seen = new Set<string>();
  return columns.filter((column) => {
    if (!column.statusId || seen.has(column.statusId)) return false;
    seen.add(column.statusId);
    return true;
  }).map((column, order) => ({ ...column, order }));
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
