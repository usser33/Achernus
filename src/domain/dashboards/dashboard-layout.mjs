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
  "company-notes": { title: "Account notes", span: 12, height: "regular", limit: 6 }
};

const ALLOWED_SPANS = new Set([4, 6, 8, 12]);
const ALLOWED_HEIGHTS = new Set(["compact", "regular", "tall"]);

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
  return {
    ...value,
    title,
    ...(Object.prototype.hasOwnProperty.call(fallback, "body") ? { body } : {}),
    ...(type === "callout-block" ? { tone } : {}),
    ...(type === "heading-block" ? { alignment } : {}),
    span: ALLOWED_SPANS.has(rawSpan) ? rawSpan : fallback.span,
    height: ALLOWED_HEIGHTS.has(value.height) ? value.height : fallback.height,
    limit: Number.isFinite(rawLimit) ? Math.max(1, Math.min(20, Math.round(rawLimit))) : fallback.limit
  };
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
