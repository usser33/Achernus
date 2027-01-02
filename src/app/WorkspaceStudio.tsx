import React, { useEffect, useMemo, useRef, useState } from "react";
import type { App } from "obsidian";
import { promptWithModal } from "../platform/obsidian/NativeDialogs";
import { requestUrl } from "obsidian";
import type { CrmWorkspaceData, Dashboard, DashboardWidget, PriorityDefinition, Project, ProjectWorkspaceData, Task, TaskStatusDefinition, TimeEntry, WorkspaceEntityReference, WorkspaceLayoutMode, WorkspacePageKind } from "../core/models/entities";
import { DashboardService, WIDGET_CATALOG, type DashboardWidgetType } from "../domain/dashboards/DashboardService";
import { normalizeDashboardWidgetConfiguration, normalizeWorkspaceColumns } from "../domain/dashboards/dashboard-layout.mjs";
import { normalizeAchernusWebUrl } from "../domain/dashboards/achernus-web-url.mjs";
import { resolveAchernusBrowserEmbed } from "../domain/dashboards/achernus-web-embeds.mjs";
import {
  ACHERNUS_WEB_HISTORY_STORAGE_KEY,
  ACHERNUS_WEB_MAX_TABS,
  ACHERNUS_WEB_SELECTED_TAB_STORAGE_KEY,
  ACHERNUS_WEB_TABS_STORAGE_KEY,
  addAchernusWebHistory,
  diagnoseAchernusWebResponse,
  getAchernusFallbackFaviconUrl,
  parseAchernusWebMetadata,
  restoreAchernusWebHistory,
  restoreAchernusWebTabs,
  type AchernusWebDiagnostics,
  type AchernusWebHistoryRecord,
  type AchernusWebTabRecord
} from "../domain/dashboards/achernus-web-session.mjs";
import { getAchernusWorkspaceAddressForPage, resolveAchernusPageAddress } from "../domain/dashboards/achernus-pages.mjs";
import { getCompanyWorkspaceRecords, isWorkspaceWidgetAvailableForPage } from "../domain/dashboards/workspace-page-templates.mjs";
import type { CrmService } from "../domain/crm/CrmService";
import type { ProjectWorkspaceService } from "../domain/projects/ProjectWorkspaceService";

type BrowserPanel = "settings" | "plugins" | "history" | "search" | null;

type BrowserSettingsSection = "general" | "appearance" | "tabs";

const BROWSER_SETTINGS_NAV = [
  { id: "general", label: "General", glyph: "⚙", locked: false },
  { id: "appearance", label: "Appearance", glyph: "◐", locked: false },
  { id: "tabs", label: "Tabs", glyph: "▣", locked: false },
  { id: "containers", label: "Containers", glyph: "▧", locked: true },
  { id: "links", label: "Links", glyph: "↗", locked: true },
  { id: "search", label: "Search", glyph: "⌕", locked: true },
  { id: "language", label: "Language", glyph: "文", locked: true },
  { id: "shortcuts", label: "Shortcuts", glyph: "⌘", locked: true },
  { id: "integrations", label: "Integrations", glyph: "✧", locked: true },
  { id: "advanced", label: "Advanced", glyph: "☷", locked: true },
  { id: "privacy", label: "Privacy & Security", glyph: "♧", locked: true },
  { id: "passwords", label: "Passwords & Autofill", glyph: "⚿", locked: true },
  { id: "permissions", label: "Permissions", glyph: "◉", locked: true },
  { id: "accessibility", label: "Accessibility", glyph: "◎", locked: true }
] as const;


interface BrowserSearchResult {
  kind: "task" | "page";
  id: string;
  title: string;
  description: string;
  reference: string;
}

function normalizeBrowserSearchText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function scoreBrowserSearchMatch(query: string, title: string, description: string, keywords = ""): number {
  const normalizedQuery = normalizeBrowserSearchText(query);
  const normalizedTitle = normalizeBrowserSearchText(title);
  const body = normalizeBrowserSearchText([title, description, keywords].join(" "));
  if (!normalizedQuery || !body) return 0;
  if (normalizedTitle === normalizedQuery) return 1000;
  if (normalizedTitle.startsWith(normalizedQuery)) return 800;
  if (normalizedTitle.includes(normalizedQuery)) return 650;
  const tokens = normalizedQuery.split(/[^a-z0-9]+/).filter(Boolean);
  if (!tokens.length) return 0;
  const matchedTokens = tokens.filter((token) => body.includes(token));
  if (matchedTokens.length === tokens.length) return 450 + matchedTokens.length * 10;
  return matchedTokens.length ? 100 + matchedTokens.length * 10 : 0;
}

function searchAchernusWorkspace(query: string, tasks: Task[], pages: Dashboard[], limit = 20): BrowserSearchResult[] {
  if (!query.trim()) return [];
  const results: Array<BrowserSearchResult & { score: number }> = [];
  for (const task of tasks) {
    if (task.archivedAt !== null) continue;
    const score = scoreBrowserSearchMatch(query, task.title, task.description, task.issueKey ?? "");
    if (!score) continue;
    results.push({
      kind: "task",
      id: task.id,
      title: task.title || "Untitled task",
      description: task.description || "",
      reference: task.issueKey || task.id,
      score
    });
  }
  for (const page of pages) {
    const score = scoreBrowserSearchMatch(query, page.name, page.description, page.id);
    if (!score) continue;
    results.push({
      kind: "page",
      id: page.id,
      title: page.name || "Untitled page",
      description: page.description || "",
      reference: page.id,
      score
    });
  }
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.floor(limit))) : 20;
  return results
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, safeLimit)
    .map(({ score: _score, ...result }) => result);
}

type BrowserWebTab = AchernusWebTabRecord;
type BrowserHistoryEntry = AchernusWebHistoryRecord;
type BrowserTabMenuTarget = { kind: "page"; id: string } | { kind: "web"; id: string };
type BrowserClosedTab = { kind: "page"; id: string } | { kind: "web"; tab: BrowserWebTab };
type BrowserTheme = "obsidian" | "amethyst" | "tidal" | "ember";
type BrowserTabDensity = "compact" | "comfortable";


const BROWSER_THEMES: Array<{ id: BrowserTheme; name: string; description: string }> = [
  { id: "obsidian", name: "Obsidian", description: "Deep charcoal · Achernus native" },
  { id: "amethyst", name: "Amethyst", description: "Violet glass · archive atmosphere" },
  { id: "tidal", name: "Tidal", description: "Deep ocean · cool cyan accents" },
  { id: "ember", name: "Ember", description: "Warm graphite · copper accents" }
];

function getBrowserAddressDisplay(value: string): string {
  return value.replace(/^https:\/\//i, "");
}

function isBrowserWebAddress(value: string): boolean {
  const rawAddress = value.trim();
  if (!rawAddress || /^achernus:\/\//i.test(rawAddress)) return false;
  return /^(?:https?:\/\/|[a-z][a-z\d+.-]*:|(?:www\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[:/?#]|$))/i.test(rawAddress);
}

const BROWSER_PLUGIN_CONCEPTS = [
  { id: "tab-constellations", name: "Tab Constellations", category: "NAVIGATION", glyph: "✣", description: "A concept for grouping related custom pages into visual constellations." },
  { id: "nebula-search", name: "Nebula Search", category: "DISCOVERY", glyph: "⌕", description: "A concept for a command-first search surface across pages, widgets and workspace objects." },
  { id: "focus-veil", name: "Focus Veil", category: "FOCUS", glyph: "◌", description: "A concept for reducing browser chrome and keeping only the active page in view." },
  { id: "page-snapshots", name: "Page Snapshots", category: "WORKSPACE", glyph: "▧", description: "A concept for named restore points of custom-page layouts and block arrangements." }
] as const;

interface Props {
  app: App;
  dashboardService: DashboardService;
  crmService: CrmService;
  projectWorkspaceService: ProjectWorkspaceService;
  tasks: Task[];
  projects: Project[];
  statuses: TaskStatusDefinition[];
  priorities: PriorityDefinition[];
  timeEntries: TimeEntry[];
  onSelectTask: (id: string) => void;
  onNavigateToOverview?: () => void;
  onNavigateToCrm?: () => void;
  browserMode?: boolean;
}

export function WorkspaceStudio({ app, dashboardService, crmService, projectWorkspaceService, tasks, projects, statuses, priorities, timeEntries, onSelectTask, onNavigateToOverview, onNavigateToCrm, browserMode = false }: Props) {
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [widgets, setWidgets] = useState<DashboardWidget[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingLayout, setEditingLayout] = useState(false);
  const [showCatalog, setShowCatalog] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newDashboardName, setNewDashboardName] = useState("");
  const [newDashboardDescription, setNewDashboardDescription] = useState("");
  const [newPageKind, setNewPageKind] = useState<WorkspacePageKind>("general");
  const [newPageEntityId, setNewPageEntityId] = useState("");
  const [navigatorQuery, setNavigatorQuery] = useState("");
  const [crmWorkspaceData, setCrmWorkspaceData] = useState<CrmWorkspaceData>({ contacts: [], companies: [], deals: [], activities: [] });
  const [teamWorkspaceData, setTeamWorkspaceData] = useState<ProjectWorkspaceData | null>(null);
  const [templates, setTemplates] = useState<Dashboard[]>([]);
  const [showTemplateSave, setShowTemplateSave] = useState(false);
  const [showTemplateLibrary, setShowTemplateLibrary] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateToApplyId, setTemplateToApplyId] = useState<string | null>(null);
  const [insertAfterWidgetId, setInsertAfterWidgetId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [descriptionValue, setDescriptionValue] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addressDraft, setAddressDraft] = useState("");
  const [addressFocused, setAddressFocused] = useState(false);
  const [browserSearchQuery, setBrowserSearchQuery] = useState("");
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [webTabs, setWebTabs] = useState<BrowserWebTab[]>(() => {
    if (typeof window === "undefined") return [];
    try { return restoreAchernusWebTabs(JSON.parse(window.localStorage.getItem(ACHERNUS_WEB_TABS_STORAGE_KEY) ?? "[]")); }
    catch { return []; }
  });
  const [selectedWebTabId, setSelectedWebTabId] = useState(() => {
    if (typeof window === "undefined") return "";
    try { return window.localStorage.getItem(ACHERNUS_WEB_SELECTED_TAB_STORAGE_KEY) ?? ""; }
    catch { return ""; }
  });
  const [webHistory, setWebHistory] = useState<BrowserHistoryEntry[]>(() => {
    if (typeof window === "undefined") return [];
    try { return restoreAchernusWebHistory(JSON.parse(window.localStorage.getItem(ACHERNUS_WEB_HISTORY_STORAGE_KEY) ?? "[]")); }
    catch { return []; }
  });
  const [webFrameKey, setWebFrameKey] = useState(0);
  const [webFrameError, setWebFrameError] = useState(false);
  const [webFrameLoading, setWebFrameLoading] = useState(false);
  const [showWebDiagnostics, setShowWebDiagnostics] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = window.localStorage.getItem("achernus.browser.pins.v1");
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  });
  const [showSavedPages, setShowSavedPages] = useState(false);
  const [browserPanel, setBrowserPanel] = useState<BrowserPanel>(null);
  const [browserSettingsSection, setBrowserSettingsSection] = useState<BrowserSettingsSection>("general");
  const [browserSettingsFilter, setBrowserSettingsFilter] = useState("");
  const [browserTheme, setBrowserTheme] = useState<BrowserTheme>(() => {
    if (typeof window === "undefined") return "obsidian";
    try {
      const stored = window.localStorage.getItem("achernus.browser.theme.v1");
      return stored === "amethyst" || stored === "tidal" || stored === "ember" ? stored : "obsidian";
    } catch {
      return "obsidian";
    }
  });
  const [tabDensity, setTabDensity] = useState<BrowserTabDensity>(() => {
    if (typeof window === "undefined") return "compact";
    try {
      return window.localStorage.getItem("achernus.browser.tab-density.v1") === "comfortable" ? "comfortable" : "compact";
    } catch {
      return "compact";
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [tabMenuTarget, setTabMenuTarget] = useState<BrowserTabMenuTarget | null>(null);
  const [tabMenuPosition, setTabMenuPosition] = useState({ top: 0, left: 0 });
  const [closedBrowserTabs, setClosedBrowserTabs] = useState<BrowserClosedTab[]>([]);
  const [browserTabIcons, setBrowserTabIcons] = useState<Record<string, string>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const parsed: unknown = JSON.parse(window.localStorage.getItem("achernus.browser.tab-icons.v1") ?? "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, string> : {};
    } catch { return {}; }
  });
  const [browserBookmarks, setBrowserBookmarks] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const parsed: unknown = JSON.parse(window.localStorage.getItem("achernus.browser.bookmarks.v1") ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && item.startsWith("https://")) : [];
    } catch { return []; }
  });
  const [showBrowserMenu, setShowBrowserMenu] = useState(false);
  const [showTabCloseButtons, setShowTabCloseButtons] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem("achernus.browser.tab-close.v1") === "always";
    } catch {
      return false;
    }
  });
  const [enabledBrowserPlugins, setEnabledBrowserPlugins] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = window.localStorage.getItem("achernus.browser.plugin-concepts.v1");
      const parsed: unknown = stored ? JSON.parse(stored) : [];
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [historyIds, setHistoryIds] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const addressInputRef = useRef<HTMLInputElement>(null);
  const browserShellRef = useRef<HTMLDivElement>(null);
  const webFrameRef = useRef<HTMLIFrameElement>(null);
  const webMetadataRequests = useRef(new Set<string>());
  const draggedWidgetId = useRef<string | null>(null);

  const loadDashboards = async (preferredId?: string) => {
    const [allRows, templateRows] = await Promise.all([dashboardService.listDashboards(), dashboardService.listWorkspaceTemplates()]);
    const rows = allRows.filter((item) => !item.isTemplate);
    setTemplates(templateRows);
    setDashboards(rows);
    const nextId = preferredId && rows.some((item) => item.id === preferredId)
      ? preferredId
      : selectedId && rows.some((item) => item.id === selectedId)
        ? selectedId
        : browserMode ? "" : rows[0]?.id ?? "";
    if (nextId !== selectedId) setSelectedId(nextId);
    if (nextId) setWidgets(await dashboardService.listWidgets(nextId));
    else setWidgets([]);
  };

  useEffect(() => {
    let active = true;
    const refreshCrm = async () => {
      try {
        const data = await crmService.load();
        if (active) setCrmWorkspaceData(data);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load CRM workspace records.");
      }
    };
    void refreshCrm();
    const unsubscribe = crmService.subscribe(() => { void refreshCrm(); });
    return () => { active = false; unsubscribe(); };
  }, [crmService]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const [allRows, templateRows] = await Promise.all([dashboardService.listDashboards(), dashboardService.listWorkspaceTemplates()]);
        if (!active) return;
        const rows = allRows.filter((item) => !item.isTemplate);
        setTemplates(templateRows);
        setDashboards(rows);
        setOpenTabIds((current) => current.filter((id) => rows.some((item) => item.id === id)));
        setPinnedIds((current) => current.filter((id) => rows.some((item) => item.id === id)));
        const currentId = selectedId && rows.some((item) => item.id === selectedId) ? selectedId : browserMode ? "" : rows[0]?.id ?? "";
        if (currentId !== selectedId) setSelectedId(currentId);
        setWidgets(currentId ? await dashboardService.listWidgets(currentId) : []);
        setError(null);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load dashboards.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void refresh();
    const unsubscribe = dashboardService.subscribe(() => { void refresh(); });
    return () => { active = false; unsubscribe(); };
  }, [dashboardService, selectedId, browserMode]);

  useEffect(() => {
    let active = true;
    if (!selectedId) { setWidgets([]); return () => { active = false; }; }
    void dashboardService.listWidgets(selectedId).then((rows) => { if (active) setWidgets(rows); }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load dashboard widgets.");
    });
    return () => { active = false; };
  }, [dashboardService, selectedId]);

  const selectedDashboard = dashboards.find((item) => item.id === selectedId) ?? null;
  const selectedPageCompany = selectedDashboard?.entityRef?.type === "crm-company"
    ? crmWorkspaceData.companies.find((item) => item.id === selectedDashboard.entityRef?.id) ?? null
    : null;
  const selectedPageProject = selectedDashboard?.entityRef?.type === "project"
    ? projects.find((item) => item.id === selectedDashboard.entityRef?.id) ?? null : null;
  useEffect(() => {
    const projectId = selectedDashboard?.pageKind === "team" && selectedDashboard.entityRef?.type === "project-team" ? selectedDashboard.entityRef.id : "";
    if (!projectId) { setTeamWorkspaceData(null); return; }
    let active = true;
    const refreshTeam = async () => {
      try { const data = await projectWorkspaceService.load(projectId); if (active) setTeamWorkspaceData(data); }
      catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "Could not load the linked project team."); }
    };
    void refreshTeam();
    const unsubscribe = projectWorkspaceService.subscribe(projectId, () => { void refreshTeam(); });
    return () => { active = false; unsubscribe(); };
  }, [selectedDashboard?.id, selectedDashboard?.pageKind, selectedDashboard?.entityRef?.id, projectWorkspaceService]);
  const navigatorGroups = useMemo(() => {
    const query = navigatorQuery.trim().toLocaleLowerCase();
    const matches = (page: Dashboard) => !query || page.name.toLocaleLowerCase().includes(query) || page.description.toLocaleLowerCase().includes(query);
    const groups = [
      { id: "company", label: "COMPANY WORKSPACES", pages: dashboards.filter((page) => page.pageKind === "company" && matches(page)) },
      { id: "project", label: "PROJECT WORKSPACES", pages: dashboards.filter((page) => page.pageKind === "project" && matches(page)) },
      { id: "person", label: "PEOPLE", pages: dashboards.filter((page) => page.pageKind === "person" && matches(page)) },
      { id: "team", label: "TEAM WORKSPACES", pages: dashboards.filter((page) => page.pageKind === "team" && matches(page)) },
      { id: "general", label: "CUSTOM PAGES", pages: dashboards.filter((page) => (!page.pageKind || page.pageKind === "general") && matches(page)) }
    ];
    return groups.filter((group) => group.pages.length > 0);
  }, [dashboards, navigatorQuery]);
  const availableWidgetCatalog = useMemo(
    () => WIDGET_CATALOG.filter((item) => isWorkspaceWidgetAvailableForPage(item.type, selectedDashboard?.pageKind ?? "general")),
    [selectedDashboard?.pageKind]
  );
  const selectedCreateEntity = newPageKind === "company"
    ? crmWorkspaceData.companies.find((item) => item.id === newPageEntityId) ?? null
    : newPageKind === "person"
      ? crmWorkspaceData.contacts.find((item) => item.id === newPageEntityId) ?? null
      : newPageKind === "project" || newPageKind === "team"
        ? projects.find((item) => item.id === newPageEntityId) ?? null : null;
  const selectedCreateEntities = newPageKind === "company"
    ? crmWorkspaceData.companies
    : newPageKind === "person"
      ? crmWorkspaceData.contacts
      : newPageKind === "project" || newPageKind === "team"
        ? projects.filter((item) => item.archivedAt === null) : [];
  const tabMenuPage = tabMenuTarget?.kind === "page" ? dashboards.find((item) => item.id === tabMenuTarget.id) ?? null : null;
  const tabMenuWeb = tabMenuTarget?.kind === "web" ? webTabs.find((item) => item.id === tabMenuTarget.id) ?? null : null;
  const tabMenuIsPinned = Boolean(tabMenuPage && pinnedIds.includes(tabMenuPage.id));
  const tabMenuIsBookmarked = Boolean(tabMenuWeb && browserBookmarks.includes(tabMenuWeb.url));
  const openTabs = openTabIds.map((id) => dashboards.find((item) => item.id === id)).filter((item): item is Dashboard => Boolean(item));
  const selectedWebTab = webTabs.find((tab) => tab.id === selectedWebTabId) ?? null;
  const selectedWebEmbed = selectedWebTab ? resolveAchernusBrowserEmbed(selectedWebTab.url) : null;
  const selectedAddress = browserPanel === "search" ? `achernus://browser/search?q=${encodeURIComponent(browserSearchQuery)}` : browserPanel ? `achernus://browser/${browserPanel}` : selectedWebTab ? selectedWebTab.url : selectedDashboard ? getAchernusWorkspaceAddressForPage(selectedDashboard) : "achernus://workspace/";
  const pageActive = Boolean(selectedDashboard && !browserPanel);
  const browserSearchResults = useMemo(() => searchAchernusWorkspace(browserSearchQuery, tasks, dashboards), [browserSearchQuery, tasks, dashboards]);
  const showSearchSuggestion = Boolean(addressFocused && addressDraft.trim() && !/^achernus:\/\//i.test(addressDraft.trim()) && !isBrowserWebAddress(addressDraft));
  const visibleBrowserSettings = useMemo(() => BROWSER_SETTINGS_NAV.filter((item) => !browserSettingsFilter.trim() || item.label.toLocaleLowerCase().includes(browserSettingsFilter.trim().toLocaleLowerCase())), [browserSettingsFilter]);
  const activeTasks = useMemo(() => tasks.filter((task) => task.archivedAt === null && !statuses.some((status) => status.id === task.status && status.isCompleted) && task.status !== "cancelled"), [tasks, statuses]);

  useEffect(() => { setAddressDraft(browserPanel || selectedId || selectedWebTabId ? selectedAddress : ""); }, [selectedAddress, selectedId, selectedWebTabId, browserPanel]);

  useEffect(() => {
    if (!browserMode || typeof window === "undefined") return;
    try {
      window.localStorage.setItem("achernus.browser.theme.v1", browserTheme);
      window.localStorage.setItem("achernus.browser.tab-density.v1", tabDensity);
      window.localStorage.setItem("achernus.browser.tab-close.v1", showTabCloseButtons ? "always" : "hover");
      window.localStorage.setItem("achernus.browser.plugin-concepts.v1", JSON.stringify(enabledBrowserPlugins));
    } catch {
      // Browser preferences remain active for this session if storage is unavailable.
    }
  }, [browserMode, browserTheme, tabDensity, showTabCloseButtons, enabledBrowserPlugins]);

  useEffect(() => {
    if (!browserMode || typeof window === "undefined") return;
    try {
      window.localStorage.setItem("achernus.browser.pins.v1", JSON.stringify(pinnedIds));
    } catch {
      // Pins remain available for this session when browser storage is unavailable.
    }
  }, [browserMode, pinnedIds]);

  useEffect(() => {
    if (!browserMode || typeof window === "undefined") return;
    try {
      window.localStorage.setItem("achernus.browser.tab-icons.v1", JSON.stringify(browserTabIcons));
      window.localStorage.setItem("achernus.browser.bookmarks.v1", JSON.stringify(browserBookmarks));
    } catch {
      // Tab icons and bookmarks remain available for this session if storage is unavailable.
    }
  }, [browserMode, browserTabIcons, browserBookmarks]);

  useEffect(() => {
    if (!browserMode || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(ACHERNUS_WEB_TABS_STORAGE_KEY, JSON.stringify(webTabs));
      window.localStorage.setItem(ACHERNUS_WEB_SELECTED_TAB_STORAGE_KEY, selectedWebTabId);
      window.localStorage.setItem(ACHERNUS_WEB_HISTORY_STORAGE_KEY, JSON.stringify(webHistory));
    } catch {
      // Session restoration and history remain active for the current session if storage is unavailable.
    }
  }, [browserMode, webTabs, selectedWebTabId, webHistory]);

  useEffect(() => {
    if (selectedWebTabId && !webTabs.some((tab) => tab.id === selectedWebTabId)) setSelectedWebTabId("");
  }, [selectedWebTabId, webTabs]);

  useEffect(() => {
    if (!browserMode) return;
    for (const tab of webTabs) {
      if ((tab.metadataStatus !== "pending" && tab.diagnostics) || webMetadataRequests.current.has(tab.id)) continue;
      webMetadataRequests.current.add(tab.id);
      void requestUrl({
        url: tab.url,
        method: "GET",
        headers: { Accept: "text/html,application/xhtml+xml" },
        throw: false
      }).then((response) => {
        const metadata = parseAchernusWebMetadata(response.text, tab.url);
        const diagnostics = diagnoseAchernusWebResponse(response.headers ?? {}, response.status, response.text, tab.url);
        const title = metadata.title || tab.title;
        const faviconUrl = metadata.faviconUrl || getAchernusFallbackFaviconUrl(tab.url);
        setWebTabs((current) => current.map((item) => item.id === tab.id
          ? { ...item, title, faviconUrl, metadataStatus: response.status >= 400 ? "unavailable" : "ready", diagnostics }
          : item));
        setWebHistory((current) => current.map((entry) => entry.url === tab.url
          ? { ...entry, title, faviconUrl }
          : entry));
      }).catch(() => {
        const diagnostics: AchernusWebDiagnostics = {
          frameStatus: "unknown",
          statusCode: 0,
          contentType: "unknown",
          detail: "Achernus could not inspect this site's response. The page may still be available in the web view.",
          checkedAt: Date.now()
        };
        setWebTabs((current) => current.map((item) => item.id === tab.id
          ? { ...item, metadataStatus: "unavailable", diagnostics }
          : item));
      }).finally(() => {
        webMetadataRequests.current.delete(tab.id);
      });
    }
  }, [browserMode, webTabs]);

  useEffect(() => {
    if (!selectedWebTabId) {
      setWebFrameLoading(false);
      return;
    }
    setWebFrameLoading(true);
    const timeoutId = window.setTimeout(() => setWebFrameLoading(false), 18000);
    return () => window.clearTimeout(timeoutId);
  }, [selectedWebTabId, webFrameKey]);

  useEffect(() => {
    if (!selectedId || historyIds.length) return;
    setHistoryIds([selectedId]);
    setHistoryIndex(0);
  }, [selectedId, historyIds.length]);

  const enterBrowserFullscreen = async () => {
    const shell = browserShellRef.current;
    if (!shell || document.fullscreenElement === shell) return;
    try {
      if (shell.requestFullscreen) await shell.requestFullscreen();
      else setError("Fullscreen mode is not available in this environment.");
    } catch {
      setError("Achernus Browser could not enter fullscreen mode.");
    }
  };

  const exitBrowserFullscreen = async () => {
    const shell = browserShellRef.current;
    if (!shell || document.fullscreenElement !== shell) return;
    try {
      await document.exitFullscreen();
    } catch {
      setError("Achernus Browser could not exit fullscreen mode.");
    }
  };

  const toggleBrowserFullscreen = async () => {
    if (document.fullscreenElement === browserShellRef.current) await exitBrowserFullscreen();
    else await enterBrowserFullscreen();
  };

  const returnToOverview = async () => {
    await exitBrowserFullscreen();
    setBrowserPanel(null);
    setShowBrowserMenu(false);
    onNavigateToOverview?.();
  };

  useEffect(() => {
    if (!browserMode) return;
    const syncFullscreen = () => setIsFullscreen(document.fullscreenElement === browserShellRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, [browserMode]);

  useEffect(() => {
    if (!browserMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l") {
        event.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
      } else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        void toggleBrowserFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [browserMode]);

  const navigateToDashboard = (id: string, addHistory = true) => {
    if (!id) return;
    if (browserMode) setOpenTabIds((current) => current.includes(id) ? current : [...current, id]);
    setSelectedId(id);
    setSelectedWebTabId("");
    setBrowserPanel(null);
    setEditingLayout(false);
    setShowCatalog(false);
    setShowCreate(false);
    setRenaming(false);
    setConfirmDelete(false);
    setError(null);
    if (addHistory) {
      const base = historyIndex >= 0 ? historyIds.slice(0, historyIndex + 1) : historyIds;
      if (base[base.length - 1] !== id) {
        const next = [...base, id].slice(-80);
        setHistoryIds(next);
        setHistoryIndex(next.length - 1);
      }
    }
  };

  const goBack = () => {
    if (selectedWebTabId) { try { webFrameRef.current?.contentWindow?.history.back(); } catch { /* Cross-origin frame history may be unavailable. */ } return; }
    if (historyIndex <= 0) return;
    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    navigateToDashboard(historyIds[nextIndex], false);
  };

  const goForward = () => {
    if (selectedWebTabId) { try { webFrameRef.current?.contentWindow?.history.forward(); } catch { /* Cross-origin frame history may be unavailable. */ } return; }
    if (historyIndex < 0 || historyIndex >= historyIds.length - 1) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    navigateToDashboard(historyIds[nextIndex], false);
  };

  const rememberClosedBrowserTabs = (closed: BrowserClosedTab[]) => {
    if (!closed.length) return;
    setClosedBrowserTabs((current) => [...current, ...closed].slice(-20));
  };

  const openTabOptions = (kind: BrowserTabMenuTarget["kind"], id: string, event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 224;
    const menuHeight = 370;
    setTabMenuPosition({
      top: Math.max(8, Math.min(rect.bottom + 3, window.innerHeight - menuHeight - 8)),
      left: Math.max(8, Math.min(rect.right + 5, window.innerWidth - menuWidth - 8))
    });
    setTabMenuTarget({ kind, id });
  };

  const reloadBrowserTab = async (target: BrowserTabMenuTarget) => {
    setTabMenuTarget(null);
    if (target.kind === "page") {
      try {
        const rows = await dashboardService.listWidgets(target.id);
        const currentDashboards = await dashboardService.listDashboards();
        setDashboards(currentDashboards);
        if (selectedId === target.id) setWidgets(rows);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not reload this page.");
      }
      return;
    }
    webMetadataRequests.current.delete(target.id);
    setWebTabs((current) => current.map((tab) => tab.id === target.id
      ? { ...tab, metadataStatus: "pending", diagnostics: undefined }
      : tab));
    if (selectedWebTabId === target.id) {
      setWebFrameError(false);
      setWebFrameLoading(true);
      setShowWebDiagnostics(false);
      setWebFrameKey((current) => current + 1);
    }
  };

  const changeBrowserTabLabel = async (target: BrowserTabMenuTarget) => {
    setTabMenuTarget(null);
    if (target.kind === "page") {
      const page = dashboards.find((item) => item.id === target.id);
      if (!page) return;
      setSelectedWebTabId("");
      setBrowserPanel(null);
      setSelectedId(page.id);
      setRenameValue(page.name);
      setDescriptionValue(page.description ?? "");
      setRenaming(true);
      setError(null);
      return;
    }
    const tab = webTabs.find((item) => item.id === target.id);
    if (!tab) return;
    const nextLabel = await promptWithModal(app, { title: "Change tab label", message: "Enter a new label for this browser tab.", defaultValue: tab.title, confirmLabel: "Save" });
    if (nextLabel === null) return;
    const normalized = nextLabel.trim().slice(0, 120);
    if (normalized) setWebTabs((current) => current.map((item) => item.id === tab.id ? { ...item, title: normalized } : item));
  };

  const changeBrowserTabIcon = async (target: BrowserTabMenuTarget) => {
    setTabMenuTarget(null);
    const key = target.kind + ":" + target.id;
    const nextIcon = await promptWithModal(app, { title: "Change tab icon", message: "Enter a short tab icon or emoji. Leave blank to reset.", defaultValue: browserTabIcons[key] ?? "", confirmLabel: "Apply" });
    if (nextIcon === null) return;
    const normalized = nextIcon.trim().slice(0, 4);
    setBrowserTabIcons((current) => {
      const next = { ...current };
      if (normalized) next[key] = normalized;
      else delete next[key];
      return next;
    });
  };

  const duplicateBrowserTab = async (target: BrowserTabMenuTarget) => {
    setTabMenuTarget(null);
    if (target.kind === "page") {
      try {
        const copy = await dashboardService.duplicateDashboard(target.id);
        await loadDashboards(copy.id);
        navigateToDashboard(copy.id);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not duplicate this page.");
      }
      return;
    }
    const source = webTabs.find((item) => item.id === target.id);
    if (!source) return;
    if (webTabs.length >= ACHERNUS_WEB_MAX_TABS) {
      setError("Achernus Browser supports up to " + ACHERNUS_WEB_MAX_TABS + " open web tabs. Close one before duplicating another.");
      return;
    }
    const copy: BrowserWebTab = { ...source, id: "web-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) };
    setWebTabs((current) => [...current, copy]);
    setSelectedWebTabId(copy.id);
    setSelectedId("");
    setBrowserPanel(null);
    setAddressDraft(copy.url);
    setWebFrameError(false);
    setWebFrameLoading(true);
    setWebFrameKey((current) => current + 1);
  };

  const toggleWebBookmark = (tab: BrowserWebTab) => {
    setBrowserBookmarks((current) => current.includes(tab.url)
      ? current.filter((url) => url !== tab.url)
      : [...current, tab.url]);
    setTabMenuTarget(null);
  };

  const copyBrowserTabLink = async (target: BrowserTabMenuTarget) => {
    setTabMenuTarget(null);
    const page = target.kind === "page" ? dashboards.find((item) => item.id === target.id) : null;
    const tab = target.kind === "web" ? webTabs.find((item) => item.id === target.id) : null;
    const address = page ? getAchernusWorkspaceAddressForPage(page) : tab?.url ?? "";
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setError(null);
    } catch {
      setError("Could not copy this tab's address.");
    }
  };

  const closeOtherBrowserTabs = (target: BrowserTabMenuTarget) => {
    if (target.kind === "page" && !openTabIds.includes(target.id)) return;
    const removedPages = openTabIds.filter((id) => !(target.kind === "page" && id === target.id));
    const removedWebTabs = webTabs.filter((tab) => !(target.kind === "web" && tab.id === target.id));
    rememberClosedBrowserTabs([
      ...removedPages.map((id) => ({ kind: "page" as const, id })),
      ...removedWebTabs.map((tab) => ({ kind: "web" as const, tab }))
    ]);
    setOpenTabIds(target.kind === "page" ? [target.id] : []);
    setWebTabs(target.kind === "web" ? webTabs.filter((tab) => tab.id === target.id) : []);
    setBrowserPanel(null);
    setShowSavedPages(false);
    setShowCreate(false);
    setTabMenuTarget(null);
    if (target.kind === "page") {
      navigateToDashboard(target.id, false);
    } else {
      const tab = webTabs.find((item) => item.id === target.id);
      if (!tab) return;
      setSelectedId("");
      setSelectedWebTabId(tab.id);
      setAddressDraft(tab.url);
      setWebFrameError(false);
      setWebFrameLoading(true);
      setWebFrameKey((current) => current + 1);
    }
  };

  const closeAllBrowserTabs = () => {
    rememberClosedBrowserTabs([
      ...openTabIds.map((id) => ({ kind: "page" as const, id })),
      ...webTabs.map((tab) => ({ kind: "web" as const, tab }))
    ]);
    setOpenTabIds([]);
    setWebTabs([]);
    setSelectedId("");
    setSelectedWebTabId("");
    setBrowserPanel(null);
    setWidgets([]);
    setAddressDraft("");
    setHistoryIds([]);
    setHistoryIndex(-1);
    setShowSavedPages(false);
    setShowCreate(false);
    setTabMenuTarget(null);
  };

  const reopenClosedBrowserTab = () => {
    const lastClosed = closedBrowserTabs[closedBrowserTabs.length - 1];
    setTabMenuTarget(null);
    if (!lastClosed) return;
    setClosedBrowserTabs((current) => current.slice(0, -1));
    if (lastClosed.kind === "page") {
      if (dashboards.some((page) => page.id === lastClosed.id)) navigateToDashboard(lastClosed.id);
      return;
    }
    setWebTabs((current) => current.some((tab) => tab.id === lastClosed.tab.id) ? current : [...current, lastClosed.tab]);
    setSelectedId("");
    setSelectedWebTabId(lastClosed.tab.id);
    setBrowserPanel(null);
    setAddressDraft(lastClosed.tab.url);
    setWebFrameError(false);
    setWebFrameLoading(true);
    setWebFrameKey((current) => current + 1);
  };

  const closeTab = (id: string) => {
    if (!openTabIds.includes(id)) return;
    rememberClosedBrowserTabs([{ kind: "page", id }]);
    setTabMenuTarget(null);
    const tabIndex = openTabIds.indexOf(id);
    const remaining = openTabIds.filter((tabId) => tabId !== id);
    setOpenTabIds(remaining);
    if (selectedId !== id) return;
    const fallbackIndex = Math.min(Math.max(tabIndex - 1, 0), remaining.length - 1);
    const fallbackId = remaining.length ? remaining[fallbackIndex] : "";
    setSelectedId(fallbackId);
    setEditingLayout(false);
    setShowCatalog(false);
    setShowSavedPages(false);
    setShowCreate(false);
    setRenaming(false);
    setConfirmDelete(false);
    setError(null);
    setHistoryIds(fallbackId ? [fallbackId] : []);
    setHistoryIndex(fallbackId ? 0 : -1);
  };

  const closeWebTab = (id: string) => {
    const closingTab = webTabs.find((tab) => tab.id === id);
    if (!closingTab) return;
    rememberClosedBrowserTabs([{ kind: "web", tab: closingTab }]);
    setTabMenuTarget(null);
    const tabIndex = webTabs.findIndex((tab) => tab.id === id);
    const remaining = webTabs.filter((tab) => tab.id !== id);
    setWebTabs(remaining);
    if (selectedWebTabId !== id) return;
    const fallbackWebTab = remaining[tabIndex] ?? remaining[tabIndex - 1] ?? null;
    if (fallbackWebTab) {
      setSelectedWebTabId(fallbackWebTab.id);
      setAddressDraft(fallbackWebTab.url);
      setWebFrameError(false);
      setWebFrameKey((current) => current + 1);
      return;
    }
    setSelectedWebTabId("");
    const fallbackInternalId = openTabIds[openTabIds.length - 1] ?? "";
    if (fallbackInternalId) {
      navigateToDashboard(fallbackInternalId, false);
      return;
    }
    setSelectedId("");
    setWidgets([]);
    setAddressDraft("");
    setHistoryIds([]);
    setHistoryIndex(-1);
  };

  const openWebAddress = (value: string, knownMetadata?: Pick<BrowserHistoryEntry, "title" | "faviconUrl">) => {
    const result = normalizeAchernusWebUrl(value);
    if (result.status !== "ok") {
      setError(result.status === "unsupported-protocol"
        ? "Only secure HTTPS links are supported in this first version."
        : "Enter a valid HTTPS web address, such as https://en.wikipedia.org/.");
      setAddressDraft(value);
      return;
    }
    const existing = webTabs.find((tab) => tab.url === result.url);
    if (!existing && webTabs.length >= ACHERNUS_WEB_MAX_TABS) {
      setError(`Achernus Browser supports up to ${ACHERNUS_WEB_MAX_TABS} open web tabs. Close one before opening another.`);
      return;
    }
    const nextTab: BrowserWebTab = existing ?? {
      id: `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      url: result.url,
      title: knownMetadata?.title || result.host,
      faviconUrl: knownMetadata?.faviconUrl || getAchernusFallbackFaviconUrl(result.url),
      metadataStatus: knownMetadata ? "ready" : "pending"
    };
    if (!existing) setWebTabs((current) => [...current, nextTab]);
    else if (existing.metadataStatus === "unavailable") {
      webMetadataRequests.current.delete(existing.id);
      setWebTabs((current) => current.map((tab) => tab.id === existing.id ? { ...tab, metadataStatus: "pending" } : tab));
    }
    setWebHistory((current) => addAchernusWebHistory(current, nextTab, Date.now()));
    setSelectedWebTabId(nextTab.id);
    setWebFrameLoading(true);
    setShowWebDiagnostics(false);
    setSelectedId("");
    setWidgets([]);
    setBrowserPanel(null);
    setShowSavedPages(false);
    setShowCreate(false);
    setShowCatalog(false);
    setEditingLayout(false);
    setRenaming(false);
    setConfirmDelete(false);
    setError(null);
    setAddressDraft(result.url);
    setWebFrameError(false);
    setWebFrameLoading(true);
    setShowWebDiagnostics(false);
    setWebFrameKey((current) => current + 1);
    setHistoryIds([]);
    setHistoryIndex(-1);
  };

  const recheckWebDiagnostics = (tab: BrowserWebTab) => {
    webMetadataRequests.current.delete(tab.id);
    setWebTabs((current) => current.map((item) => item.id === tab.id
      ? { ...item, metadataStatus: "pending", diagnostics: undefined }
      : item));
  };

  const togglePin = (id: string) => {
    if (!id) return;
    setPinnedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const openAchernusSearch = (query: string) => {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) return;
    setBrowserSearchQuery(normalizedQuery);
    setBrowserPanel("search");
    setSelectedWebTabId("");
    setSelectedId("");
    setWidgets([]);
    setAddressDraft(`achernus://browser/search?q=${encodeURIComponent(normalizedQuery)}`);
    setAddressFocused(false);
    setShowBrowserMenu(false);
    setShowSavedPages(false);
    setShowCreate(false);
    setShowCatalog(false);
    setEditingLayout(false);
    setRenaming(false);
    setConfirmDelete(false);
    setShowWebDiagnostics(false);
    setWebFrameError(false);
    setWebFrameLoading(false);
    setError(null);
    setHistoryIds([]);
    setHistoryIndex(-1);
  };

  const openBrowserPanel = (panel: Exclude<BrowserPanel, null>) => {
    if (panel === "settings") { setBrowserSettingsSection("general"); setBrowserSettingsFilter(""); }
    setShowBrowserMenu(false);
    setSelectedWebTabId("");
    setBrowserPanel(panel);
    setShowSavedPages(false);
    setShowCreate(false);
    setShowCatalog(false);
    setEditingLayout(false);
    setRenaming(false);
    setConfirmDelete(false);
    setError(null);
  };

  const selectBrowserTheme = (theme: BrowserTheme) => {
    setBrowserTheme(theme);
    try {
      window.localStorage.setItem("achernus.browser.theme.v1", theme);
    } catch {
      // The selected theme still applies to this session when storage is unavailable.
    }
  };

  const toggleBrowserPlugin = (id: string) => {
    setEnabledBrowserPlugins((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const submitAddress = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const rawAddress = addressDraft.trim();
    if (!rawAddress) {
      setError("Enter a search term, paste an HTTPS link or open an internal Achernus page.");
      return;
    }

    const searchRoute = rawAddress.match(/^achernus:\/\/browser\/search(?:\?q=(.*))?$/i);
    if (searchRoute) {
      let query = "";
      try { query = decodeURIComponent(searchRoute[1] ?? ""); }
      catch { setError("That Achernus Search address is malformed."); return; }
      openAchernusSearch(query);
      return;
    }

    const browserRoute = rawAddress.toLowerCase().replace(/\/$/, "");
    if (browserRoute === "achernus://browser/settings" || browserRoute === "achernus://browser/plugins" || browserRoute === "achernus://browser/history") {
      openBrowserPanel(browserRoute.endsWith("/settings") ? "settings" : browserRoute.endsWith("/plugins") ? "plugins" : "history");
      return;
    }

    const isInternalRoute = /^achernus:\/\//i.test(rawAddress);
    if (isBrowserWebAddress(rawAddress)) {
      openWebAddress(rawAddress);
      return;
    }

    const internalAddress = isInternalRoute ? rawAddress : `achernus://workspace/${rawAddress}`;
    const resolution = resolveAchernusPageAddress(internalAddress, dashboards);
    if (resolution.status === "found") {
      navigateToDashboard(resolution.pageId);
      return;
    }
    if (!isInternalRoute && resolution.status === "not-found") {
      openAchernusSearch(rawAddress);
      return;
    }
    const messages = {
      empty: "Enter an internal page address or paste an HTTPS link.",
      external: "Paste a secure HTTPS address to open an external web page.",
      invalid: "That is not a valid Achernus internal address.",
      "not-found": "No internal page matches that address.",
      ambiguous: "More than one page uses that route. Rename one of the pages to make its address unique."
    } as const;
    setError(messages[resolution.status]);
    setAddressDraft(selectedAddress);
  };

  const run = async (operation: () => Promise<unknown>, preferredId?: string) => {
    try {
      setError(null);
      await operation();
      await loadDashboards(preferredId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The dashboard operation failed.");
    }
  };

  const createDashboard = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      let dashboard: Dashboard;
      if (browserMode) {
        if (newPageKind !== "general" && !selectedCreateEntity) {
          const sourceName = newPageKind === "company" ? "CRM company" : newPageKind === "person" ? "CRM contact" : "project";
          setError(`Choose an existing ${sourceName} for this workspace.`); return;
        }
        const suffix = newPageKind === "team" ? " Team" : " Workspace";
        const defaultName = selectedCreateEntity ? `${selectedCreateEntity.name}${suffix}` : "";
        const name = newDashboardName.trim() || defaultName;
        if (!name) { setError("Give this workspace a name."); return; }
        const entityRef: WorkspaceEntityReference | null = newPageKind === "company"
          ? { type: "crm-company", id: selectedCreateEntity!.id }
          : newPageKind === "project"
            ? { type: "project", id: selectedCreateEntity!.id }
            : newPageKind === "team"
              ? { type: "project-team", id: selectedCreateEntity!.id }
              : newPageKind === "person"
                ? { type: "crm-contact", id: selectedCreateEntity!.id } : null;
        dashboard = await dashboardService.createWorkspacePage(name, newDashboardDescription, { pageKind: newPageKind, entityRef });
      } else {
        if (!newDashboardName.trim()) return;
        dashboard = await dashboardService.createDashboard(newDashboardName, newDashboardDescription);
      }
      setNewDashboardName(""); setNewDashboardDescription(""); setNewPageKind("general"); setNewPageEntityId(""); setShowCreate(false);
      await loadDashboards(dashboard.id);
      navigateToDashboard(dashboard.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create dashboard."); }
  };

  const saveRename = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedDashboard || !renameValue.trim()) return;
    await run(() => dashboardService.updateDashboard(selectedDashboard.id, { name: renameValue, description: descriptionValue }), selectedDashboard.id);
    setRenaming(false);
  };

  const addWidget = async (type: DashboardWidgetType, afterId?: string | null) => {
    if (!selectedId) return;
    await run(() => dashboardService.createWidget(selectedId, type, true, afterId), selectedId);
    setShowCatalog(false);
    setInsertAfterWidgetId(null);
  };

  const updateWidget = async (widget: DashboardWidget, patch: Record<string, unknown>) => {
    await run(() => dashboardService.updateWidget(widget.id, patch), selectedId);
  };
  const updateLayoutMode = (layoutMode: WorkspaceLayoutMode) => {
    if (!selectedDashboard) return;
    void run(() => dashboardService.updateDashboard(selectedDashboard.id, { layoutMode }), selectedDashboard.id);
  };

  const saveCurrentAsTemplate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedDashboard || !templateName.trim()) return;
    try {
      await dashboardService.createWorkspaceTemplate(selectedDashboard.id, templateName);
      setTemplateName("");
      setShowTemplateSave(false);
      await loadDashboards(selectedDashboard.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this workspace template."); }
  };

  const applySelectedTemplate = async () => {
    if (!templateToApplyId || !selectedDashboard) return;
    try {
      await dashboardService.applyWorkspaceTemplate(templateToApplyId, selectedDashboard.id);
      setTemplateToApplyId(null);
      setShowTemplateLibrary(false);
      await loadDashboards(selectedDashboard.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not apply this workspace template."); }
  };

  const removeSavedTemplate = async (templateId: string) => {
    try {
      await dashboardService.deleteWorkspaceTemplate(templateId);
      setTemplates(await dashboardService.listWorkspaceTemplates());
      if (templateToApplyId === templateId) setTemplateToApplyId(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete this template."); }
  };

  const moveWidget = async (widgetId: string, direction: -1 | 1) => {
    const current = widgets.slice().sort((a, b) => a.order - b.order);
    const index = current.findIndex((item) => item.id === widgetId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= current.length || !selectedId) return;
    [current[index], current[target]] = [current[target], current[index]];
    await run(() => dashboardService.reorderWidgets(selectedId, current.map((item) => item.id)), selectedId);
  };

  const dropWidget = async (targetId: string) => {
    const draggedId = draggedWidgetId.current;
    draggedWidgetId.current = null;
    if (!draggedId || draggedId === targetId || !selectedId) return;
    const ordered = widgets.slice().sort((a, b) => a.order - b.order);
    const from = ordered.findIndex((item) => item.id === draggedId);
    const to = ordered.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0) return;
    const [item] = ordered.splice(from, 1);
    ordered.splice(to, 0, item);
    await run(() => dashboardService.reorderWidgets(selectedId, ordered.map((widget) => widget.id)), selectedId);
  };

  const moveWidgetIntoColumn = async (sourceWidgetId: string, targetWidgetId: string, columnId: string) => {
    if (!selectedId || sourceWidgetId === targetWidgetId) return;
    await run(() => dashboardService.moveWidgetIntoColumn(sourceWidgetId, targetWidgetId, columnId), selectedId);
  };

  const duplicateCurrent = async () => {
    if (!selectedDashboard) return;
    try {
      const copy = await dashboardService.duplicateDashboard(selectedDashboard.id);
      await loadDashboards(copy.id);
      navigateToDashboard(copy.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not duplicate dashboard."); }
  };

  const deleteCurrent = async () => {
    if (!selectedDashboard) return;
    try {
      const oldId = selectedDashboard.id;
      await dashboardService.deleteDashboard(oldId);
      const rows = (await dashboardService.listDashboards()).filter((item) => !item.isTemplate);
      setDashboards(rows);
      if (browserMode) {
        const tabIndex = openTabIds.indexOf(oldId);
        const remaining = openTabIds.filter((id) => id !== oldId && rows.some((item) => item.id === id));
        setOpenTabIds(remaining);
        setPinnedIds((current) => current.filter((id) => id !== oldId));
        const fallbackIndex = Math.min(Math.max(tabIndex - 1, 0), remaining.length - 1);
        const fallbackId = remaining.length ? remaining[fallbackIndex] : "";
        setSelectedId(fallbackId);
        setWidgets(fallbackId ? await dashboardService.listWidgets(fallbackId) : []);
        setHistoryIds(fallbackId ? [fallbackId] : []);
        setHistoryIndex(fallbackId ? 0 : -1);
      } else {
        const fallback = rows[0] ?? null;
        if (fallback) {
          setSelectedId(fallback.id);
          setWidgets(await dashboardService.listWidgets(fallback.id));
          setHistoryIds([fallback.id]);
          setHistoryIndex(0);
        } else {
          setSelectedId("");
          setWidgets([]);
          setHistoryIds([]);
          setHistoryIndex(-1);
        }
      }
      setConfirmDelete(false);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete this page.");
    }
  };

  return browserMode ? (
    <div ref={browserShellRef} className={sidebarCollapsed ? "tw-browser-shell is-sidebar-collapsed" : "tw-browser-shell"} data-browser-theme={browserTheme} data-tab-density={tabDensity} data-tab-menu-behavior={showTabCloseButtons ? "always" : "hover"} data-page-active={pageActive ? "true" : "false"}>
      <header className="tw-browser-toolbar" aria-label="Browser navigation">
        <button type="button" className="tw-browser-sidebar-toggle" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!sidebarCollapsed} title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}>◧</button>
        <div className="tw-browser-navigation">
          <button type="button" onClick={goBack} disabled={!selectedWebTab && historyIndex <= 0} title="Back" aria-label="Back">‹</button>
          <button type="button" onClick={goForward} disabled={!selectedWebTab && (historyIndex < 0 || historyIndex >= historyIds.length - 1)} title="Forward" aria-label="Forward">›</button>
          <button type="button" onClick={() => { setAddressDraft(selectedAddress); setError(null); if (selectedWebTab) { setWebFrameError(false); setWebFrameLoading(true); setWebFrameKey((current) => current + 1); } else if (selectedId) void loadDashboards(selectedId); }} disabled={!selectedId && !selectedWebTab} title="Refresh page" aria-label="Refresh page">↻</button>
        </div>
        <div className="tw-browser-toolbar-tools">
          <button type="button" onClick={() => setShowWebDiagnostics((value) => !value)} disabled={!selectedWebTab || Boolean(selectedWebEmbed)} className={showWebDiagnostics ? "is-active" : ""} title="Site compatibility information" aria-label="Site compatibility information">&lt;/&gt;</button>
        </div>
        <div className="tw-browser-address-wrap">
          <form className="tw-browser-address" onSubmit={submitAddress}>
            <span className="tw-browser-address-lock" aria-hidden="true">⌕</span>
            <input ref={addressInputRef} value={getBrowserAddressDisplay(addressDraft)} onChange={(event) => { setAddressDraft(event.target.value); setError(null); }} onFocus={(event) => { event.currentTarget.select(); setAddressFocused(true); }} onBlur={() => setAddressFocused(false)} spellCheck={false} maxLength={2048} placeholder="Search or enter a web address" aria-label="Search or enter a web address"/>
          </form>
          {showSearchSuggestion && <div className="tw-browser-search-suggestions" role="listbox" aria-label="Achernus suggestions">
            <button type="button" role="option" aria-selected="false" onMouseDown={(event) => event.preventDefault()} onClick={() => openAchernusSearch(addressDraft.trim())}>
              <span className="tw-browser-search-suggestion-icon">⌕</span>
              <span className="tw-browser-search-suggestion-copy"><strong>{addressDraft.trim()}</strong><small>— Search with <b>Achernus</b></small></span>
            </button>
          </div>}
        </div>
        <div className="tw-browser-toolbar-actions">
          {selectedWebTab && <button type="button" onClick={() => window.open(selectedWebTab.url, "_blank", "noopener,noreferrer")} title="Open outside Achernus" aria-label="Open outside Achernus">↗</button>}
          {pageActive && <>
            <button type="button" className={selectedDashboard && pinnedIds.includes(selectedDashboard.id) ? "is-pinned" : ""} onClick={() => selectedDashboard && togglePin(selectedDashboard.id)} title={selectedDashboard && pinnedIds.includes(selectedDashboard.id) ? "Unpin page" : "Pin page"} aria-label={selectedDashboard && pinnedIds.includes(selectedDashboard.id) ? "Unpin page" : "Pin page"}>{selectedDashboard && pinnedIds.includes(selectedDashboard.id) ? "★" : "☆"}</button>
            <button type="button" onClick={() => void duplicateCurrent()} title="Duplicate page" aria-label="Duplicate page">▣</button>
            <button type="button" onClick={() => { setTemplateName(`${selectedDashboard?.name ?? "Workspace"} template`); setShowTemplateSave((value) => !value); }} title="Save as reusable template" aria-label="Save as reusable template">◇+</button>
            <button type="button" className={showTemplateLibrary ? "is-active" : ""} onClick={() => setShowTemplateLibrary((value) => !value)} title="Template library" aria-label="Template library">▤</button>
            <button type="button" onClick={() => { setRenameValue(selectedDashboard?.name ?? ""); setDescriptionValue(selectedDashboard?.description ?? ""); setRenaming((value) => !value); }} title="Page settings" aria-label="Page settings">Aa</button>
            <button type="button" className="is-primary" onClick={() => { setShowCatalog((value) => !value); setEditingLayout(true); }}>＋ Block</button>
            <button type="button" className={editingLayout ? "is-active" : ""} onClick={() => { setEditingLayout((value) => !value); setShowCatalog(false); }}>{editingLayout ? "✓ Done" : "Edit"}</button>
            <button type="button" className="is-danger" onClick={() => setConfirmDelete((value) => !value)} disabled={dashboards.length <= 1} title="Delete page" aria-label="Delete page">×</button>
          </>}
          <div className="tw-browser-toolbar-menu">
            <button type="button" onClick={() => setShowBrowserMenu((value) => !value)} aria-expanded={showBrowserMenu} aria-label="Browser menu" title="Browser menu">⋯</button>
            {showBrowserMenu && <div className="tw-browser-menu-panel" role="menu">
              <button type="button" role="menuitem" onClick={() => openBrowserPanel("history")}>Browsing history</button>
              <button type="button" role="menuitem" onClick={() => openBrowserPanel("plugins")}>Plugin concepts</button>
              <button type="button" role="menuitem" onClick={() => openBrowserPanel("settings")}>Browser settings</button>
              <button type="button" role="menuitem" onClick={() => { setShowTabCloseButtons((value) => !value); setShowBrowserMenu(false); }}>Tab options: {showTabCloseButtons ? "Always" : "On hover"}</button>
            </div>}
          </div>
        </div>
        <div className="tw-browser-window-controls" role="group" aria-label="Browser window controls">
          <button type="button" className="tw-browser-window-control is-minimize" onClick={() => void exitBrowserFullscreen()} disabled={!isFullscreen} title="Exit fullscreen" aria-label="Exit fullscreen">−</button>
          <button type="button" className="tw-browser-window-control is-maximize" onClick={() => void enterBrowserFullscreen()} disabled={isFullscreen} title={isFullscreen ? "Already fullscreen" : "Enter fullscreen"} aria-label={isFullscreen ? "Fullscreen active" : "Enter fullscreen"}>□</button>
          <button type="button" className="tw-browser-window-control is-close" onClick={() => { void returnToOverview(); }} title="Go to Overview" aria-label="Go to Overview">×</button>
        </div>
      </header>
      <aside className="tw-browser-rail">
        
        <div className="tw-browser-rail-brand">
          <span className="tw-browser-mark">▤</span>
          <div><strong>Achernus</strong><small>LOCAL WORKSPACE</small></div>
        </div>
        {(pinnedIds.length > 0 || browserBookmarks.length > 0) && <section className="tw-browser-pin-area" aria-label="Pinned pages">
          <div className="tw-browser-rail-heading"><span>PINS</span></div>
          <div className="tw-browser-pins">
            {dashboards.filter((dashboard) => pinnedIds.includes(dashboard.id)).map((dashboard) => <button type="button" key={dashboard.id} className={!browserPanel && selectedId === dashboard.id ? "is-active" : ""} onClick={() => navigateToDashboard(dashboard.id)} title={dashboard.name} aria-label={"Open pinned page " + dashboard.name}><span>{dashboard.name.trim().slice(0, 1).toUpperCase()}</span></button>)}
            {browserBookmarks.map((url) => {
              const openTab = webTabs.find((tab) => tab.url === url);
              const historyEntry = webHistory.find((entry) => entry.url === url);
              const title = openTab?.title || historyEntry?.title || url;
              const faviconUrl = openTab?.faviconUrl || historyEntry?.faviconUrl || "";
              return <button type="button" key={url} className={selectedWebTab?.url === url && !browserPanel ? "is-active" : ""} onClick={() => openWebAddress(url, { title, faviconUrl })} title={title} aria-label={"Open bookmarked tab " + title}><span className="tw-browser-bookmark-favicon-wrap">{faviconUrl ? <img className="tw-browser-bookmark-favicon" src={faviconUrl} alt="" onError={(event) => { event.currentTarget.classList.add("is-favicon-hidden"); event.currentTarget.parentElement?.classList.add("is-favicon-failed"); }}/> : "↗"}</span></button>;
            })}
          </div>
        </section>}
        <button type="button" className="tw-browser-new-tab" onClick={() => { setShowSavedPages((value) => !value); setShowCreate(false); setNavigatorQuery(""); }} aria-expanded={showSavedPages}><span>＋</span> Workspace Navigator</button>
        {showSavedPages && <section className="tw-browser-page-library" aria-label="Saved pages">
          <div className="tw-browser-library-heading">WORKSPACE NAVIGATOR <span>{dashboards.length}</span></div>
          <label className="tw-browser-navigator-search"><span>⌕</span><input value={navigatorQuery} onChange={(event) => setNavigatorQuery(event.target.value)} placeholder="Find a workspace..." aria-label="Find a workspace"/></label>
          <div className="tw-browser-navigator-groups">
            {navigatorGroups.map((group) => <section key={group.id} className="tw-browser-navigator-group">
              <div className="tw-browser-navigator-group-title">{group.label}<span>{group.pages.length}</span></div>
              {group.pages.map((dashboard) => <div key={dashboard.id} className="tw-browser-library-row">
                <button type="button" className="tw-browser-library-open" onClick={() => { navigateToDashboard(dashboard.id); setShowSavedPages(false); }}>
                  <span className="tw-browser-page-type-icon">{dashboard.pageKind === "company" ? "◈" : dashboard.pageKind === "project" ? "▦" : dashboard.pageKind === "team" ? "♙" : dashboard.pageKind === "person" ? "◎" : "◇"}</span>
                  <span><strong>{dashboard.name}</strong><small>{dashboard.pageKind ? dashboard.pageKind.toUpperCase() : "GENERAL"} · {getAchernusWorkspaceAddressForPage(dashboard).replace("achernus://workspace/", "")}</small></span>
                </button>
                <button type="button" className={pinnedIds.includes(dashboard.id) ? "tw-browser-library-pin is-pinned" : "tw-browser-library-pin"} onClick={() => togglePin(dashboard.id)} title={pinnedIds.includes(dashboard.id) ? "Unpin page" : "Pin page"} aria-label={pinnedIds.includes(dashboard.id) ? "Unpin " + dashboard.name : "Pin " + dashboard.name}>{pinnedIds.includes(dashboard.id) ? "★" : "☆"}</button>
              </div>)}
            </section>)}
            {!navigatorGroups.length && <p className="tw-browser-library-empty">{dashboards.length ? "No workspace matches that search." : "No workspaces yet. Create your first one below."}</p>}
          </div>
          <button type="button" className="tw-browser-create-page" onClick={() => { setShowCreate(true); setShowSavedPages(false); setNewDashboardName(""); setNewDashboardDescription(""); setNewPageKind("general"); setNewPageEntityId(""); setError(null); }}>＋ Create workspace</button>
        </section>}
        <div className="tw-browser-tabs-heading"><span>TABS</span><small>{openTabs.length + webTabs.length || ""}</small></div>
        <nav className="tw-browser-tabs" aria-label="Open tabs">
          {openTabs.map((dashboard) => <div key={dashboard.id} className={!browserPanel && !selectedWebTab && selectedId === dashboard.id ? "tw-browser-tab is-active" : "tw-browser-tab"}>
            <button type="button" className="tw-browser-tab-open" aria-current={!browserPanel && !selectedWebTab && selectedId === dashboard.id ? "page" : undefined} onClick={() => navigateToDashboard(dashboard.id)} title={getAchernusWorkspaceAddressForPage(dashboard)}>
              <span className="tw-browser-tab-icon">{browserTabIcons["page:" + dashboard.id] || "◇"}</span><span className="tw-browser-tab-copy"><strong>{dashboard.name}</strong></span>
            </button>
            <button type="button" className="tw-browser-tab-menu-trigger" onClick={(event) => openTabOptions("page", dashboard.id, event)} title={"Tab options for " + dashboard.name} aria-label={"Tab options for " + dashboard.name} aria-haspopup="menu" aria-expanded={tabMenuTarget?.kind === "page" && tabMenuTarget.id === dashboard.id}>⋯</button>
          </div>)}
          {webTabs.map((tab) => <div key={tab.id} className={selectedWebTabId === tab.id && !browserPanel ? "tw-browser-tab is-active" : "tw-browser-tab"}>
            <button type="button" className="tw-browser-tab-open" aria-current={selectedWebTabId === tab.id && !browserPanel ? "page" : undefined} onClick={() => { setSelectedWebTabId(tab.id); setSelectedId(""); setBrowserPanel(null); setAddressDraft(tab.url); setWebFrameError(false); setWebFrameLoading(true); setShowWebDiagnostics(false); setWebFrameKey((current) => current + 1); }} title={tab.url}>
              <span className="tw-browser-tab-icon" data-favicon-failed="false">{browserTabIcons["web:" + tab.id] || (tab.faviconUrl && <img className="tw-browser-web-favicon" src={tab.faviconUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.classList.add("is-favicon-hidden"); event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>)}</span>
              <span className="tw-browser-tab-copy"><strong>{tab.title}</strong></span>
            </button>
            <button type="button" className="tw-browser-tab-menu-trigger" onClick={(event) => openTabOptions("web", tab.id, event)} title={"Tab options for " + tab.title} aria-label={"Tab options for " + tab.title} aria-haspopup="menu" aria-expanded={tabMenuTarget?.kind === "web" && tabMenuTarget.id === tab.id}>⋯</button>
          </div>)}
        </nav>
        {tabMenuTarget && (
          <div className="tw-browser-tab-menu-backdrop" onMouseDown={() => setTabMenuTarget(null)}>
            <div className="tw-browser-tab-menu" role="menu" aria-label="Tab options" style={{ top: tabMenuPosition.top, left: tabMenuPosition.left }} onMouseDown={(event) => event.stopPropagation()}>
              <button type="button" role="menuitem" onClick={() => { setTabMenuTarget(null); setShowSavedPages(true); setShowCreate(false); }}>New Tab Below</button>
              <button type="button" role="menuitem" onClick={() => { if (tabMenuTarget) void reloadBrowserTab(tabMenuTarget); }}>Reload Tab</button>
              <div className="tw-browser-tab-menu-separator"/>
              <button type="button" role="menuitem" onClick={() => { if (tabMenuTarget) void changeBrowserTabLabel(tabMenuTarget); }}>Change Label…</button>
              <button type="button" role="menuitem" onClick={() => { if (tabMenuTarget) void changeBrowserTabIcon(tabMenuTarget); }}>Change Icon…</button>
              {tabMenuPage && <button type="button" role="menuitem" onClick={() => { togglePin(tabMenuPage.id); setTabMenuTarget(null); }}>{tabMenuIsPinned ? "Unpin Tab" : "Pin Tab"}</button>}
              {tabMenuWeb && <button type="button" role="menuitem" onClick={() => toggleWebBookmark(tabMenuWeb)}>{tabMenuIsBookmarked ? "Remove Bookmark" : "Bookmark Tab…"}</button>}
              <button type="button" role="menuitem" onClick={() => { if (tabMenuTarget) void duplicateBrowserTab(tabMenuTarget); }}>Duplicate Tab</button>
              <button type="button" role="menuitem" onClick={() => { if (tabMenuTarget) void copyBrowserTabLink(tabMenuTarget); }}>Copy Link</button>
              <div className="tw-browser-tab-menu-separator"/>
              <button type="button" role="menuitem" onClick={() => { if (tabMenuTarget) closeOtherBrowserTabs(tabMenuTarget); }}>Close Other Tabs</button>
              <button type="button" role="menuitem" onClick={closeAllBrowserTabs}>Close All Tabs</button>
              <button type="button" role="menuitem" disabled={closedBrowserTabs.length === 0} onClick={reopenClosedBrowserTab}>Reopen Closed Tab</button>
              <div className="tw-browser-tab-menu-separator"/>
              <button type="button" role="menuitem" className="is-danger" onClick={() => {
                if (!tabMenuTarget) return;
                const target = tabMenuTarget;
                setTabMenuTarget(null);
                if (target.kind === "page") closeTab(target.id);
                else closeWebTab(target.id);
              }}>Close Tab</button>
            </div>
          </div>
        )}
        {showCreate && <form className="tw-browser-create-form tw-browser-workspace-create" onSubmit={(event) => { void createDashboard(event); }}>
          <div className="tw-browser-create-kicker">NEW ACHERNUS WORKSPACE</div>
          <label>Workspace type<select value={newPageKind} onChange={(event) => { setNewPageKind(event.target.value as WorkspacePageKind); setNewPageEntityId(""); }} aria-label="Workspace type">
            <option value="general">Custom page</option>
            <option value="company">Company Workspace</option>
            <option value="project">Project Workspace</option>
            <option value="team">Team Workspace</option>
            <option value="person">Person Workspace</option>
          </select></label>
          {newPageKind !== "general" && <label>Link to existing {newPageKind === "company" ? "company" : newPageKind === "person" ? "CRM contact" : newPageKind === "team" ? "project team" : "project"}
            <select value={newPageEntityId} onChange={(event) => {
              setNewPageEntityId(event.target.value);
              if (!newDashboardName.trim()) {
                const candidate = selectedCreateEntities.find((item) => item.id === event.target.value);
                if (candidate) setNewDashboardName(`${candidate.name}${newPageKind === "team" ? " Team" : " Workspace"}`);
              }
            }} aria-label={newPageKind === "company" ? "Select CRM company" : newPageKind === "person" ? "Select CRM contact" : "Select project"} required>
              <option value="">{newPageKind === "company" ? "Select a CRM company…" : newPageKind === "person" ? "Select a CRM contact…" : "Select a project…"}</option>
              {selectedCreateEntities.map((entity) => <option key={entity.id} value={entity.id}>{entity.name}</option>)}
            </select>
            {!selectedCreateEntities.length && <small className="tw-browser-create-hint">
              {newPageKind === "company" || newPageKind === "person" ? "Create a record in CRM first." : "Create a project first."}
              {(newPageKind === "company" || newPageKind === "person") && onNavigateToCrm && <button type="button" onClick={onNavigateToCrm}>Open CRM</button>}
            </small>}
          </label>}
          <label>Workspace name<input value={newDashboardName} onChange={(event) => setNewDashboardName(event.target.value)} placeholder={selectedCreateEntity ? `${selectedCreateEntity.name}${newPageKind === "team" ? " Team" : " Workspace"}` : "Workspace name..."} maxLength={80} autoFocus aria-label="New workspace name"/></label>
          <label>Description<textarea value={newDashboardDescription} onChange={(event) => setNewDashboardDescription(event.target.value)} placeholder="Describe what this workspace is for..." rows={2} maxLength={240} aria-label="Workspace description"/></label>
          <div className="tw-browser-create-actions"><button type="submit" disabled={newPageKind !== "general" && !selectedCreateEntity || newPageKind === "general" && !newDashboardName.trim()}>Create workspace</button><button type="button" onClick={() => setShowCreate(false)}>Cancel</button></div>
        </form>}
        <div className="tw-browser-utility-nav" aria-label="Browser tools">
          <button type="button" className={browserPanel === "history" ? "is-active" : ""} onClick={() => openBrowserPanel("history")} aria-current={browserPanel === "history" ? "page" : undefined}><span>◷</span> History <small>{webHistory.length}</small></button>
          <button type="button" className={browserPanel === "plugins" ? "is-active" : ""} onClick={() => openBrowserPanel("plugins")} aria-current={browserPanel === "plugins" ? "page" : undefined}><span>◇</span> Plugins <small>LAB</small></button>
          <button type="button" className={browserPanel === "settings" ? "is-active" : ""} onClick={() => openBrowserPanel("settings")} aria-current={browserPanel === "settings" ? "page" : undefined}><span>⚙</span> Settings</button>
        </div>
        <div className="tw-browser-rail-footer"><span><i/> LOCAL PAGE STORAGE</span><strong>{dashboards.length} SAVED</strong></div>
      </aside>

      <main className="tw-browser-main">

        <div className={browserPanel === "settings" ? "tw-browser-viewport is-settings-view" : selectedWebTab && !browserPanel ? "tw-browser-viewport is-web-view" : selectedDashboard || browserPanel ? "tw-browser-viewport" : "tw-browser-viewport is-empty"}>
          {error && <div className="tw-error" role="alert">{error}<button type="button" className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}
          {selectedWebTab && !browserPanel && <section className="tw-browser-web-view" aria-label="External web page">
            <div className="tw-browser-web-meta">
              <span><i/> {selectedWebEmbed?.provider === "youtube" ? "YOUTUBE PLAYER" : selectedWebEmbed?.provider === "x" ? "X EMBED" : "SECURE WEB VIEW"}</span>
              <span className="tw-browser-web-meta-favicon" data-favicon-failed="false">{selectedWebTab.faviconUrl && <img src={selectedWebTab.faviconUrl} alt="" onError={(event) => { event.currentTarget.classList.add("is-favicon-hidden"); event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>}</span>
              <strong title={selectedWebTab.url}>{selectedWebTab.title}</strong>
              {!selectedWebEmbed && <span className="tw-browser-web-meta-site-label">WEB PAGE</span>}
              <button type="button" onClick={() => window.open(selectedWebTab.url, "_blank", "noopener,noreferrer")}>Open outside ↗</button>
            </div>
            {!selectedWebEmbed && showWebDiagnostics && <section className="tw-browser-site-diagnostics" aria-label="Site compatibility report">
              <div className="tw-browser-site-diagnostics-main">
                <span className={"tw-browser-site-diagnostics-indicator is-" + (selectedWebTab.diagnostics?.frameStatus ?? "checking")}/>
                <div className="tw-browser-site-diagnostics-copy">
                  <strong>{selectedWebTab.diagnostics?.frameStatus === "blocked" ? "Embedding blocked by site"
                    : selectedWebTab.diagnostics?.frameStatus === "restricted" ? "Embedding has an origin restriction"
                    : selectedWebTab.diagnostics?.frameStatus === "allowed" ? "No frame restriction declared"
                    : selectedWebTab.diagnostics?.frameStatus === "http-error" ? "Website returned an HTTP error"
                    : selectedWebTab.diagnostics?.frameStatus === "non-html" ? "The address did not return HTML"
                    : "Embedding policy not confirmed"}</strong>
                  <p>{selectedWebTab.diagnostics?.detail ?? "Checking the website response headers…"}</p>
                </div>
                <button type="button" onClick={() => recheckWebDiagnostics(selectedWebTab)} disabled={selectedWebTab.metadataStatus === "pending"}>Check again</button>
              </div>
              <div className="tw-browser-site-diagnostics-meta">
                <span>HTTP <strong>{selectedWebTab.diagnostics?.statusCode || "—"}</strong></span>
                <span>CONTENT <strong>{selectedWebTab.diagnostics?.contentType || "—"}</strong></span>
                <span>CHECKED <strong>{selectedWebTab.diagnostics?.checkedAt ? formatBrowserVisit(selectedWebTab.diagnostics.checkedAt) : "Pending"}</strong></span>
              </div>
              <p className="tw-browser-site-diagnostics-note">This report reads response headers only. A site can still fail to load because of scripts, cookies, authentication, browser capabilities or runtime errors.</p>
            </section>}
            {webFrameLoading && <div className="tw-browser-web-loading" role="status"><span/> Loading page…</div>}
            {webFrameError
              ? <div className="tw-browser-web-error"><strong>This page could not be displayed here.</strong><span>The website may block embedded viewing or may be unavailable.</span><button type="button" onClick={() => window.open(selectedWebTab.url, "_blank", "noopener,noreferrer")}>Open outside Achernus ↗</button></div>
              : selectedWebEmbed?.provider === "youtube"
                ? <div className="tw-browser-embed-stage is-youtube"><iframe key={selectedWebTab.id + ":" + webFrameKey} ref={webFrameRef} className="tw-browser-embed-frame" src={selectedWebEmbed.src} title={selectedWebEmbed.title} sandbox="allow-scripts allow-same-origin" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen onLoad={() => setWebFrameLoading(false)} onError={() => { setWebFrameLoading(false); setWebFrameError(true); }} /></div>
                : selectedWebEmbed?.provider === "x"
                  ? <iframe key={selectedWebTab.id + ":" + webFrameKey} ref={webFrameRef} className="tw-browser-web-frame tw-browser-x-embed-frame" srcDoc={selectedWebEmbed.srcDoc} title={selectedWebEmbed.title} sandbox="allow-scripts" referrerPolicy="strict-origin-when-cross-origin" onLoad={() => setWebFrameLoading(false)} onError={() => { setWebFrameLoading(false); setWebFrameError(true); }} />
                  : <iframe key={selectedWebTab.id + ":" + webFrameKey} ref={webFrameRef} className="tw-browser-web-frame" src={selectedWebTab.url} title={"Web page: " + selectedWebTab.title} sandbox="allow-scripts" referrerPolicy="no-referrer" onLoad={() => setWebFrameLoading(false)} onError={() => { setWebFrameLoading(false); setWebFrameError(true); }} />}
            <div className="tw-browser-web-footnote">{selectedWebEmbed?.provider === "youtube"
              ? "Official YouTube embedded player. Some videos may disable embedding or require playback in YouTube."
              : selectedWebEmbed?.provider === "x"
                ? "Official X embed. Only public posts and public profiles are supported; protected accounts cannot be embedded."
                : "Some websites prevent embedded viewing. External pages are isolated from Achernus workspace data."}</div>
          </section>}
          {showTemplateSave && selectedDashboard && <form className="tw-browser-inline-form tw-browser-page-settings" onSubmit={(event) => { void saveCurrentAsTemplate(event); }}>
            <label>TEMPLATE NAME<input value={templateName} onChange={(event) => setTemplateName(event.target.value)} maxLength={80} autoFocus placeholder="e.g. Executive workspace"/></label>
            <button type="submit" disabled={!templateName.trim()}>Save template</button><button type="button" onClick={() => setShowTemplateSave(false)}>Cancel</button>
          </form>}
          {renaming && selectedDashboard && <form className="tw-browser-inline-form tw-browser-page-settings" onSubmit={(event) => { void saveRename(event); }}>
            <label>PAGE NAME<input value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={80} autoFocus /></label>
            <label>DESCRIPTION<textarea value={descriptionValue} onChange={(event) => setDescriptionValue(event.target.value)} maxLength={240} rows={2} placeholder="What is this page for?"/></label>
            <button type="submit" disabled={!renameValue.trim()}>Save page</button><button type="button" onClick={() => setRenaming(false)}>Cancel</button>
          </form>}
          {confirmDelete && selectedDashboard && <div className="tw-browser-confirm">
            <span>Delete <strong>{selectedDashboard.name}</strong> and its page blocks? Tasks and projects will not be affected.</span>
            <button type="button" onClick={() => void deleteCurrent()}>Confirm delete</button><button type="button" onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>}
          {showTemplateLibrary && selectedDashboard && <section className="tw-studio-catalog tw-panel tw-browser-template-library">
            <div className="tw-panel-heading"><div><h2>Reusable workspace templates</h2><p>Apply a composition to this page. Its native company, project, team or contact binding stays unchanged.</p></div><button className="tw-icon-button" onClick={() => { setShowTemplateLibrary(false); setTemplateToApplyId(null); }} aria-label="Close template library">×</button></div>
            {templates.filter((item) => (item.templatePageKind ?? "general") === (selectedDashboard.pageKind ?? "general")).length
              ? <div className="tw-studio-template-list">{templates.filter((item) => (item.templatePageKind ?? "general") === (selectedDashboard.pageKind ?? "general")).map((template) => <article key={template.id}><div><strong>{template.name}</strong><small>{(template.templatePageKind ?? "general").toUpperCase()} · {template.description || "Saved page composition"}</small></div><button type="button" onClick={() => setTemplateToApplyId(template.id)}>Use template</button><button type="button" className="is-danger" onClick={() => void removeSavedTemplate(template.id)} aria-label={`Delete ${template.name}`}>×</button></article>)}</div>
              : <div className="tw-empty-inline">No templates for this workspace type yet.</div>}
            {templateToApplyId && <div className="tw-studio-template-confirm"><span>This replaces the page's current blocks and layout. Linked Achernus records are not changed.</span><button type="button" onClick={() => void applySelectedTemplate()}>Replace page layout</button><button type="button" onClick={() => setTemplateToApplyId(null)}>Cancel</button></div>}
          </section>}
          {showCatalog && selectedDashboard && <section className="tw-studio-catalog tw-panel tw-browser-catalog">
            <div className="tw-panel-heading"><div><h2>Page block library</h2><p>Combine native Achernus widgets with freeform content blocks.</p></div><button className="tw-icon-button" onClick={() => setShowCatalog(false)} aria-label="Close block library">×</button></div>
            <div className="tw-studio-catalog-grid">{availableWidgetCatalog.map((definition) => <button type="button" className="tw-studio-catalog-item" key={definition.type} onClick={() => void addWidget(definition.type)}><span className="tw-studio-catalog-icon">{widgetGlyph(definition.type)}</span><strong>{definition.name}</strong><small>{definition.description}</small><em>＋ Add block</em></button>)}</div>
          </section>}
          {browserPanel === "search" && <section className="tw-browser-utility-view tw-browser-search-view">
            <header className="tw-browser-utility-heading">
              <span className="tw-eyebrow">ACHERNUS / LOCAL WORKSPACE SEARCH</span>
              <h1>Search results</h1>
              <p>Results for <strong>“{browserSearchQuery}”</strong> across your tasks and Custom Pages.</p>
            </header>
            <div className="tw-browser-search-results-heading">
              <span>{browserSearchResults.length} {browserSearchResults.length === 1 ? "RESULT" : "RESULTS"}</span>
              <small>LOCAL · PRIVATE · WORKSPACE ONLY</small>
            </div>
            {browserSearchResults.length
              ? <div className="tw-browser-search-results">
                  {browserSearchResults.map((result) => <button type="button" className="tw-browser-search-result" key={result.kind + ":" + result.id} onClick={() => {
                    if (result.kind === "task") {
                      setBrowserPanel(null);
                      setAddressFocused(false);
                      onSelectTask(result.id);
                    } else {
                      navigateToDashboard(result.id);
                    }
                  }}>
                    <span className={"tw-browser-search-result-icon is-" + result.kind}>{result.kind === "task" ? "▤" : "▦"}</span>
                    <span className="tw-browser-search-result-copy">
                      <strong>{result.title}</strong>
                      <small>{result.kind === "task" ? "TASK" : "CUSTOM PAGE"} · {result.reference}</small>
                      {result.description && <span>{result.description}</span>}
                    </span>
                    <span className="tw-browser-search-result-arrow">↗</span>
                  </button>)}
                </div>
              : <div className="tw-browser-search-empty">
                  <span>⌕</span>
                  <strong>No matching workspace items</strong>
                  <p>Try another phrase, task identifier or Custom Page name.</p>
                </div>}
            <p className="tw-browser-search-privacy">Achernus Search runs locally against your workspace data. It does not send this query to an external search provider.</p>
          </section>}
          {browserPanel === "settings" && <section className="tw-browser-utility-view tw-browser-settings-view">
            <div className="tw-browser-settings-shell">
              <aside className="tw-browser-settings-sidebar" aria-label="Browser settings navigation">
                <div className="tw-browser-settings-brand">
                  <span>ACHERNUS / BROWSER</span>
                  <strong>Settings</strong>
                </div>
                <label className="tw-browser-settings-search">
                  <span>⌕</span>
                  <input value={browserSettingsFilter} onChange={(event) => setBrowserSettingsFilter(event.target.value)} placeholder="Search" aria-label="Search settings"/>
                  {browserSettingsFilter && <button type="button" onClick={() => setBrowserSettingsFilter("")} aria-label="Clear settings search">×</button>}
                </label>
                <nav className="tw-browser-settings-nav" aria-label="Settings sections">
                  {visibleBrowserSettings.map((item) => <React.Fragment key={item.id}>
                    {item.id === "privacy" && <div className="tw-browser-settings-nav-divider"/>}
                    <button type="button"
                      className={!item.locked && browserSettingsSection === item.id ? "is-active" : item.locked ? "is-locked" : ""}
                      onClick={() => { if (!item.locked) setBrowserSettingsSection(item.id); }}
                      disabled={item.locked}
                      aria-disabled={item.locked}
                      aria-current={!item.locked && browserSettingsSection === item.id ? "page" : undefined}
                      title={item.locked ? "Locked · planned for a future version" : item.label}>
                      <span className="tw-browser-settings-nav-icon">{item.glyph}</span>
                      <span className="tw-browser-settings-nav-label">{item.label}</span>
                      {item.locked && <span className="tw-browser-settings-lock" aria-label="Locked">🔒</span>}
                    </button>
                  </React.Fragment>)}
                  {!visibleBrowserSettings.length && <div className="tw-browser-settings-no-results">No settings found.</div>}
                </nav>
                <div className="tw-browser-settings-sidebar-footer"><span className="tw-browser-settings-status-dot"/> BROWSER CORE <small>LOCAL PROFILE</small></div>
              </aside>

              <div className="tw-browser-settings-content">
                <header className="tw-browser-settings-page-header">
                  <div>
                    <span className="tw-eyebrow">ACHERNUS BROWSER / PREFERENCES</span>
                    <h1>{browserSettingsSection === "general" ? "General" : browserSettingsSection === "appearance" ? "Appearance" : "Tabs"}</h1>
                    <p>{browserSettingsSection === "general" ? "Your browser environment and local session." : browserSettingsSection === "appearance" ? "Make the browser shell feel like your own." : "Control how pages appear and behave in the sidebar."}</p>
                  </div>
                  <button type="button" className="tw-browser-settings-close" onClick={() => setBrowserPanel(null)} aria-label="Close settings" title="Close settings">×</button>
                </header>

                {browserSettingsSection === "general" && <div className="tw-browser-settings-page-body">
                  <section className="tw-browser-settings-card">
                    <div className="tw-browser-settings-card-heading"><span className="tw-browser-settings-card-icon">◐</span><div><strong>Browser appearance</strong><small>Current theme · {BROWSER_THEMES.find((theme) => theme.id === browserTheme)?.name ?? "Obsidian"}</small></div><button type="button" onClick={() => setBrowserSettingsSection("appearance")}>Customize</button></div>
                    <p>Change the colors and atmosphere of Achernus Browser without changing your global Obsidian theme.</p>
                  </section>
                  <div className="tw-browser-settings-section-heading"><h2>Startup & session</h2><span>LOCAL SESSION</span></div>
                  <section className="tw-browser-settings-card tw-browser-settings-info-card">
                    <div><strong>Restore previous tabs</strong><small>Open web tabs are restored automatically when you return to Achernus Browser.</small></div>
                    <span className="tw-browser-settings-state is-on">ON</span>
                  </section>
                  <section className="tw-browser-settings-card tw-browser-settings-info-card">
                    <div><strong>Local workspace data</strong><small>Search history, pins and browser preferences stay in this device's local storage.</small></div>
                    <span className="tw-browser-settings-state">LOCAL</span>
                  </section>
                  <div className="tw-browser-settings-footnote">Achernus Browser settings are independent from the global Achernus appearance settings.</div>
                </div>}

                {browserSettingsSection === "appearance" && <div className="tw-browser-settings-page-body">
                  <div className="tw-browser-settings-section-heading"><h2>Browser theme</h2><span>4 PRESETS</span></div>
                  <p className="tw-browser-settings-description">Choose a visual palette for the toolbar, sidebar, pins and browser surfaces.</p>
                  <div className="tw-browser-theme-grid">
                    {BROWSER_THEMES.map((theme) => <button type="button" key={theme.id}
                      className={browserTheme === theme.id ? "tw-browser-theme-option is-selected" : "tw-browser-theme-option"}
                      data-theme-preview={theme.id}
                      onClick={() => selectBrowserTheme(theme.id)}
                      aria-pressed={browserTheme === theme.id}>
                      <span className="tw-browser-theme-preview"><i/><i/><i/></span>
                      <span className="tw-browser-theme-choice-heading"><strong>{theme.name}</strong>{browserTheme === theme.id && <em>✓ ACTIVE</em>}</span>
                      <small>{theme.description}</small>
                    </button>)}
                  </div>
                  <div className="tw-browser-settings-footnote">Theme changes apply immediately and are saved on this device.</div>
                </div>}

                {browserSettingsSection === "tabs" && <div className="tw-browser-settings-page-body">
                  <div className="tw-browser-settings-section-heading"><h2>Sidebar tabs</h2><span>{openTabs.length + webTabs.length} OPEN</span></div>
                  <div className="tw-browser-settings-card tw-browser-settings-control-row">
                    <div><strong>Tab density</strong><small>Choose how much vertical space each open tab uses.</small></div>
                    <div className="tw-browser-choice-group">
                      <button type="button" className={tabDensity === "compact" ? "is-selected" : ""} onClick={() => setTabDensity("compact")} aria-pressed={tabDensity === "compact"}>Compact</button>
                      <button type="button" className={tabDensity === "comfortable" ? "is-selected" : ""} onClick={() => setTabDensity("comfortable")} aria-pressed={tabDensity === "comfortable"}>Comfortable</button>
                    </div>
                  </div>
                  <div className="tw-browser-settings-card tw-browser-settings-control-row">
                    <div><strong>Tab close controls</strong><small>Show the close button always, or only when hovering a tab.</small></div>
                    <button type="button" className="tw-browser-setting-toggle" onClick={() => setShowTabCloseButtons((value) => !value)} aria-pressed={showTabCloseButtons}>{showTabCloseButtons ? "Always visible" : "On hover"}</button>
                  </div>
                  <div className="tw-browser-settings-footnote">Pinned pages are shortcuts. Open tabs remain separate and can be closed independently.</div>
                </div>}
              </div>
            </div>
          </section>}
          {browserPanel === "history" && <section className="tw-browser-utility-view tw-browser-history-view">
            <header className="tw-browser-utility-heading"><span className="tw-eyebrow">ACHERNUS BROWSER / LOCAL HISTORY</span><h1>Browsing History</h1><p>Recently opened web addresses on this device.</p></header>
            <div className="tw-browser-history-toolbar"><span>{webHistory.length} RECENT {webHistory.length === 1 ? "VISIT" : "VISITS"}</span><button type="button" onClick={() => setWebHistory([])} disabled={!webHistory.length}>Clear history</button></div>
            {webHistory.length
              ? <div className="tw-browser-history-list">
                  {webHistory.map((entry) => <div className="tw-browser-history-entry" key={entry.id}>
                    <button type="button" className="tw-browser-history-open" onClick={() => openWebAddress(entry.url, entry)} title={entry.url}>
                      <span className="tw-browser-history-favicon" data-favicon-failed="false">{entry.faviconUrl && <img src={entry.faviconUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.classList.add("is-favicon-hidden"); event.currentTarget.parentElement?.setAttribute("data-favicon-failed", "true"); }}/>}</span>
                      <span className="tw-browser-history-copy"><strong>{entry.title}</strong><small>{entry.url}</small></span>
                      <time>{formatBrowserVisit(entry.visitedAt)}</time>
                    </button>
                  </div>)}
                </div>
              : <div className="tw-browser-history-empty"><span>◷</span><strong>Your browsing history is empty</strong><p>Web addresses you open in Achernus Browser will appear here.</p></div>}
            <p className="tw-browser-settings-footnote">History is stored locally. Addresses followed inside cross-origin pages may not be readable by Achernus and are not guaranteed to appear here.</p>
          </section>}
          {browserPanel === "plugins" && <section className="tw-browser-utility-view tw-browser-plugins-view">
            <header className="tw-browser-utility-heading"><span className="tw-eyebrow">ACHERNUS BROWSER / EXTENSION LAB</span><h1>Plugin Concepts</h1><p>Imaginary extensions exploring what a future Achernus Browser ecosystem could become.</p></header>
            <div className="tw-browser-plugin-notice"><span>◇</span><p><strong>Concept showcase · Not executable plugins</strong> These are fictional extension concepts. Their switches save a local preview state only; they do not install code or modify Achernus modules.</p></div>
            <div className="tw-browser-plugin-grid">
              {BROWSER_PLUGIN_CONCEPTS.map((plugin) => {
                const enabled = enabledBrowserPlugins.includes(plugin.id);
                return <article className={enabled ? "tw-browser-plugin-card is-enabled" : "tw-browser-plugin-card"} key={plugin.id}>
                  <div className="tw-browser-plugin-card-top"><span className="tw-browser-plugin-glyph">{plugin.glyph}</span><span className="tw-browser-plugin-concept">CONCEPT</span></div>
                  <small>{plugin.category}</small><h2>{plugin.name}</h2><p>{plugin.description}</p>
                  <button type="button" onClick={() => toggleBrowserPlugin(plugin.id)} aria-pressed={enabled}>{enabled ? "✓ Preview enabled" : "＋ Enable preview"}</button>
                </article>;
              })}
            </div>
            <div className="tw-browser-settings-footnote">The Extension Lab is a design sandbox for future ideas, not a plugin marketplace.</div>
          </section>}
          {!browserPanel && !loading && selectedDashboard && <>
            <div className="tw-browser-document-heading">
              <div><span className="tw-eyebrow">ACHERNUS WORKSPACE / {selectedDashboard.pageKind ? selectedDashboard.pageKind.toUpperCase() : "CUSTOM PAGE"}</span><h1>{selectedDashboard.name}</h1><p>{selectedDashboard.description || (selectedPageCompany ? [selectedPageCompany.industry, selectedPageCompany.website].filter(Boolean).join(" · ") : selectedPageProject?.description || "A workspace assembled from native Achernus objects and flexible content blocks.")}</p></div>
              <span className="tw-browser-page-origin">{getAchernusWorkspaceAddressForPage(selectedDashboard).replace("achernus://workspace/", "LOCAL / ")}</span>
            </div>
            {editingLayout && <WorkspaceLayoutPicker mode={selectedDashboard.layoutMode ?? "freeform"} onChange={updateLayoutMode} />}
            {widgets.length === 0 ? <div className="tw-studio-empty tw-browser-empty"><div className="tw-studio-empty-mark">▦</div><h2>This page is empty</h2><p>Add native widgets, text blocks and callouts to shape this space around your workflow.</p><button className="tw-primary-button" onClick={() => { setShowCatalog(true); setEditingLayout(true); }}>＋ Browse page blocks</button></div> : <div className={`tw-studio-grid tw-browser-block-grid layout-${selectedDashboard.layoutMode ?? "freeform"} ${editingLayout ? "is-editing" : ""}`}>
              {widgets.slice().sort((a, b) => a.order - b.order).map((widget) => <div className={`tw-studio-widget-shell span-${normalizeDashboardWidgetConfiguration(widget.type, widget.configuration).span} ${editingLayout ? "is-editing" : ""}`} key={widget.id}>
                <StudioWidgetCard widget={widget} editing={editingLayout} layoutMode={selectedDashboard.layoutMode ?? "freeform"} onUpdate={(patch) => void updateWidget(widget, patch)} onRemove={() => void run(() => dashboardService.removeWidget(widget.id), selectedId)} onMove={(direction) => void moveWidget(widget.id, direction)} onDragStart={(event) => { const target = event.target as HTMLElement; if (target.closest("button,input,select,textarea,a")) { event.preventDefault(); return; } draggedWidgetId.current = widget.id; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", widget.id); }} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); void dropWidget(widget.id); }} onDragEnd={() => { draggedWidgetId.current = null; }}>
                  <WidgetContent widget={widget} tasks={tasks} activeTasks={activeTasks} projects={projects} statuses={statuses} priorities={priorities} timeEntries={timeEntries} crmData={crmWorkspaceData} projectWorkspaceData={teamWorkspaceData} pageEntityRef={selectedDashboard?.entityRef} onSelectTask={onSelectTask} editing={editingLayout} onUpdate={(patch) => void updateWidget(widget, patch)} onMoveWidgetIntoColumn={(sourceWidgetId, targetWidgetId, columnId) => { void moveWidgetIntoColumn(sourceWidgetId, targetWidgetId, columnId); }}/>
                </StudioWidgetCard>
                {editingLayout && <InsertBlockControl catalog={availableWidgetCatalog} open={insertAfterWidgetId === widget.id} onToggle={() => setInsertAfterWidgetId((current) => current === widget.id ? null : widget.id)} onSelect={(type) => void addWidget(type, widget.id)} />}
              </div>)}
            </div>}
            <div className="tw-browser-document-footer"><span><i/> INTERNAL PAGE ENVIRONMENT</span><span>Pages and blocks are stored in your local Achernus workspace.</span></div>
          </>}
        </div>
      </main>
    </div>
  ) : (
    <div className="tw-page tw-studio-page">
      <div className="tw-page-heading tw-studio-heading">
        <div><div className="tw-eyebrow">SYSTEM / WORKSPACE STUDIO</div><h1>Workspace Studio</h1><p>Build dashboards around the way you work.</p></div>
        <div className="tw-studio-header-actions">
          <button className={`tw-secondary-button ${editingLayout ? "is-active" : ""}`} onClick={() => { setEditingLayout((value) => !value); setShowCatalog(false); }}>{editingLayout ? "✓ Done editing" : "Edit layout"}</button>
          <button className="tw-primary-button" onClick={() => { setShowCatalog((value) => !value); setEditingLayout(true); }}>＋ Add widget</button>
        </div>
      </div>

      {error && <div className="tw-error" role="alert">{error}<button type="button" className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}

      <section className="tw-studio-toolbar tw-panel">
        <div className="tw-studio-dashboard-select">
          <label className="tw-field-label">DASHBOARD<select className="tw-field-input" value={selectedId} onChange={(event) => { navigateToDashboard(event.target.value); }} disabled={!dashboards.length}>
            {dashboards.map((dashboard) => <option key={dashboard.id} value={dashboard.id}>{dashboard.name}</option>)}
          </select></label>
          <div className="tw-studio-dashboard-meta">{widgets.length} widgets · Changes save automatically</div>
        </div>
        <div className="tw-studio-dashboard-actions">
          <button className="tw-small-button" onClick={() => setShowCreate((value) => !value)}>＋ New dashboard</button>
          <button className="tw-small-button" onClick={() => { setTemplateName(`${selectedDashboard?.name ?? "Workspace"} template`); setShowTemplateSave((value) => !value); }} disabled={!selectedDashboard}>Save template</button>
          <button className={`tw-small-button ${showTemplateLibrary ? "is-active" : ""}`} onClick={() => setShowTemplateLibrary((value) => !value)}>Templates</button>
          <button className="tw-small-button" onClick={() => void duplicateCurrent()} disabled={!selectedDashboard}>Duplicate</button>
          <button className="tw-small-button" onClick={() => { setRenameValue(selectedDashboard?.name ?? ""); setRenaming((value) => !value); }} disabled={!selectedDashboard}>Rename</button>
          <button className="tw-small-button is-danger" onClick={() => setConfirmDelete((value) => !value)} disabled={dashboards.length <= 1}>Delete</button>
        </div>
      </section>

      {showTemplateSave && selectedDashboard && <form className="tw-studio-inline-form tw-studio-template-save" onSubmit={(event) => { void saveCurrentAsTemplate(event); }}><label className="tw-field-label">Reusable template name<input className="tw-field-input" value={templateName} onChange={(event) => setTemplateName(event.target.value)} maxLength={80} autoFocus placeholder="e.g. Product team workspace"/></label><button className="tw-primary-button" type="submit" disabled={!templateName.trim()}>Save template</button><button type="button" className="tw-secondary-button" onClick={() => setShowTemplateSave(false)}>Cancel</button></form>}
      {showCreate && <form className="tw-studio-inline-form" onSubmit={(event) => { void createDashboard(event); }}><label className="tw-field-label">New dashboard name<input className="tw-field-input" value={newDashboardName} onChange={(event) => setNewDashboardName(event.target.value)} placeholder="e.g. Personal productivity" maxLength={80} autoFocus /></label><button className="tw-primary-button" type="submit" disabled={!newDashboardName.trim()}>Create dashboard</button><button type="button" className="tw-secondary-button" onClick={() => setShowCreate(false)}>Cancel</button></form>}
      {renaming && selectedDashboard && <form className="tw-studio-inline-form" onSubmit={(event) => { void saveRename(event); }}><label className="tw-field-label">Dashboard name<input className="tw-field-input" value={renameValue} onChange={(event) => setRenameValue(event.target.value)} maxLength={80} autoFocus /></label><button className="tw-primary-button" type="submit" disabled={!renameValue.trim()}>Save name</button><button type="button" className="tw-secondary-button" onClick={() => setRenaming(false)}>Cancel</button></form>}
      {confirmDelete && selectedDashboard && <div className="tw-studio-confirm"><span>Delete <strong>{selectedDashboard.name}</strong> and its widgets? Tasks and projects will not be affected.</span><button className="tw-danger-button" onClick={() => void deleteCurrent()}>Confirm delete</button><button className="tw-secondary-button" onClick={() => setConfirmDelete(false)}>Cancel</button></div>}

      {editingLayout && selectedDashboard && <WorkspaceLayoutPicker mode={selectedDashboard.layoutMode ?? "freeform"} onChange={updateLayoutMode} />}
      {showTemplateLibrary && selectedDashboard && <section className="tw-studio-catalog tw-panel tw-browser-template-library"><div className="tw-panel-heading"><div><h2>Reusable templates</h2><p>Apply a composition while keeping this page's native entity binding.</p></div><button className="tw-icon-button" onClick={() => { setShowTemplateLibrary(false); setTemplateToApplyId(null); }} aria-label="Close templates">×</button></div>{templates.filter((item) => (item.templatePageKind ?? "general") === (selectedDashboard.pageKind ?? "general")).length ? <div className="tw-studio-template-list">{templates.filter((item) => (item.templatePageKind ?? "general") === (selectedDashboard.pageKind ?? "general")).map((template) => <article key={template.id}><div><strong>{template.name}</strong><small>{(template.templatePageKind ?? "general").toUpperCase()} · {template.description || "Saved page composition"}</small></div><button type="button" onClick={() => setTemplateToApplyId(template.id)}>Use template</button><button type="button" className="is-danger" onClick={() => void removeSavedTemplate(template.id)} aria-label={`Delete ${template.name}`}>×</button></article>)}</div> : <div className="tw-empty-inline">No templates for this workspace type yet.</div>}{templateToApplyId && <div className="tw-studio-template-confirm"><span>This replaces the current page blocks and layout, not its linked records.</span><button type="button" onClick={() => void applySelectedTemplate()}>Replace page layout</button><button type="button" onClick={() => setTemplateToApplyId(null)}>Cancel</button></div>}</section>}
      {showCatalog && <section className="tw-studio-catalog tw-panel"><div className="tw-panel-heading"><div><h2>Widget library</h2><p>Add reusable components to this dashboard.</p></div><button className="tw-icon-button" onClick={() => setShowCatalog(false)} aria-label="Close widget library">×</button></div><div className="tw-studio-catalog-grid">{availableWidgetCatalog.map((definition) => <button type="button" className="tw-studio-catalog-item" key={definition.type} onClick={() => void addWidget(definition.type)}><span className="tw-studio-catalog-icon">{widgetGlyph(definition.type)}</span><strong>{definition.name}</strong><small>{definition.description}</small><em>＋ Add widget</em></button>)}</div></section>}

      {loading ? <div className="tw-empty-inline">Loading dashboards…</div> : !selectedDashboard ? <div className="tw-studio-empty"><h2>No dashboard available</h2><p>Create a dashboard to start building your workspace.</p><button className="tw-primary-button" onClick={() => setShowCreate(true)}>Create dashboard</button></div> : widgets.length === 0 ? <div className="tw-studio-empty"><div className="tw-studio-empty-mark">▦</div><h2>Your dashboard is empty</h2><p>Add widgets to turn this space into your personal operations center.</p><button className="tw-primary-button" onClick={() => { setShowCatalog(true); setEditingLayout(true); }}>＋ Browse widgets</button></div> : <div className={`tw-studio-grid layout-${selectedDashboard.layoutMode ?? "freeform"} ${editingLayout ? "is-editing" : ""}`}>
        {widgets.slice().sort((a, b) => a.order - b.order).map((widget) => <div className={`tw-studio-widget-shell span-${normalizeDashboardWidgetConfiguration(widget.type, widget.configuration).span} ${editingLayout ? "is-editing" : ""}`} key={widget.id}>
          <StudioWidgetCard widget={widget} editing={editingLayout} layoutMode={selectedDashboard.layoutMode ?? "freeform"} onUpdate={(patch) => void updateWidget(widget, patch)} onRemove={() => void run(() => dashboardService.removeWidget(widget.id), selectedId)} onMove={(direction) => void moveWidget(widget.id, direction)} onDragStart={(event) => { const target = event.target as HTMLElement; if (target.closest("button,input,select,textarea,a")) { event.preventDefault(); return; } draggedWidgetId.current = widget.id; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", widget.id); }} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); void dropWidget(widget.id); }} onDragEnd={() => { draggedWidgetId.current = null; }}>
            <WidgetContent widget={widget} tasks={tasks} activeTasks={activeTasks} projects={projects} statuses={statuses} priorities={priorities} timeEntries={timeEntries} crmData={crmWorkspaceData} projectWorkspaceData={teamWorkspaceData} pageEntityRef={selectedDashboard?.entityRef} onSelectTask={onSelectTask} editing={editingLayout} onUpdate={(patch) => void updateWidget(widget, patch)} onMoveWidgetIntoColumn={(sourceWidgetId, targetWidgetId, columnId) => { void moveWidgetIntoColumn(sourceWidgetId, targetWidgetId, columnId); }}/>
          </StudioWidgetCard>
          {editingLayout && <InsertBlockControl catalog={availableWidgetCatalog} open={insertAfterWidgetId === widget.id} onToggle={() => setInsertAfterWidgetId((current) => current === widget.id ? null : widget.id)} onSelect={(type) => void addWidget(type, widget.id)} />}
        </div>)}
      </div>}
      <div className="tw-studio-footer"><span><i className="tw-live-dot"/> LOCAL DASHBOARD STORAGE</span><span>Layouts and widget settings are saved automatically.</span></div>
    </div>
  );
}

interface CardProps {
  widget: DashboardWidget; editing: boolean; layoutMode: WorkspaceLayoutMode; children: React.ReactNode;
  onUpdate: (patch: Record<string, unknown>) => void; onRemove: () => void; onMove: (direction: -1 | 1) => void;
  onDragStart: (event: React.DragEvent<HTMLElement>) => void; onDragOver: (event: React.DragEvent<HTMLElement>) => void; onDrop: (event: React.DragEvent<HTMLElement>) => void; onDragEnd: () => void;
}
function StudioWidgetCard({ widget, editing, layoutMode, children, onUpdate, onRemove, onMove, onDragStart, onDragOver, onDrop, onDragEnd }: CardProps) {
  const config = normalizeDashboardWidgetConfiguration(widget.type, widget.configuration);
  const [titleEditing, setTitleEditing] = useState(false);
  const [title, setTitle] = useState(config.title);
  const [configOpen, setConfigOpen] = useState(false);
  const [bodyDraft, setBodyDraft] = useState(String(config.body ?? ""));
  useEffect(() => { setTitle(config.title); }, [widget.id, config.title]);
  useEffect(() => { setBodyDraft(String(config.body ?? "")); }, [widget.id, config.body]);
  const updateSpan = (direction: -1 | 1) => {
    const values = [4, 6, 8, 12] as const;
    const index = values.indexOf(config.span);
    const next = values[Math.max(0, Math.min(values.length - 1, index + direction))];
    onUpdate({ span: next });
  };
  const cycleHeight = () => onUpdate({ height: config.height === "compact" ? "regular" : config.height === "regular" ? "tall" : "compact" });
  const supportsLimit = ["focus-list", "upcoming", "project-progress", "recent-updates", "project-tasks", "company-contacts", "company-deals", "company-projects", "company-activity", "team-members", "team-capacity", "person-projects", "person-work", "person-activity"].includes(widget.type);
  const isContentBlock = ["heading-block", "text-block", "callout-block"].includes(widget.type);
  return <section className={`tw-studio-widget span-${config.span} height-${config.height} ${editing ? "is-editable" : ""} ${widget.type === "divider-block" ? "is-divider" : ""}`} draggable={editing} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop} onDragEnd={onDragEnd}>
    <header className="tw-studio-widget-head">
      <div className="tw-studio-widget-title">{titleEditing && editing ? <form onSubmit={(event) => { event.preventDefault(); onUpdate({ title }); setTitleEditing(false); }}><input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus maxLength={80}/><button type="submit">Save</button></form> : <><span className="tw-studio-widget-grip" aria-hidden={!editing}>⠿</span><h2>{config.title}</h2></>}</div>
      {editing && <div className="tw-studio-widget-tools"><button type="button" title="Rename widget" onClick={() => setTitleEditing((value) => !value)}>Aa</button>{layoutMode === "freeform" && <><button type="button" title="Narrower" onClick={() => updateSpan(-1)}>−</button><button type="button" title="Wider" onClick={() => updateSpan(1)}>＋</button></>}<button type="button" title="Configure block" aria-expanded={configOpen} onClick={() => setConfigOpen((value) => !value)}>⚙</button><button type="button" title={`Height: ${config.height}`} onClick={cycleHeight}>↕</button><button type="button" title="Move up" onClick={() => onMove(-1)}>↑</button><button type="button" title="Move down" onClick={() => onMove(1)}>↓</button><button type="button" title="Remove widget" className="is-danger" onClick={onRemove}>×</button></div>}
    </header>
    {editing && configOpen && <div className="tw-studio-widget-config" aria-label={`Configuration for ${config.title}`}>
      <div className="tw-studio-widget-config-heading"><span>BLOCK CONFIGURATION</span><button type="button" onClick={() => setConfigOpen(false)} aria-label="Close block configuration">×</button></div>
      <div className="tw-studio-widget-config-grid">
        <label>Display title<input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} onBlur={() => { if (title.trim() && title !== config.title) onUpdate({ title }); }}/></label>
        {layoutMode === "freeform" && <label className="tw-studio-width-control is-wide">Visual width <span>{Math.round(config.span / 12 * 100)}% of canvas</span><input type="range" min={0} max={3} step={1} value={Math.max(0, [4, 6, 8, 12].indexOf(config.span))} onChange={(event) => onUpdate({ span: [4, 6, 8, 12][Number(event.target.value)] })}/><i><b style={{ width: `${config.span / 12 * 100}%` }}/></i></label>}
        <label>Height<select value={config.height} onChange={(event) => onUpdate({ height: event.target.value })}><option value="compact">Compact</option><option value="regular">Regular</option><option value="tall">Tall</option></select></label>
        {supportsLimit && <label>Maximum items<select value={config.limit} onChange={(event) => onUpdate({ limit: Number(event.target.value) })}><option value={3}>3 items</option><option value={6}>6 items</option><option value={10}>10 items</option><option value={15}>15 items</option><option value={20}>20 items</option></select></label>}
        {widget.type === "callout-block" && <label>Callout tone<select value={String(config.tone ?? "info")} onChange={(event) => onUpdate({ tone: event.target.value })}><option value="info">Informational</option><option value="success">Success</option><option value="warning">Warning</option><option value="critical">Critical</option></select></label>}
        {widget.type === "heading-block" && <label>Heading alignment<select value={String(config.alignment ?? "left")} onChange={(event) => onUpdate({ alignment: event.target.value })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>}
        {widget.type === "columns-block" && <><label>Nested columns<select value={Array.isArray(config.columns) ? config.columns.length : 2} onChange={(event) => { const count = Number(event.target.value); const current = Array.isArray(config.columns) ? config.columns.slice() : []; while (current.length < count) current.push({ id: `column-${current.length + 1}`, blocks: [] }); onUpdate({ columns: current.slice(0, count) }); }}><option value={2}>2 columns</option><option value={3}>3 columns</option></select></label><label>Column gap<select value={Number(config.columnGap ?? 12)} onChange={(event) => onUpdate({ columnGap: Number(event.target.value) })}><option value={6}>Tight</option><option value={12}>Default</option><option value={18}>Wide</option><option value={24}>Extra wide</option></select></label></>}
        {isContentBlock && <label className="is-wide">Block content<textarea value={bodyDraft} maxLength={12000} rows={4} onChange={(event) => setBodyDraft(event.target.value)} onBlur={() => { if (bodyDraft !== String(config.body ?? "")) onUpdate({ body: bodyDraft }); }}/></label>}
      </div>
    </div>}
    <div className="tw-studio-widget-body">{children}</div>
    {editing && <div className="tw-studio-widget-edit-hint">Drag to reorder · {config.span}/12 columns · {config.height}</div>}
  </section>;
}

function WidgetContent({ widget, tasks, activeTasks, projects, statuses, priorities, timeEntries, crmData, projectWorkspaceData, pageEntityRef, onSelectTask, editing, onUpdate, onMoveWidgetIntoColumn }: {
  widget: DashboardWidget; tasks: Task[]; activeTasks: Task[]; projects: Project[]; statuses: TaskStatusDefinition[]; priorities: PriorityDefinition[]; timeEntries: TimeEntry[];
  crmData: CrmWorkspaceData; projectWorkspaceData: ProjectWorkspaceData | null; pageEntityRef?: WorkspaceEntityReference | null;
  onSelectTask: (id: string) => void; editing: boolean; onUpdate: (patch: Record<string, unknown>) => void;
  onMoveWidgetIntoColumn: (sourceWidgetId: string, targetWidgetId: string, columnId: string) => void;
}) {
  const config = normalizeDashboardWidgetConfiguration(widget.type, widget.configuration);
  const companyId = pageEntityRef?.type === "crm-company" ? pageEntityRef.id : null;
  const projectId = pageEntityRef?.type === "project" ? pageEntityRef.id : null;
  const companyRecords = companyId ? getCompanyWorkspaceRecords(companyId, crmData, projects) : null;
  const pageProject = projectId ? projects.find((item) => item.id === projectId) ?? null : null;
  const teamProjectId = pageEntityRef?.type === "project-team" ? pageEntityRef.id : null;
  const teamProject = teamProjectId ? projects.find((item) => item.id === teamProjectId) ?? null : null;
  const teamMembers = teamProjectId ? (projectWorkspaceData?.teamMembers ?? []).filter((member) => member.projectId === teamProjectId) : [];
  const personId = pageEntityRef?.type === "crm-contact" ? pageEntityRef.id : null;
  const person = personId ? crmData.contacts.find((contact) => contact.id === personId) ?? null : null;
  const personProjects = person ? projects.filter((project) => person.projectIds.includes(project.id)) : [];
  const personTasks = person ? tasks.filter((task) => person.linkedTaskIds.includes(task.id) && task.archivedAt === null) : [];
  const personActivities = person ? crmData.activities.filter((activity) => activity.contactId === person.id).slice().sort((a, b) => b.occurredAt - a.occurredAt) : [];
  const projectTasks = pageProject ? tasks.filter((task) => task.projectId === pageProject.id && task.archivedAt === null) : [];
  const projectActiveTasks = projectTasks.filter((task) => !statuses.some((status) => status.id === task.status && status.isCompleted) && task.status !== "cancelled");
  if (widget.type === "team-overview") {
    if (!teamProject) return <WidgetEmpty text="This Team Workspace is linked to a project that is no longer available." />;
    const totalCapacity = teamMembers.reduce((sum, member) => sum + (member.weeklyCapacityHours ?? 0), 0);
    const taskCount = tasks.filter((task) => task.projectId === teamProject.id && task.archivedAt === null).length;
    return <div className="tw-workspace-team-overview"><div className="tw-workspace-entity-heading"><span>PROJECT TEAM</span><strong>{teamProject.name} Team</strong><small>{teamProject.description || "Roster and capacity from the project's Team section."}</small></div><div className="tw-workspace-entity-stats"><div><strong>{teamMembers.length}</strong><span>Members</span></div><div><strong>{teamMembers.filter((m) => m.isLead).length}</strong><span>Leads</span></div><div><strong>{totalCapacity}h</strong><span>Weekly capacity</span></div><div><strong>{taskCount}</strong><span>Project tasks</span></div></div></div>;
  }
  if (widget.type === "team-members") {
    if (!teamProject) return <WidgetEmpty text="Link this page to a project to display its team." />;
    return teamMembers.length ? <div className="tw-workspace-team-list">{teamMembers.slice(0, config.limit).map((member) => <div key={member.id}><span className="tw-workspace-team-avatar" style={{ background: member.color || "var(--tw-surface-hover)" }}>{member.name.slice(0, 1).toUpperCase()}</span><span className="tw-workspace-linked-copy"><strong>{member.name}{member.isLead ? " · Lead" : ""}</strong><small>{[member.role, member.email].filter(Boolean).join(" · ") || "Team member"}</small></span><em>{member.weeklyCapacityHours ? `${member.weeklyCapacityHours}h/wk` : "Capacity n/a"}</em></div>)}</div> : <WidgetEmpty text="No members have been added to this project's Team section yet." />;
  }
  if (widget.type === "team-capacity") {
    if (!teamProject) return <WidgetEmpty text="Link this page to a project to display team capacity." />;
    const maxCapacity = Math.max(1, ...teamMembers.map((m) => m.weeklyCapacityHours ?? 0));
    return teamMembers.length ? <div className="tw-workspace-team-capacity">{teamMembers.slice(0, config.limit).map((member) => { const h = member.weeklyCapacityHours ?? 0; return <div key={member.id}><div><strong>{member.name}</strong><span>{h ? `${h}h / week` : "Not set"}</span></div><i><b style={{ width: `${Math.min(100, h / maxCapacity * 100)}%` }}/></i></div>; })}</div> : <WidgetEmpty text="Add members and weekly capacity in the project's Team section." />;
  }
  if (widget.type === "person-overview") {
    if (!person) return <WidgetEmpty text="This Person Workspace is linked to a CRM contact that is no longer available." />;
    const company = person.companyId ? crmData.companies.find((item) => item.id === person.companyId) : null;
    return <div className="tw-workspace-person-overview"><div className="tw-workspace-person-avatar">{person.name.slice(0,1).toUpperCase()}</div><div className="tw-workspace-person-copy"><span>CRM CONTACT / {person.lifecycleStage.toUpperCase()}</span><strong>{person.name}</strong><small>{[person.role, company?.name, person.owner ? `Owner: ${person.owner}` : ""].filter(Boolean).join(" · ")}</small><div className="tw-workspace-person-links">{person.email && <a href={`mailto:${person.email}`}>{person.email}</a>}{person.phone && <span>{person.phone}</span>}</div></div></div>;
  }
  if (widget.type === "person-projects") {
    if (!person) return <WidgetEmpty text="Link this page to a CRM contact to display related projects." />;
    return personProjects.length ? <div className="tw-workspace-linked-list">{personProjects.slice(0, config.limit).map((project) => <div key={project.id}><span className="tw-workspace-deal-mark">▤</span><span className="tw-workspace-linked-copy"><strong>{project.name}</strong><small>{project.status} · {project.health.replace(/-/g, " ")}</small></span><em>{project.priority}</em></div>)}</div> : <WidgetEmpty text="No projects are linked to this contact." />;
  }
  if (widget.type === "person-work") {
    if (!person) return <WidgetEmpty text="Link this page to a CRM contact to display linked work." />;
    const rows = personTasks.slice().sort((a,b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity)).slice(0, config.limit);
    return rows.length ? <div className="tw-workspace-linked-list">{rows.map((task) => <button key={task.id} type="button" onClick={() => onSelectTask(task.id)}><span className="tw-workspace-deal-mark">✓</span><span className="tw-workspace-linked-copy"><strong>{task.title}</strong><small>{statuses.find((st) => st.id === task.status)?.label ?? task.status}</small></span><em>{task.dueAt ? formatShortDate(task.dueAt) : "No date"}</em></button>)}</div> : <WidgetEmpty text="No active tasks are linked to this contact." />;
  }
  if (widget.type === "person-activity") {
    if (!person) return <WidgetEmpty text="Link this page to a CRM contact to display its activity." />;
    return personActivities.length ? <div className="tw-workspace-linked-list">{personActivities.slice(0, config.limit).map((activity) => <div key={activity.id}><span className="tw-workspace-activity-mark">◷</span><span className="tw-workspace-linked-copy"><strong>{activity.title}</strong><small>{activity.type.toUpperCase()} · {activity.description || "CRM interaction"}</small></span><em>{formatShortDate(activity.occurredAt)}</em></div>)}</div> : <WidgetEmpty text="No CRM activities are linked to this contact." />;
  }
  if (widget.type === "columns-block") return <ColumnsBlockContent
    columns={normalizeWorkspaceColumns(config.columns) as NestedWorkspaceColumn[]}
    gap={Number(config.columnGap ?? 12)}
    editing={editing}
    widgetId={widget.id}
    onChange={(columns) => onUpdate({ columns })}
    onMoveWidgetIntoColumn={onMoveWidgetIntoColumn}
    renderNativeWidget={(block) => {
      const nestedWidget: DashboardWidget = {
        id: block.id, dashboardId: widget.dashboardId, type: block.type, order: 0,
        configuration: block.configuration ?? { title: block.title, body: block.body }
      };
      return <WidgetContent widget={nestedWidget} tasks={tasks} activeTasks={activeTasks} projects={projects} statuses={statuses} priorities={priorities}
        timeEntries={timeEntries} crmData={crmData} projectWorkspaceData={projectWorkspaceData} pageEntityRef={pageEntityRef}
        onSelectTask={onSelectTask} editing={false} onUpdate={() => undefined} onMoveWidgetIntoColumn={onMoveWidgetIntoColumn}/>;
    }}
  />;
  if (widget.type === "divider-block") return <div className="tw-browser-divider-block" aria-label="Section divider"><span /></div>;
  if (widget.type === "heading-block" || widget.type === "text-block" || widget.type === "callout-block") {
    return <EditablePageBlock widget={widget} body={String(config.body ?? "")} tone={String(config.tone ?? "info")} alignment={String(config.alignment ?? "left")} editing={editing} onUpdate={onUpdate} />;
  }
  const now = Date.now();
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart); tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const weekStart = new Date(todayStart); weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const totalMinutes = (from: number, to: number) => timeEntries.reduce((total, entry) => {
    const end = entry.endedAt ?? now;
    const overlap = Math.max(0, Math.min(end, to) - Math.max(entry.startedAt, from));
    return total + overlap / 60000;
  }, 0);
  const isCompleted = (task: Task) => statuses.some((status) => status.id === task.status && status.isCompleted);

  if (widget.type === "project-overview") {
    if (!pageProject) return <WidgetEmpty text="Link this page to an existing project to use the Project Command Panel." />;
    const completed = projectTasks.filter((task) => statuses.some((status) => status.id === task.status && status.isCompleted)).length;
    const progress = pageProject.progressMode === "manual" && pageProject.manualProgress !== null
      ? pageProject.manualProgress
      : projectTasks.length ? Math.round(completed / projectTasks.length * 100) : 0;
    return <div className="tw-workspace-project-overview">
      <div className="tw-workspace-entity-heading"><span>PROJECT COMMAND PANEL</span><strong>{pageProject.name}</strong><small>{pageProject.description || "Live execution status from the original Achernus project."}</small></div>
      <div className="tw-workspace-entity-stats"><div><strong>{projectTasks.length}</strong><span>Tasks</span></div><div><strong>{completed}</strong><span>Completed</span></div><div><strong>{projectActiveTasks.length}</strong><span>Active</span></div></div>
      <div className="tw-workspace-progress"><div><span>Delivery progress</span><strong>{progress}%</strong></div><i><b style={{ width: `${Math.max(0, Math.min(100, progress))}%`, background: pageProject.color ?? "var(--interactive-accent)" }}/></i></div>
      <div className="tw-workspace-entity-meta"><span>{pageProject.status}</span><span>{pageProject.health.replace(/-/g, " ")}</span><span>{pageProject.priority} priority</span></div>
    </div>;
  }

  if (widget.type === "project-tasks") {
    if (!pageProject) return <WidgetEmpty text="Link this page to an existing project to display its tasks." />;
    const rows = projectTasks.slice().sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || b.priority - a.priority).slice(0, config.limit);
    return rows.length ? <div className="tw-workspace-linked-list">{rows.map((task) => <button key={task.id} type="button" onClick={() => onSelectTask(task.id)}><span className={statuses.some((status) => status.id === task.status && status.isCompleted) ? "is-complete" : ""}>{statuses.some((status) => status.id === task.status && status.isCompleted) ? "✓" : "○"}</span><strong>{task.title}</strong><small>{statuses.find((status) => status.id === task.status)?.label ?? task.status}</small></button>)}</div> : <WidgetEmpty text="No tasks are linked to this project yet." />;
  }

  if (widget.type.startsWith("company-")) {
    const company = companyRecords?.company;
    if (!company) return <WidgetEmpty text="This Company Workspace is linked to a company that is no longer available in CRM." />;
    const contacts = companyRecords.contacts;
    const deals = companyRecords.deals;
    const linkedProjects = companyRecords.projects;
    const activities = companyRecords.activities.slice().sort((a, b) => b.occurredAt - a.occurredAt).slice(0, config.limit);
    if (widget.type === "company-overview") {
      return <div className="tw-company-profile">
        <div className="tw-company-profile-heading"><span>CRM ACCOUNT / {company.industry || "ORGANIZATION"}</span><strong>{company.name}</strong><small>{[company.website, company.size, company.owner ? `Owner: ${company.owner}` : ""].filter(Boolean).join(" · ") || "Company profile connected to the original CRM record."}</small></div>
        <div className="tw-company-profile-stats"><div><strong>{contacts.length}</strong><span>Contacts</span></div><div><strong>{deals.length}</strong><span>Opportunities</span></div><div><strong>{linkedProjects.length}</strong><span>Projects</span></div><div><strong>{activities.length}</strong><span>Activities</span></div></div>
        {company.tags.length > 0 && <div className="tw-company-tags">{company.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
      </div>;
    }
    if (widget.type === "company-contacts") {
      return contacts.length ? <div className="tw-workspace-linked-list">{contacts.slice(0, config.limit).map((contact) => <div key={contact.id}><span className="tw-workspace-linked-avatar">{contact.name.slice(0,1).toUpperCase()}</span><span className="tw-workspace-linked-copy"><strong>{contact.name}</strong><small>{[contact.role, contact.email].filter(Boolean).join(" · ") || contact.lifecycleStage}</small></span><em>{contact.lifecycleStage}</em></div>)}</div> : <WidgetEmpty text="No contacts are linked to this company in CRM." />;
    }
    if (widget.type === "company-deals") {
      return deals.length ? <div className="tw-workspace-linked-list">{deals.slice().sort((a,b) => b.updatedAt-a.updatedAt).slice(0, config.limit).map((deal) => <div key={deal.id}><span className="tw-workspace-deal-mark">◇</span><span className="tw-workspace-linked-copy"><strong>{deal.title}</strong><small>{deal.stage} · {deal.owner || "Unassigned"}</small></span><em>{new Intl.NumberFormat(undefined,{style:"currency",currency:deal.currency}).format(deal.value)}</em></div>)}</div> : <WidgetEmpty text="No opportunities are linked to this company." />;
    }
    if (widget.type === "company-projects") {
      return linkedProjects.length ? <div className="tw-workspace-company-projects">{linkedProjects.slice(0, config.limit).map((project) => {
        const rows = tasks.filter((task) => task.projectId === project.id && task.archivedAt === null);
        const done = rows.filter((task) => statuses.some((status) => status.id === task.status && status.isCompleted)).length;
        const progress = project.progressMode === "manual" && project.manualProgress !== null ? project.manualProgress : rows.length ? Math.round(done / rows.length * 100) : 0;
        return <div key={project.id}><div><strong>{project.name}</strong><span>{progress}%</span></div><i><b style={{width:`${Math.max(0,Math.min(100,progress))}%`,background:project.color ?? "var(--interactive-accent)"}}/></i><small>{project.status} · {done}/{rows.length} tasks</small></div>;
      })}</div> : <WidgetEmpty text="No projects are associated with this company." />;
    }
    if (widget.type === "company-activity") {
      return activities.length ? <div className="tw-workspace-linked-list">{activities.map((activity) => <div key={activity.id}><span className="tw-workspace-activity-mark">{activity.type === "meeting" ? "◷" : activity.type === "call" ? "⌕" : activity.type === "email" ? "✉" : "·"}</span><span className="tw-workspace-linked-copy"><strong>{activity.title}</strong><small>{activity.type} · {activity.description || formatShortDate(activity.occurredAt)}</small></span><em>{formatRelative(activity.occurredAt)}</em></div>)}</div> : <WidgetEmpty text="No CRM activity has been logged for this company." />;
    }
    if (widget.type === "company-notes") {
      return <div className="tw-company-notes">{company.notes?.trim() ? company.notes.split("\n").map((line,index) => <p key={index}>{line || "\u00a0"}</p>) : <WidgetEmpty text="No account notes are saved on this CRM company yet." />}</div>;
    }
  }

  if (widget.type === "focus-list") {
    const rows = activeTasks.slice().sort((a, b) => (a.dueAt ?? Number.MAX_SAFE_INTEGER) - (b.dueAt ?? Number.MAX_SAFE_INTEGER) || b.priority - a.priority || b.updatedAt - a.updatedAt).slice(0, config.limit);
    return rows.length ? <div className="tw-studio-task-list">{rows.map((task) => <button key={task.id} onClick={() => onSelectTask(task.id)}><span className="tw-studio-task-dot" style={{ background: priorities.find((item) => item.level === task.priority)?.color ?? "#8995aa" }}/><span><strong>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title || "Untitled task"}</strong><small>{statuses.find((item) => item.id === task.status)?.label ?? task.status} · {priorities.find((item) => item.level === task.priority)?.label ?? "Normal"}</small></span><time>{task.dueAt ? formatShortDate(task.dueAt) : "No date"}</time></button>)}</div> : <WidgetEmpty text="No active tasks. Your focus list is clear."/>;
  }

  if (widget.type === "task-summary") {
    const total = tasks.filter((task) => task.archivedAt === null).length;
    const completed = tasks.filter((task) => task.archivedAt === null && isCompleted(task)).length;
    const overdue = activeTasks.filter((task) => task.dueAt !== null && task.dueAt < todayStart.getTime()).length;
    const metrics = [{ label: "Active", value: activeTasks.length, tone: "violet" }, { label: "Completed", value: completed, tone: "green" }, { label: "Overdue", value: overdue, tone: "red" }, { label: "All tasks", value: total, tone: "blue" }];
    return <div className="tw-studio-mini-stats">{metrics.map((item) => <div key={item.label} className={`tone-${item.tone}`}><strong>{item.value}</strong><span>{item.label}</span></div>)}</div>;
  }

  if (widget.type === "upcoming") {
    const edge = new Date(todayStart); edge.setDate(edge.getDate() + 8);
    const upcomingSource = pageProject ? projectTasks : tasks;
    const rows = upcomingSource.filter((task) => task.archivedAt === null && !isCompleted(task) && task.dueAt !== null && task.dueAt < edge.getTime()).sort((a, b) => a.dueAt! - b.dueAt!).slice(0, config.limit);
    return rows.length ? <div className="tw-studio-task-list">{rows.map((task) => <button key={task.id} onClick={() => onSelectTask(task.id)}><span className={`tw-studio-date-chip ${task.dueAt! < todayStart.getTime() ? "is-overdue" : ""}`}>{formatDay(task.dueAt!)}</span><span><strong>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</strong><small>{task.projectId ? projects.find((project) => project.id === task.projectId)?.name ?? "Project" : "Personal task"}</small></span><time>{task.dueAt! < todayStart.getTime() ? "Overdue" : formatShortDate(task.dueAt!)}</time></button>)}</div> : <WidgetEmpty text="Nothing scheduled for the next seven days."/>;
  }

  if (widget.type === "project-progress") {
    const activeProjects = projects.filter((project) => project.archivedAt === null && project.status !== "completed").slice(0, config.limit);
    return activeProjects.length ? <div className="tw-studio-project-list">{activeProjects.map((project) => {
      const projectTasks = tasks.filter((task) => task.projectId === project.id && task.archivedAt === null);
      const completed = projectTasks.filter(isCompleted).length;
      const progress = project.progressMode === "manual" ? project.manualProgress ?? 0 : projectTasks.length ? Math.round(completed / projectTasks.length * 100) : 0;
      return <div key={project.id}><div className="tw-studio-project-label"><strong>{project.name}</strong><span>{progress}%</span></div><div className="tw-studio-project-track"><i style={{ width: `${Math.max(0, Math.min(100, progress))}%`, background: project.color ?? "#827aff" }}/></div><small>{completed}/{projectTasks.length} tasks completed</small></div>;
    })}</div> : <WidgetEmpty text="Create a project to track its progress here."/>;
  }

  if (widget.type === "time-summary") {
    const today = totalMinutes(todayStart.getTime(), tomorrowStart.getTime());
    const week = totalMinutes(weekStart.getTime(), now + 1);
    const activeEntry = timeEntries.find((entry) => entry.endedAt === null);
    return <div className="tw-studio-time-summary"><div><span>Today</span><strong>{formatDuration(today)}</strong></div><div><span>This week</span><strong>{formatDuration(week)}</strong></div>{activeEntry && <small><i/> Timer running · {tasks.find((task) => task.id === activeEntry.taskId)?.title ?? "Task"}</small>}</div>;
  }

  if (widget.type === "recent-updates") {
    const rows = tasks.filter((task) => task.archivedAt === null).slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, config.limit);
    return rows.length ? <div className="tw-studio-task-list">{rows.map((task) => <button key={task.id} onClick={() => onSelectTask(task.id)}><span className="tw-studio-update-mark">↻</span><span><strong>{task.issueKey && <small className="tw-task-issue-key">{task.issueKey}</small>}{task.title}</strong><small>{statuses.find((item) => item.id === task.status)?.label ?? task.status}</small></span><time>{formatRelative(task.updatedAt)}</time></button>)}</div> : <WidgetEmpty text="Updated tasks will appear here."/>;
  }

  if (widget.type === "priority-breakdown") {
    const counts = priorities.map((priority) => ({ ...priority, count: activeTasks.filter((task) => task.priority === priority.level).length }));
    const max = Math.max(1, ...counts.map((item) => item.count));
    return <div className="tw-studio-breakdown">{counts.map((item) => <div key={item.level}><div><span>{item.label}</span><strong>{item.count}</strong></div><i><b style={{ width: `${item.count / max * 100}%`, background: item.color }}/></i></div>)}</div>;
  }

  if (widget.type === "completion-trend") {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(todayStart); date.setDate(date.getDate() - (6 - index));
      const end = new Date(date); end.setDate(end.getDate() + 1);
      const count = tasks.filter((task) => task.completedAt !== null && task.completedAt >= date.getTime() && task.completedAt < end.getTime()).length;
      return { label: new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date), count };
    });
    const max = Math.max(1, ...days.map((day) => day.count));
    return <div className="tw-studio-trend">{days.map((day, index) => <div key={`${day.label}-${index}`}><div className="tw-studio-trend-bar"><i style={{ height: `${day.count / max * 100}%` }}/></div><span>{day.label}</span><strong>{day.count}</strong></div>)}</div>;
  }

  return <WidgetEmpty text="This widget type is not available."/>;
}

function EditablePageBlock({ widget, body, tone, alignment, editing, onUpdate }: {
  widget: DashboardWidget; body: string; tone: string; alignment: string; editing: boolean; onUpdate: (patch: Record<string, unknown>) => void;
}) {
  const [draft, setDraft] = useState(body);
  useEffect(() => { setDraft(body); }, [widget.id, body]);
  const className = widget.type === "heading-block" ? "tw-browser-heading-block"
    : widget.type === "callout-block" ? `tw-browser-callout-block tone-${tone}` : "tw-browser-text-block";
  const style = widget.type === "heading-block" ? { textAlign: alignment as "left" | "center" | "right" } : undefined;
  return <div className={className} style={style}>
    {widget.type === "callout-block" && <span className="tw-browser-callout-label">NOTE / REFERENCE</span>}
    {editing
      ? <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => { if (draft !== body) onUpdate({ body: draft }); }} placeholder="Write your page content..." rows={widget.type === "text-block" ? 5 : 3} aria-label={`Content for ${widget.configuration.title ?? "page block"}`} />
      : <div className="tw-browser-block-copy">{draft.split("\n").map((line, index) => <React.Fragment key={index}>{line || "\u00a0"}{index < draft.split("\n").length - 1 && <br/>}</React.Fragment>)}</div>}
    {editing && <small className="tw-browser-block-hint">Click to edit · changes save when you leave this block</small>}
  </div>;
}

function WorkspaceLayoutPicker({ mode, onChange }: { mode: WorkspaceLayoutMode; onChange: (mode: WorkspaceLayoutMode) => void }) {
  const options: Array<{ id: WorkspaceLayoutMode; label: string; hint: string; glyph: string }> = [
    { id: "freeform", label: "Freeform", hint: "12-column canvas", glyph: "▦" },
    { id: "single", label: "Single", hint: "One full-width column", glyph: "▤" },
    { id: "two-column", label: "Split", hint: "Two equal columns", glyph: "▥" },
    { id: "three-column", label: "Triple", hint: "Three equal columns", glyph: "▦" }
  ];
  return <section className="tw-studio-layout-picker" aria-label="Workspace layout">
    <div className="tw-studio-layout-copy"><span>CANVAS COMPOSITION</span><strong>Arrange your workspace</strong><small>Choose a page-wide column system. Freeform keeps individual block widths.</small></div>
    <div className="tw-studio-layout-options">{options.map((o) => <button type="button" key={o.id} className={mode === o.id ? "is-active" : ""} onClick={() => onChange(o.id)} aria-pressed={mode === o.id}><span>{o.glyph}</span><strong>{o.label}</strong><small>{o.hint}</small></button>)}</div>
  </section>;
}

type NestedWorkspaceEditorialBlockType = "heading-block" | "text-block" | "callout-block" | "divider-block";
type NestedWorkspaceBlockType = Exclude<DashboardWidgetType, "columns-block">;
interface NestedWorkspaceBlock { id: string; type: NestedWorkspaceBlockType; title: string; body: string; tone: string; alignment: string; configuration?: Record<string, unknown>; }
type NestedWorkspaceEditorialBlock = NestedWorkspaceBlock & { type: NestedWorkspaceEditorialBlockType };
interface NestedWorkspaceColumn { id: string; blocks: NestedWorkspaceBlock[]; }

function isNestedWorkspaceEditorialBlock(block: NestedWorkspaceBlock): block is NestedWorkspaceEditorialBlock {
  return ["heading-block", "text-block", "callout-block", "divider-block"].includes(block.type);
}

function createNestedWorkspaceBlockId(): string {
  return `nested-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function InsertBlockControl({ catalog, open, onToggle, onSelect }: {
  catalog: Array<{ type: DashboardWidgetType; name: string; description: string }>;
  open: boolean; onToggle: () => void; onSelect: (type: DashboardWidgetType) => void;
}) {
  return <div className="tw-studio-insert-control">
    <button type="button" className="tw-studio-insert-trigger" onClick={onToggle} aria-expanded={open}><span>＋</span> Add block here</button>
    {open && <div className="tw-studio-insert-menu" role="menu">{catalog.map((item) => <button type="button" role="menuitem" key={item.type} onClick={() => onSelect(item.type)}><span>{widgetGlyph(item.type)}</span><strong>{item.name}</strong><small>{item.description}</small></button>)}</div>}
  </div>;
}

function ColumnsBlockContent({ columns, gap, editing, widgetId, onChange, onMoveWidgetIntoColumn, renderNativeWidget }: {
  columns: NestedWorkspaceColumn[]; gap: number; editing: boolean; widgetId: string;
  onChange: (columns: NestedWorkspaceColumn[]) => void;
  onMoveWidgetIntoColumn: (sourceWidgetId: string, targetWidgetId: string, columnId: string) => void;
  renderNativeWidget: (block: NestedWorkspaceBlock) => React.ReactNode;
}) {
  const [dragOverColumnId, setDragOverColumnId] = useState<string | null>(null);
  const updateColumn = (index: number, next: NestedWorkspaceColumn) => onChange(columns.map((column, i) => i === index ? next : column));
  const updateBlock = (index: number, blockId: string, patch: Partial<NestedWorkspaceBlock>) => {
    const column = columns[index];
    updateColumn(index, { ...column, blocks: column.blocks.map((item) => item.id === blockId ? { ...item, ...patch } : item) });
  };
  return <div className={`tw-workspace-columns-grid columns-${Math.max(2, Math.min(3, columns.length))}`} style={{ columnGap: gap }}>
    {columns.map((column, index) => <section
      className={`tw-workspace-column ${dragOverColumnId === column.id ? "is-drop-target" : ""}`}
      key={column.id}
      onDragOver={editing ? (event) => { event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "move"; setDragOverColumnId(column.id); } : undefined}
      onDragLeave={editing ? () => setDragOverColumnId(null) : undefined}
      onDrop={editing ? (event) => {
        event.preventDefault(); event.stopPropagation(); setDragOverColumnId(null);
        const sourceWidgetId = event.dataTransfer.getData("text/plain");
        if (sourceWidgetId) onMoveWidgetIntoColumn(sourceWidgetId, widgetId, column.id);
      } : undefined}
    >
      <div className="tw-workspace-column-heading"><span>COLUMN {String(index + 1).padStart(2, "0")}</span>{editing && <small>{column.blocks.length} blocks</small>}</div>
      {column.blocks.map((block) => isNestedWorkspaceEditorialBlock(block)
        ? <NestedWorkspaceBlockCard key={block.id} block={block} editing={editing}
            onUpdate={(patch) => updateBlock(index, block.id, patch)}
            onRemove={() => updateColumn(index, { ...column, blocks: column.blocks.filter((item) => item.id !== block.id) })}/>
        : <NestedWorkspaceNativeWidgetCard key={block.id} block={block} editing={editing} renderWidget={renderNativeWidget}
            onUpdate={(patch) => updateBlock(index, block.id, patch)}
            onRemove={() => updateColumn(index, { ...column, blocks: column.blocks.filter((item) => item.id !== block.id) })}/>)}
      {editing && <div className="tw-workspace-column-drop-hint">↳ Drag an existing widget here</div>}
      {editing && <NestedWorkspaceColumnComposer onAdd={(type) => updateColumn(index, { ...column, blocks: [...column.blocks, { id: createNestedWorkspaceBlockId(), type, title: type === "heading-block" ? "New heading" : type === "callout-block" ? "Key information" : type === "divider-block" ? "Divider" : "Text block", body: "", tone: "info", alignment: "left" }] })} disabled={column.blocks.length >= 12}/>}
      {!editing && column.blocks.length === 0 && <div className="tw-workspace-column-empty">No content in this column.</div>}
    </section>)}
  </div>;
}

function NestedWorkspaceColumnComposer({ onAdd, disabled = false }: { onAdd: (type: NestedWorkspaceEditorialBlockType) => void; disabled?: boolean }) {
  const [type, setType] = useState<NestedWorkspaceEditorialBlockType>("text-block");
  return <div className="tw-workspace-column-add"><select value={type} onChange={(event) => setType(event.target.value as NestedWorkspaceEditorialBlockType)} aria-label="Nested block type"><option value="text-block">Text</option><option value="heading-block">Heading</option><option value="callout-block">Callout</option><option value="divider-block">Divider</option></select><button type="button" disabled={disabled} onClick={() => onAdd(type)}>＋ Add nested block</button></div>;
}

function NestedWorkspaceNativeWidgetCard({ block, editing, renderWidget, onUpdate, onRemove }: {
  block: NestedWorkspaceBlock; editing: boolean; renderWidget: (block: NestedWorkspaceBlock) => React.ReactNode;
  onUpdate: (patch: Partial<NestedWorkspaceBlock>) => void; onRemove: () => void;
}) {
  const configuration = normalizeDashboardWidgetConfiguration(block.type, block.configuration ?? { title: block.title });
  const [title, setTitle] = useState(block.title || configuration.title);
  useEffect(() => { setTitle(block.title || configuration.title); }, [block.id, block.title, configuration.title]);
  const saveTitle = () => {
    const nextTitle = title.trim().slice(0, 80);
    if (nextTitle && nextTitle !== block.title) onUpdate({ title: nextTitle, configuration: { ...configuration, title: nextTitle } });
  };
  return <article className="tw-workspace-column-native">
    <header className="tw-workspace-column-native-head">
      <div><small>LIVE ACHERNUS WIDGET · {block.type.toUpperCase()}</small>{editing
        ? <input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} onBlur={saveTitle} aria-label="Nested widget title"/>
        : <strong>{block.title || configuration.title}</strong>}</div>
      {editing && <button type="button" onClick={onRemove} aria-label={`Remove ${configuration.title}`}>×</button>}
    </header>
    <div className="tw-workspace-column-native-body">{renderWidget({ ...block, title, configuration })}</div>
    {editing && <label className="tw-workspace-column-native-limit">Maximum items
      <select value={configuration.limit} onChange={(event) => onUpdate({ configuration: { ...configuration, limit: Number(event.target.value) } })}>
        <option value={3}>3</option><option value={6}>6</option><option value={10}>10</option><option value={15}>15</option><option value={20}>20</option>
      </select>
    </label>}
  </article>;
}

function NestedWorkspaceBlockCard({ block, editing, onUpdate, onRemove }: {
  block: NestedWorkspaceEditorialBlock; editing: boolean; onUpdate: (patch: Partial<NestedWorkspaceEditorialBlock>) => void; onRemove: () => void;
}) {
  const [title, setTitle] = useState(block.title);
  const [body, setBody] = useState(block.body);
  useEffect(() => { setTitle(block.title); setBody(block.body); }, [block.id, block.title, block.body]);
  if (block.type === "divider-block") return <div className="tw-workspace-column-divider">{editing && <button type="button" onClick={onRemove} aria-label="Remove nested divider">×</button>}</div>;
  if (!editing) return block.type === "heading-block"
    ? <h3 className="tw-workspace-column-title" style={{ textAlign: block.alignment as "left" | "center" | "right" }}>{block.body || block.title}</h3>
    : block.type === "callout-block"
      ? <div className={`tw-workspace-column-callout tone-${block.tone}`}><strong>{block.title}</strong><p>{block.body}</p></div>
      : <p className="tw-workspace-column-text">{block.body}</p>;
  return <div className="tw-workspace-column-block-editor">
    <div className="tw-workspace-column-block-tools"><select value={block.type} onChange={(event) => onUpdate({ type: event.target.value as NestedWorkspaceEditorialBlockType })} aria-label="Nested block style"><option value="text-block">Text</option><option value="heading-block">Heading</option><option value="callout-block">Callout</option><option value="divider-block">Divider</option></select><button type="button" onClick={onRemove} aria-label="Remove nested block">×</button></div>
    <input value={title} onChange={(event) => setTitle(event.target.value)} onBlur={() => { if (title !== block.title) onUpdate({ title }); }} aria-label="Nested block title" placeholder="Block title"/>
    <textarea value={body} onChange={(event) => setBody(event.target.value)} onBlur={() => { if (body !== block.body) onUpdate({ body }); }} aria-label="Nested block content" rows={3} placeholder="Write directly in this column..."/>
    {block.type === "callout-block" && <select value={block.tone} onChange={(event) => onUpdate({ tone: event.target.value })} aria-label="Callout tone"><option value="info">Informational</option><option value="success">Success</option><option value="warning">Warning</option><option value="critical">Critical</option></select>}
    {block.type === "heading-block" && <select value={block.alignment} onChange={(event) => onUpdate({ alignment: event.target.value })} aria-label="Heading alignment"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select>}
  </div>;
}

function WidgetEmpty({ text }: { text: string }) { return <div className="tw-studio-widget-empty">{text}</div>; }
function widgetGlyph(type: DashboardWidgetType): string {
  return ({
    "focus-list": "✓", "task-summary": "▦", upcoming: "◷", "project-progress": "▤",
    "time-summary": "◴", "recent-updates": "↻", "priority-breakdown": "◇", "completion-trend": "⌁",
    "heading-block": "T", "text-block": "¶", "callout-block": "✧", "divider-block": "—",
    "project-overview": "▦", "project-tasks": "✓", "company-overview": "◈",
    "company-contacts": "♙", "company-deals": "◇", "company-projects": "▤",
    "company-activity": "◷", "company-notes": "¶",
    "team-overview": "♙", "team-members": "♧", "team-capacity": "◴", "person-overview": "◎", "person-projects": "▤", "person-work": "✓", "person-activity": "◷", "columns-block": "▥"
  } as Record<DashboardWidgetType, string>)[type];
}
function formatBrowserVisit(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(timestamp)); }
function formatShortDate(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(timestamp)); }
function formatDay(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { day: "2-digit" }).format(new Date(timestamp)); }
function formatDuration(minutes: number): string { const rounded = Math.round(minutes); const hours = Math.floor(rounded / 60); const mins = rounded % 60; return hours ? `${hours}h ${mins}m` : `${mins}m`; }
function formatRelative(timestamp: number): string { const delta = Math.max(0, Date.now() - timestamp); if (delta < 60000) return "Just now"; if (delta < 3600000) return `${Math.floor(delta / 60000)}m ago`; if (delta < 86400000) return `${Math.floor(delta / 3600000)}h ago`; return formatShortDate(timestamp); }
