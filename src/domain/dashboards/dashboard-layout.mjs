const FALLBACKS = {
  "focus-list": { title: "Focus list", span: 8, height: "regular", limit: 6 },
  "task-summary": { title: "Task overview", span: 4, height: "regular", limit: 6 },
  upcoming: { title: "Upcoming", span: 6, height: "regular", limit: 6 },
  "project-progress": { title: "Project progress", span: 6, height: "regular", limit: 6 },
  "time-summary": { title: "Time summary", span: 4, height: "compact", limit: 6 },
  "recent-updates": { title: "Recently updated", span: 8, height: "regular", limit: 6 },
  "priority-breakdown": { title: "Priority breakdown", span: 6, height: "regular", limit: 6 },
  "completion-trend": { title: "Completion trend", span: 6, height: "regular", limit: 6 },
  "heading-block": { title: "New section", span: 12, height: "compact", limit: 6, body: "Add a short introduction for this section." },
  "text-block": { title: "Text block", span: 6, height: "regular", limit: 6, body: "Start writing here..." },
  "callout-block": { title: "Key information", span: 6, height: "compact", limit: 6, body: "Add an important note, reminder or idea." },
  "divider-block": { title: "Divider", span: 12, height: "compact", limit: 6 },
  "project-overview": { title: "Project overview", span: 12, height: "regular", limit: 6 },
  "project-tasks": { title: "Project tasks", span: 12, height: "tall", limit: 6 },
  "company-overview": { title: "Company profile", span: 12, height: "regular", limit: 6 },
  "company-contacts": { title: "Contacts", span: 6, height: "regular", limit: 6 },
  "company-deals": { title: "Opportunities", span: 6, height: "regular", limit: 6 },
  "company-projects": { title: "Projects", span: 6, height: "regular", limit: 6 },
  "company-activity": { title: "Recent activity", span: 6, height: "regular", limit: 6 },
  "company-notes": { title: "Account notes", span: 12, height: "regular", limit: 6 },
  "columns-block": { title: "Columns", span: 12, height: "regular", limit: 6, columnGap: 12, columns: [] }
};

const ALLOWED_SPANS = new Set([4, 6, 8, 12]);
const ALLOWED_HEIGHTS = new Set(["compact", "regular", "tall"]);
const NESTED_BLOCK_TYPES = new Set([
  "heading-block", "text-block", "callout-block", "divider-block",
  "focus-list", "task-summary", "upcoming", "project-progress", "time-summary", "recent-updates", "priority-breakdown", "completion-trend",
  "project-overview", "project-tasks",
  "company-overview", "company-contacts", "company-deals", "company-projects", "company-activity", "company-notes",
  "team-overview", "team-members", "team-capacity",
  "person-overview", "person-projects", "person-work", "person-activity"
]);

export function normalizeWorkspaceColumns(value) {
  const source = Array.isArray(value) ? value : [];
  const columns = source.slice(0, 3).map((column, columnIndex) => {
    const id = typeof column?.id === "string" && column.id.trim() ? column.id.slice(0, 80) : `column-${columnIndex + 1}`;
    const blocks = (Array.isArray(column?.blocks) ? column.blocks : []).slice(0, 12).flatMap((block, blockIndex) => {
      if (!block || !NESTED_BLOCK_TYPES.has(block.type)) return [];
      const hasConfiguration = Boolean(block.configuration && typeof block.configuration === "object" && !Array.isArray(block.configuration));
      const configuration = hasConfiguration ? normalizeDashboardWidgetConfiguration(block.type, block.configuration) : undefined;
      const rawTitle = typeof block.title === "string" && block.title.trim() ? block.title : configuration?.title;
      const title = typeof rawTitle === "string" && rawTitle.trim() ? rawTitle.trim().slice(0, 80) : "Untitled block";
      const rawBody = typeof block.body === "string" ? block.body : configuration?.body;
      const body = typeof rawBody === "string" ? rawBody.slice(0, 4000) : "";
      const rawTone = ["info", "success", "warning", "critical"].includes(block.tone) ? block.tone : configuration?.tone;
      const tone = ["info", "success", "warning", "critical"].includes(rawTone) ? rawTone : "info";
      const rawAlignment = ["left", "center", "right"].includes(block.alignment) ? block.alignment : configuration?.alignment;
      const alignment = ["left", "center", "right"].includes(rawAlignment) ? rawAlignment : "left";
      const blockId = typeof block.id === "string" && block.id.trim() ? block.id.slice(0, 80) : `column-${columnIndex + 1}-block-${blockIndex + 1}`;
      return [{ id: blockId, type: block.type, title, body, tone, alignment, ...(configuration ? { configuration } : {}) }];
    });
    return { id, blocks };
  });
  while (columns.length < 2) columns.push({ id: `column-${columns.length + 1}`, blocks: [] });
  return columns;
}

export function normalizeDashboardWidgetConfiguration(type, value = {}) {
  const fallback = FALLBACKS[type] ?? { title: "Widget", span: 6, height: "regular", limit: 6 };
  const rawSpan = Number(value.span);
  const rawLimit = Number(value.limit);
  const title = typeof value.title === "string" && value.title.trim()
    ? value.title.trim().slice(0, 80)
    : fallback.title;
  const body = typeof value.body === "string" ? value.body.slice(0, 12000) : (fallback.body ?? "");
  const tone = ["info", "success", "warning", "critical"].includes(value.tone) ? value.tone : "info";
  const alignment = ["left", "center", "right"].includes(value.alignment) ? value.alignment : "left";
  const columnGap = Number.isFinite(Number(value.columnGap)) ? Math.max(4, Math.min(32, Math.round(Number(value.columnGap)))) : 12;
  const columns = normalizeWorkspaceColumns(value.columns);
  return {
    ...value,
    title,
    ...(Object.prototype.hasOwnProperty.call(fallback, "body") ? { body } : {}),
    ...(type === "callout-block" ? { tone } : {}),
    ...(type === "heading-block" ? { alignment } : {}),
    ...(type === "columns-block" ? { columns, columnGap } : {}),
    span: ALLOWED_SPANS.has(rawSpan) ? rawSpan : fallback.span,
    height: ALLOWED_HEIGHTS.has(value.height) ? value.height : fallback.height,
    limit: Number.isFinite(rawLimit) ? Math.max(1, Math.min(20, Math.round(rawLimit))) : fallback.limit
  };
}

export function insertDashboardWidgetRow(currentRows, newRow, afterId = null) {
  const ordered = currentRows.slice().sort((a, b) => a.order - b.order).filter((row) => row.id !== newRow.id);
  const afterIndex = afterId ? ordered.findIndex((row) => row.id === afterId) : ordered.length - 1;
  const insertAt = afterIndex < 0 ? ordered.length : afterIndex + 1;
  ordered.splice(insertAt, 0, newRow);
  return ordered.map((row, order) => ({ ...row, order }));
}

export function reorderDashboardWidgetRows(currentRows, requestedIds) {
  const byId = new Map(currentRows.map((row) => [row.id, row]));
  const seen = new Set();
  const ordered = [];
  for (const id of requestedIds) {
    if (seen.has(id)) continue;
    const row = byId.get(id);
    if (row) {
      ordered.push(row);
      seen.add(id);
    }
  }
  for (const row of currentRows) {
    if (!seen.has(row.id)) ordered.push(row);
  }
  return ordered.map((row, order) => ({ ...row, order }));
}
