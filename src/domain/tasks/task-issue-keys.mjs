export const TASK_ISSUE_PREFIX = 'UVO';
export const TASK_ISSUE_SEQUENCE_ID = 'tasks';

export function formatTaskIssueKey(number, prefix = TASK_ISSUE_PREFIX) {
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Task issue number must be a positive safe integer.');
  const normalizedPrefix = String(prefix ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,7}$/.test(normalizedPrefix)) throw new Error('Task issue prefix must contain 2–8 letters or numbers and start with a letter.');
  return `${normalizedPrefix}-${number}`;
}

export function parseTaskIssueNumber(value, prefix = TASK_ISSUE_PREFIX) {
  if (typeof value !== 'string') return null;
  const normalizedPrefix = String(prefix ?? TASK_ISSUE_PREFIX).trim().toUpperCase();
  const match = value.trim().toUpperCase().match(new RegExp(`^${escapeRegExp(normalizedPrefix)}-(\\d+)$`));
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

/**
 * Assign permanent workspace IDs to tasks while preserving every valid, unique ID.
 * Missing or duplicate IDs are assigned in deterministic creation order.
 */
export function normalizeTaskIssueKeys(tasks, prefix = TASK_ISSUE_PREFIX) {
  const rows = Array.isArray(tasks) ? tasks : [];
  const normalizedPrefix = String(prefix ?? TASK_ISSUE_PREFIX).trim().toUpperCase();
  const used = new Set();
  const preserved = new Map();
  let maxNumber = 0;

  for (let index = 0; index < rows.length; index += 1) {
    const original = rows[index] ?? {};
    const number = parseTaskIssueNumber(original.issueKey, normalizedPrefix);
    if (number === null) continue;
    const canonical = formatTaskIssueKey(number, normalizedPrefix);
    if (used.has(canonical)) continue;
    used.add(canonical);
    preserved.set(index, canonical);
    maxNumber = Math.max(maxNumber, number);
  }

  const missing = rows.map((task, index) => ({ task: task ?? {}, index }))
    .filter(({ index }) => !preserved.has(index))
    .sort((a, b) => {
      const aCreated = Number.isFinite(a.task.createdAt) ? a.task.createdAt : 0;
      const bCreated = Number.isFinite(b.task.createdAt) ? b.task.createdAt : 0;
      return aCreated - bCreated || String(a.task.id ?? '').localeCompare(String(b.task.id ?? ''));
    });

  let nextNumber = maxNumber + 1;
  const assigned = new Map(preserved);
  for (const { index } of missing) {
    while (used.has(formatTaskIssueKey(nextNumber, normalizedPrefix))) nextNumber += 1;
    const issueKey = formatTaskIssueKey(nextNumber, normalizedPrefix);
    assigned.set(index, issueKey);
    used.add(issueKey);
    nextNumber += 1;
  }

  return {
    tasks: rows.map((task, index) => ({ ...(task ?? {}), issueKey: assigned.get(index) })),
    nextNumber
  };
}

/** Keep an existing task's identifier immutable across ordinary updates. */
export function selectStableTaskIssueKey(existingTask, incomingTask) {
  const existingNumber = parseTaskIssueNumber(existingTask?.issueKey);
  if (existingNumber !== null) return formatTaskIssueKey(existingNumber);
  const incomingNumber = parseTaskIssueNumber(incomingTask?.issueKey);
  return incomingNumber !== null ? formatTaskIssueKey(incomingNumber) : null;
}

export function getNextTaskIssueNumber(sequence, tasks = [], prefix = TASK_ISSUE_PREFIX) {
  const storedNext = Number.isSafeInteger(sequence?.nextNumber) && sequence.nextNumber > 0 ? sequence.nextNumber : 1;
  let maximum = 0;
  for (const task of tasks) maximum = Math.max(maximum, parseTaskIssueNumber(task?.issueKey, prefix) ?? 0);
  return Math.max(storedNext, maximum + 1);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
