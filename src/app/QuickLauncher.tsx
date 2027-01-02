import React, { useEffect, useMemo, useRef, useState } from "react";
import type { App, TFile } from "obsidian";
import type { Project, Task } from "../core/models/entities";
import type { TaskService } from "../domain/tasks/TaskService";
import type { ProjectService } from "../domain/projects/ProjectService";
import type { VaultNotesService, VaultNote } from "../domain/notes/VaultNotesService";
import { extractProjectMention, fuzzyMatchScore, parseQuickLauncherInput, type QuickLauncherMode } from "../domain/launcher/quick-launcher.mjs";

type WorkspaceModule = "overview" | "sanctuary" | "inbox" | "tasks" | "gantt" | "entropy-garden" | "projects" | "goals" | "crm" | "notes" | "notes-dashboard" | "calendar" | "boards" | "time" | "analytics" | "studio" | "activity" | "health" | "appearance" | "security";

type LauncherResult = {
  id: string;
  kind: string;
  title: string;
  subtitle: string;
  icon: string;
  run: () => void | Promise<void>;
};

interface Props {
  app: App;
  open: boolean;
  tasks: Task[];
  projects: Project[];
  notes: VaultNote[];
  taskService: TaskService;
  projectService: ProjectService;
  notesService: VaultNotesService;
  onClose: () => void;
  onNavigate: (module: WorkspaceModule) => void;
  onOpenTask: (taskId: string) => Promise<void> | void;
  onOpenProject: (projectId: string) => Promise<void> | void;
  onCreatedNote: () => void;
}

const MODULES: Array<{ id: WorkspaceModule; title: string; subtitle: string; icon: string }> = [
  { id: "overview", title: "Open Overview", subtitle: "Workspace dashboard", icon: "◫" },
  { id: "sanctuary", title: "Open Sanctuary", subtitle: "Weekly focus and workspace balance", icon: "✧" },
  { id: "inbox", title: "Open Inbox", subtitle: "Unsorted tasks", icon: "↓" },
  { id: "tasks", title: "Open Task Manager", subtitle: "All tasks and views", icon: "✓" },
  { id: "projects", title: "Open Projects", subtitle: "Project workspace", icon: "▦" },
  { id: "notes", title: "Open General Notes", subtitle: "Your note library", icon: "▤" },
  { id: "notes-dashboard", title: "Open Notes Dashboard", subtitle: "Browse project notes", icon: "◩" },
  { id: "calendar", title: "Open Calendar & Scheduler", subtitle: "Schedule and dates", icon: "▣" },
  { id: "boards", title: "Open Boards", subtitle: "Kanban workspaces", icon: "▤" },
  { id: "time", title: "Open Time Tracking", subtitle: "Timers and Pomodoro Forest", icon: "◷" },
  { id: "analytics", title: "Open Analytics", subtitle: "Workspace reports", icon: "⌁" },
  { id: "crm", title: "Open CRM", subtitle: "Contacts and opportunities", icon: "◈" },
  { id: "gantt", title: "Open Gantt", subtitle: "Project timeline", icon: "▥" },
  { id: "entropy-garden", title: "Open Entropy Garden", subtitle: "Animated lava lamp wall", icon: "✳" },
  { id: "goals", title: "Open Global Goals", subtitle: "Objectives and key results", icon: "◎" },
  { id: "studio", title: "Open Workspace Studio", subtitle: "Dashboard customization", icon: "⚙" },
  { id: "activity", title: "Open Activity History", subtitle: "Recent workspace changes", icon: "◷" },
  { id: "health", title: "Open Data Health", subtitle: "Check workspace integrity", icon: "⌁" },
  { id: "appearance", title: "Open Global Appearance", subtitle: "Theme and color settings", icon: "◐" },
  { id: "security", title: "Open Security & Access", subtitle: "Workspace Lock and access settings", icon: "⛨" }
];

const MODE_CYCLE: QuickLauncherMode[] = ["all", "commands", "create", "content", "headings", "tags", "folders", "editors"];
const MODE_LABELS: Record<QuickLauncherMode, string> = {
  all: "ALL",
  commands: "COMMANDS",
  create: "QUICK CREATE",
  content: "CONTENT",
  headings: "HEADINGS",
  tags: "TAGS",
  folders: "FOLDERS",
  editors: "OPEN EDITORS"
};

export function QuickLauncher(props: Props) {
  const { app, open, tasks, projects, notes, taskService, projectService, notesService, onClose, onNavigate, onOpenTask, onOpenProject, onCreatedNote } = props;
  const [input, setInput] = useState("");
  const [manualMode, setManualMode] = useState<QuickLauncherMode>("all");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [contentResults, setContentResults] = useState<Array<{ file: TFile; heading?: string; snippet: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseQuickLauncherInput(input), [input]);
  const mode = parsed.hasPrefix ? parsed.mode : manualMode;
  const query = parsed.query;
  const activeProjects = useMemo(() => projects.filter((project) => project.archivedAt === null), [projects]);

  useEffect(() => {
    if (!open) return;
    setInput("");
    setManualMode("all");
    setSelectedIndex(0);
    setError(null);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    if (!open || (mode !== "content" && mode !== "headings") || query.length < 2) {
      setContentResults([]);
      return;
    }
    let cancelled = false;
    const searchFiles = async () => {
      const files = app.vault.getMarkdownFiles().sort((a, b) => b.stat.mtime - a.stat.mtime).slice(0, 120);
      const matches: Array<{ file: TFile; heading?: string; snippet: string; score: number }> = [];
      for (const file of files) {
        if (cancelled) return;
        try {
          const body = await app.vault.cachedRead(file);
          if (mode === "headings") {
            const headings = Array.from(body.matchAll(/^#{1,6}\s+(.+)$/gm));
            for (const match of headings) {
              const heading = (match[1] ?? "").trim();
              const score = fuzzyMatchScore(query, heading);
              if (score >= 0) matches.push({ file, heading, snippet: `${match[0]} · ${file.path}`, score });
            }
          } else {
            const lower = body.toLowerCase();
            const index = lower.indexOf(query.toLowerCase());
            if (index >= 0) {
              const start = Math.max(0, index - 58);
              const end = Math.min(body.length, index + query.length + 92);
              matches.push({ file, snippet: body.slice(start, end).replace(/\s+/g, " ").trim(), score: 100 - Math.min(index, 80) });
            }
          }
        } catch {
          // A file can disappear or become unreadable while the launcher is searching.
        }
      }
      if (!cancelled) setContentResults(matches.sort((a, b) => b.score - a.score).slice(0, 16));
    };
    void searchFiles();
    return () => { cancelled = true; };
  }, [app, mode, open, query]);

  const results = useMemo<LauncherResult[]>(() => {
    const rows: Array<LauncherResult & { score?: number }> = [];
    const add = (result: LauncherResult, score = 0) => rows.push({ ...result, score });
    const q = query.trim();
    const score = (candidate: string) => fuzzyMatchScore(q, candidate);
    const moduleRows = MODULES.map((item) => ({
      id: `module:${item.id}`, kind: "MODULE", title: item.title, subtitle: item.subtitle, icon: item.icon,
      run: () => { onNavigate(item.id); onClose(); }
    }));

    if (mode === "create") {
      const types = parsed.createType ? [parsed.createType] : ["task", "project", "note", "capture"];
      for (const type of types) {
        const label = type === "task" ? "Create task" : type === "project" ? "Create project" : type === "note" ? "Create note" : "Quick capture";
        const title = q || "";
        add({
          id: `create:${type}`, kind: "CREATE", title: title ? `${label}: ${title}` : label,
          subtitle: type === "task" ? "Add to your Achernus Inbox" : type === "project" ? "Create a new workspace project" : type === "note" ? "Create a Markdown note in General Notes" : "Capture a thought without leaving the keyboard",
          icon: type === "task" ? "＋" : type === "project" ? "▦" : type === "note" ? "▤" : "✎",
          run: async () => {
            if (!title && type !== "capture") { setError(`Type a ${type} name after +${type}.`); inputRef.current?.focus(); return; }
            await createFromLauncher(type, title);
          }
        }, 100);
      }
      return rows;
    }

    if (mode === "commands") {
      for (const item of moduleRows) {
        const s = score(`${item.title} ${item.subtitle}`);
        if (!q || s >= 0) add(item, s);
      }
      // Obsidian's command registry is not fully represented in the public App typings.
      // Read it defensively; the Achernus module commands above remain available as a stable fallback.
      const commandApi = (app as unknown as { commands?: { commands?: Record<string, { id?: string; name?: string }>; executeCommandById?: (id: string) => boolean } }).commands;
      const commands = Object.entries(commandApi?.commands ?? {}).map(([registryId, command]) => ({
        id: command.id ?? registryId,
        name: command.name ?? registryId
      }));
      for (const command of commands) {
        const s = score(`${command.name} ${command.id}`);
        if (!q || s >= 0) add({ id: `obsidian-command:${command.id}`, kind: "OBSIDIAN COMMAND", title: command.name, subtitle: command.id, icon: "⌘", run: () => { commandApi?.executeCommandById?.(command.id); onClose(); } }, s);
      }
      return rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 30);
    }

    if (mode === "content" || mode === "headings") {
      for (const item of contentResults) {
        add({
          id: `${mode}:${item.file.path}:${item.heading ?? ""}`, kind: mode === "headings" ? "HEADING" : "CONTENT",
          title: item.heading ?? item.file.basename, subtitle: item.snippet, icon: mode === "headings" ? "¶" : "⌕",
          run: () => { void app.workspace.openLinkText(item.heading ? `${item.file.path}#${item.heading}` : item.file.path, "", true); onClose(); }
        }, 100);
      }
      return rows;
    }

    if (mode === "folders") {
      const loaded = app.vault.getAllLoadedFiles() as Array<{ path: string; name: string; children?: unknown[] }>;
      for (const folder of loaded.filter((item) => Array.isArray(item.children))) {
        const s = score(`${folder.name} ${folder.path}`);
        if (!q || s >= 0) add({ id: `folder:${folder.path}`, kind: "FOLDER", title: folder.name || folder.path, subtitle: folder.path, icon: "▰", run: () => {
          const explorer = app.workspace.getLeavesOfType("file-explorer")[0];
          const folderFile = app.vault.getAbstractFileByPath(folder.path);
          const explorerView = explorer?.view as unknown as { revealInFolder?: (file: unknown) => void } | undefined;
          if (explorer && folderFile && explorerView?.revealInFolder) {
            explorerView.revealInFolder(folderFile);
            void app.workspace.revealLeaf(explorer);
          } else {
            const firstFile = app.vault.getMarkdownFiles().find((file) => file.path.startsWith(`${folder.path}/`));
            if (firstFile) void app.workspace.openLinkText(firstFile.path, "", true);
            else setError("This folder has no Markdown files to open.");
          }
          onClose();
        } }, s);
      }
      return rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 20);
    }

    if (mode === "editors") {
      const leaves = app.workspace.getLeavesOfType("markdown");
      for (const leaf of leaves) {
        const view = leaf.view as unknown as { file?: TFile; getDisplayText?: () => string };
        const file = view.file;
        if (!file) continue;
        const title = view.getDisplayText?.() ?? file.basename;
        const s = score(`${title} ${file.path}`);
        if (!q || s >= 0) add({ id: `editor:${file.path}`, kind: "OPEN EDITOR", title, subtitle: file.path, icon: "▣", run: () => { void app.workspace.revealLeaf(leaf); onClose(); } }, s);
      }
      return rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 20);
    }

    if (mode === "tags") {
      for (const file of app.vault.getMarkdownFiles()) {
        const cache = app.metadataCache.getFileCache(file);
        const tags = (cache?.tags ?? []).map((tag) => tag.tag);
        const frontmatterTags: unknown = cache?.frontmatter?.tags;
        const normalizedFrontmatterTags = Array.isArray(frontmatterTags)
          ? frontmatterTags.map((tag: unknown) => String(tag))
          : typeof frontmatterTags === "string" ? [frontmatterTags] : [];
        const allTags = [...tags, ...normalizedFrontmatterTags];
        for (const tag of Array.from(new Set(allTags))) {
          const s = score(tag);
          if (!q || s >= 0) add({ id: `tag:${tag}:${file.path}`, kind: "TAG", title: tag, subtitle: file.path, icon: "#", run: () => { void app.workspace.openLinkText(file.path, "", true); onClose(); } }, s);
        }
      }
      return rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 24);
    }

    // Default launcher: recent items, fuzzy task/project/note/file search and a one-keystroke task creation fallback.
    if (!q) {
      add({ id: "create:task", kind: "QUICK CREATE", title: "Create a task", subtitle: "+task [task title]", icon: "＋", run: () => { setInput("+task "); inputRef.current?.focus(); } }, 120);
      add({ id: "create:project", kind: "QUICK CREATE", title: "Create a project", subtitle: "+project [project name]", icon: "▦", run: () => { setInput("+project "); inputRef.current?.focus(); } }, 119);
      add({ id: "create:note", kind: "QUICK CREATE", title: "Create a note", subtitle: "+note [note title]", icon: "▤", run: () => { setInput("+note "); inputRef.current?.focus(); } }, 118);
      add({ id: "create:capture", kind: "QUICK CREATE", title: "Quick capture", subtitle: "+capture [thought]", icon: "✎", run: () => { setInput("+capture "); inputRef.current?.focus(); } }, 117);
      for (const item of moduleRows.slice(0, 9)) add(item, 70);
      tasks.filter((item) => item.archivedAt === null).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5).forEach((task) => add({ id: `task:${task.id}`, kind: "RECENT TASK", title: task.title, subtitle: `${task.issueKey ?? "TASK"} · ${task.status}`, icon: "✓", run: () => { void onOpenTask(task.id); onClose(); } }, 50));
      projects.filter((item) => item.archivedAt === null).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3).forEach((project) => add({ id: `project:${project.id}`, kind: "RECENT PROJECT", title: project.name, subtitle: project.description || "Project", icon: "▦", run: () => { void onOpenProject(project.id); onClose(); } }, 45));
      notes.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3).forEach((note) => add({ id: `note:${note.id}`, kind: "RECENT NOTE", title: note.title, subtitle: note.filePath, icon: "▤", run: () => { void notesService.openNote(note); onClose(); } }, 40));
      return rows;
    }

    const taskResults = tasks.filter((item) => item.archivedAt === null).map((task) => ({ task, score: score(`${task.issueKey ?? ""} ${task.title} ${task.description}`) })).filter((item) => item.score >= 0).sort((a, b) => b.score - a.score).slice(0, 7);
    for (const { task, score: s } of taskResults) add({ id: `task:${task.id}`, kind: "TASK", title: task.title, subtitle: `${task.issueKey ?? "TASK"} · ${task.status}`, icon: "✓", run: () => { void onOpenTask(task.id); onClose(); } }, s);

    const projectResults = activeProjects.map((project) => ({ project, score: score(`${project.name} ${project.description}`) })).filter((item) => item.score >= 0).sort((a, b) => b.score - a.score).slice(0, 5);
    for (const { project, score: s } of projectResults) add({ id: `project:${project.id}`, kind: "PROJECT", title: project.name, subtitle: project.description || "Project", icon: "▦", run: () => { void onOpenProject(project.id); onClose(); } }, s);

    const noteResults = notes.map((note) => ({ note, score: score(`${note.title} ${note.category} ${note.tags.join(" ")} ${note.filePath}`) })).filter((item) => item.score >= 0).sort((a, b) => b.score - a.score).slice(0, 5);
    for (const { note, score: s } of noteResults) add({ id: `note:${note.id}`, kind: "ACHERNUS NOTE", title: note.title, subtitle: note.filePath, icon: "▤", run: () => { void notesService.openNote(note); onClose(); } }, s);

    const vaultFiles = app.vault.getMarkdownFiles().filter((file) => !file.path.startsWith("Achernus/Notes/")).map((file) => ({ file, score: score(`${file.basename} ${file.path}`) })).filter((item) => item.score >= 0).sort((a, b) => b.score - a.score).slice(0, 7);
    for (const { file, score: s } of vaultFiles) add({ id: `file:${file.path}`, kind: "VAULT FILE", title: file.basename, subtitle: file.path, icon: "▤", run: () => { void app.workspace.openLinkText(file.path, "", true); onClose(); } }, s);

    add({ id: "create:task-fallback", kind: "QUICK CREATE", title: `Create task “${q}”`, subtitle: "Press Enter to add it to your Inbox", icon: "＋", run: () => createFromLauncher("task", q) }, 20);
    return rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 24);
  }, [app, activeProjects, contentResults, manualMode, mode, notes, notesService, onClose, onCreatedNote, onNavigate, onOpenProject, onOpenTask, parsed.createType, projects, query, taskService, tasks]);

  useEffect(() => setSelectedIndex(0), [input, manualMode, results.length]);

  async function createFromLauncher(type: string, rawTitle: string): Promise<void> {
    setError(null);
    try {
      if (type === "task") {
        const parsedTitle = extractProjectMention(rawTitle, activeProjects);
        if (!parsedTitle.title) { setError("Enter a task title."); return; }
        const task = await taskService.createTask({ title: parsedTitle.title, projectId: parsedTitle.projectId, status: "inbox" });
        await onOpenTask(task.id);
        onClose();
        return;
      }
      if (type === "project") {
        if (!rawTitle.trim()) { setError("Enter a project name."); return; }
        const project = await projectService.createProject({ name: rawTitle.trim() });
        await onOpenProject(project.id);
        onClose();
        return;
      }
      if (type === "note") {
        if (!rawTitle.trim()) { setError("Enter a note title."); return; }
        const note = await notesService.createNote({ projectId: null, title: rawTitle.trim(), category: "General" });
        onCreatedNote();
        await notesService.openNote(note);
        onClose();
        return;
      }
      if (type === "capture") {
        if (!rawTitle.trim()) { setError("Type a thought to capture."); return; }
        const now = new Date();
        const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
        const note = await notesService.createNote({ projectId: null, title: `Quick Capture ${stamp}`, category: "Quick Capture", content: rawTitle.trim() });
        onCreatedNote();
        await notesService.openNote(note);
        onClose();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Quick action could not be completed.");
    }
  }

  const cycleMode = (direction: number) => {
    const index = MODE_CYCLE.indexOf(mode);
    const next = MODE_CYCLE[(index + direction + MODE_CYCLE.length) % MODE_CYCLE.length];
    setManualMode(next);
    setInput("");
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setSelectedIndex((current) => Math.min(results.length - 1, current + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setSelectedIndex((current) => Math.max(0, current - 1)); }
    else if (event.key === "Tab") { event.preventDefault(); cycleMode(event.shiftKey ? -1 : 1); }
    else if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && query.trim()) { event.preventDefault(); void createFromLauncher("task", query); }
    else if (event.key === "Enter") { event.preventDefault(); const result = results[selectedIndex]; if (result) void result.run(); }
    else if (event.key === "Escape") { event.preventDefault(); onClose(); }
  };

  if (!open) return null;

  return (
    <div className="tw-quick-launcher-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="tw-quick-launcher" role="dialog" aria-modal="true" aria-label="Achernus Quick Launcher">
        <div className="tw-quick-launcher-search">
          <span className="tw-quick-launcher-mark">A</span>
          <input ref={inputRef} value={input} onChange={(event) => { setInput(event.target.value); setError(null); }} onKeyDown={onInputKeyDown} placeholder="Search or create anything in Achernus…" aria-label="Search or create" />
          <span className="tw-quick-launcher-mode">{MODE_LABELS[mode]}</span>
          <button type="button" onClick={onClose} aria-label="Close quick launcher">×</button>
        </div>
        {error && <div className="tw-quick-launcher-error">{error}</div>}
        <div className="tw-quick-launcher-results" role="listbox" aria-label="Launcher results">
          {results.length ? results.map((result, index) => (
            <button key={result.id} type="button" role="option" aria-selected={index === selectedIndex} className={`tw-quick-launcher-result${index === selectedIndex ? " is-selected" : ""}`} onMouseEnter={() => setSelectedIndex(index)} onClick={() => void result.run()}>
              <span className="tw-quick-launcher-result-icon">{result.icon}</span>
              <span className="tw-quick-launcher-result-copy"><strong>{result.title}</strong><small>{result.subtitle}</small></span>
              <span className="tw-quick-launcher-result-kind">{result.kind}</span>
              {index === selectedIndex && <kbd>↵</kbd>}
            </button>
          )) : <div className="tw-quick-launcher-empty">{(mode === "content" || mode === "headings") && query.length >= 2 ? "Searching your vault…" : (mode === "content" || mode === "headings") ? "Type at least two characters to search." : "No matching results. Try another query or use +task to create one."}</div>}
        </div>
        <footer className="tw-quick-launcher-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Open / create</span>
          <span><kbd>Tab</kbd> Switch mode</span>
          <span><kbd>Esc</kbd> Close</span>
        </footer>
      </section>
    </div>
  );
}
