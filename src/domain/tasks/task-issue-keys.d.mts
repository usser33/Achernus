import type { Task } from '../../core/models/entities.js';
export const TASK_ISSUE_PREFIX: 'UVO';
export const TASK_ISSUE_SEQUENCE_ID: 'tasks';
export function formatTaskIssueKey(number: number, prefix?: string): string;
export function parseTaskIssueNumber(value: unknown, prefix?: string): number | null;
export function normalizeTaskIssueKeys<T extends Partial<Task> & Pick<Task, 'id' | 'title'>>(tasks: T[], prefix?: string): { tasks: Array<T & { issueKey: string }>; nextNumber: number };
export function selectStableTaskIssueKey(existingTask?: Pick<Task, 'issueKey'> | null, incomingTask?: Pick<Task, 'issueKey'> | null): string | null;
export function getNextTaskIssueNumber(sequence: { nextNumber?: number } | undefined, tasks?: Array<Pick<Task, 'issueKey'>>, prefix?: string): number;
