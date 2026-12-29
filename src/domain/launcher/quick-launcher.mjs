const PREFIX_MODES = Object.freeze({
  ":": "commands",
  "+": "create",
  ">": "content",
  "^": "headings",
  "#": "tags",
  "/": "folders",
  "=": "editors"
});

export function parseQuickLauncherInput(rawInput) {
  const raw = String(rawInput ?? "");
  const trimmed = raw.trimStart();
  const prefix = trimmed[0] ?? "";
  const mode = PREFIX_MODES[prefix] ?? "all";
  const query = mode === "all" ? trimmed.trim() : trimmed.slice(1).trim();

  if (mode === "create") {
    const match = query.match(/^(task|project|note|capture)(?:\s+([\s\S]*))?$/i);
    return {
      mode,
      query: match ? String(match[2] ?? "").trim() : query,
      createType: match ? match[1].toLowerCase() : null,
      hasPrefix: true
    };
  }

  return { mode, query, createType: null, hasPrefix: mode !== "all" };
}

export function fuzzyMatchScore(queryInput, candidateInput) {
  const query = normalize(queryInput);
  const candidate = normalize(candidateInput);
  if (!query) return 1;
  if (!candidate) return -1;

  const exactIndex = candidate.indexOf(query);
  if (exactIndex >= 0) {
    if (exactIndex === 0) return 120 - Math.min(candidate.length - query.length, 30);
    return 90 - Math.min(exactIndex, 25);
  }

  let queryIndex = 0;
  let score = 0;
  let streak = 0;
  let previousIndex = -2;
  for (let i = 0; i < candidate.length && queryIndex < query.length; i += 1) {
    if (candidate[i] !== query[queryIndex]) continue;
    streak = i === previousIndex + 1 ? streak + 1 : 1;
    score += 4 + Math.min(streak, 8) * 2;
    if (i === 0 || /[\s\-_/.:]/.test(candidate[i - 1])) score += 8;
    previousIndex = i;
    queryIndex += 1;
  }
  if (queryIndex !== query.length) return -1;
  return score - Math.max(0, candidate.length - query.length) * 0.08;
}

export function extractProjectMention(titleInput, projects = []) {
  const title = String(titleInput ?? "").trim();
  const match = title.match(/\s+@([^@]+)$/);
  if (!match) return { title, projectId: null, projectFound: false };
  const requested = normalize(match[1]);
  const project = projects.find((item) => normalize(item.name) === requested)
    ?? projects.find((item) => normalize(item.name).startsWith(requested));
  if (!project) return { title, projectId: null, projectFound: false };
  return { title: title.slice(0, match.index).trim(), projectId: project.id, projectFound: true };
}

function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
