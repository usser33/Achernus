function list(value) { return Array.isArray(value) ? value : []; }
function text(value, fallback = "") { return typeof value === "string" && value.trim() ? value.trim() : fallback; }
function unique(values) { return [...new Set(list(values).filter((value) => typeof value === "string" && value.trim()))]; }

function noteNodeId(record) {
  return record.achernusNoteId
    ? `vault:note-id:${encodeURIComponent(record.achernusNoteId)}`
    : `vault:note:${encodeURIComponent(record.path)}`;
}

/** Convert Obsidian's cached file metadata into Vault Graph nodes and edges. */
export function buildVaultObjectGraph(records = []) {
  const rows = list(records).filter((record) => typeof record?.path === "string" && record.path.trim());
  const pathToId = new Map();
  const usedNodeIds = new Set();
  for (const record of rows) {
    const preferredId = noteNodeId(record);
    const id = usedNodeIds.has(preferredId) ? `vault:note:${encodeURIComponent(record.path)}` : preferredId;
    usedNodeIds.add(id);
    pathToId.set(record.path, id);
  }
  const nodes = rows.map((record) => ({
    id: pathToId.get(record.path),
    recordId: record.path,
    type: "note",
    source: "vault",
    title: text(record.title, record.path.split("/").pop()?.replace(/\.md$/i, "") || "Untitled"),
    subtitle: text(record.folder, "Vault root"),
    status: "indexed",
    color: null,
    updatedAt: Number.isFinite(record.updatedAt) ? record.updatedAt : null
  }));
  const edges = [];
  const edgeIds = new Set();

  const addEdge = (source, target, type, relation) => {
    if (!source || !target || source === target) return;
    const id = `${source}|${relation}|${target}`;
    if (edgeIds.has(id)) return;
    edgeIds.add(id);
    edges.push({ id, source, target, type, relation });
  };

  for (const record of rows) {
    const source = pathToId.get(record.path);
    for (const targetPath of unique(record.links)) {
      const target = pathToId.get(targetPath);
      if (target) addEdge(source, target, "vault", "links-to");
    }

    const projectId = text(record.achernusProjectId);
    const projectNodeId = projectId ? `achernus:project:${projectId}` : null;
    if (projectNodeId) {
      addEdge(source, projectNodeId, "explicit", "linked-project");
    }

    for (const taskId of unique(record.achernusRelatedTaskIds)) {
      const taskNodeId = `achernus:task:${taskId}`;
      addEdge(source, taskNodeId, "explicit", "related-task");
    }
  }

  const byType = { note: nodes.length };
  return {
    version: 1,
    source: "hybrid",
    generatedAt: Date.now(),
    nodes,
    edges,
    counts: { nodes: nodes.length, edges: edges.length, byType }
  };
}

export function mergeObjectGraphSnapshots(nativeSnapshot, vaultSnapshot = null) {
  const nativeNodes = list(nativeSnapshot?.nodes);
  const nativeEdges = list(nativeSnapshot?.edges);
  const vaultNodes = list(vaultSnapshot?.nodes);
  const vaultEdges = list(vaultSnapshot?.edges);
  const nodes = [...nativeNodes, ...vaultNodes];
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = [...nativeEdges, ...vaultEdges].filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target));
  const byType = {};
  for (const node of nodes) byType[node.type] = (byType[node.type] ?? 0) + 1;
  return {
    version: Math.max(1, Number(nativeSnapshot?.version) || 1),
    source: vaultSnapshot ? "hybrid" : "native",
    generatedAt: Math.max(Number(nativeSnapshot?.generatedAt) || 0, Number(vaultSnapshot?.generatedAt) || 0),
    nodes,
    edges,
    counts: { nodes: nodes.length, edges: edges.length, byType }
  };
}
