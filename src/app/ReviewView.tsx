import React, { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { App } from "obsidian";
import { confirmWithModal } from "../platform/obsidian/NativeDialogs";
import type { Project, ReviewCard, ReviewDeck, ReviewLog, ReviewMediaFile, ReviewRating, ReviewConfidence } from "../core/models/entities";
import type { VaultNote } from "../domain/notes/VaultNotesService";
import type { ReviewService } from "../domain/review/ReviewService";
import type { AnkiImportService, AnkiImportSummary } from "../domain/review/AnkiImportService";
import { AnkiCardRenderer } from "./review/AnkiCardRenderer";
import { formatFsrsDue, formatReviewInterval, FSRS_DESIRED_RETENTION, FSRS_MODEL, resolveConfidenceRating } from "../domain/review/spaced-repetition.mjs";
import { buildReviewLibraryDeckOptions, projectReviewLibrary, filterReviewLibraryCards, sortReviewLibraryCards } from "../domain/review/review-library-table.mjs";
import { extractAnkiPlainText } from "../domain/review/anki-template-renderer.mjs";
import { buildReviewSkillRadar } from "../domain/review/review-skill-radar.mjs";
import { buildReviewMemoryMap, findReviewLeeches } from "../domain/review/review-mastery-insights.mjs";
import { buildReviewStatistics } from "../domain/review/review-statistics.mjs";

type ReviewTab = "today" | "library" | "radar" | "insights";
type AnkiImportPreview = Awaited<ReturnType<AnkiImportService["preview"]>>;
interface Props {
  app: App;
  service: ReviewService;
  ankiImportService: AnkiImportService;
  notes: VaultNote[];
  projects: Project[];
  onOpenNote: (path: string) => void;
}

const RATING_OPTIONS: Array<{ value: ReviewRating; label: string }> = [
  { value: "again", label: "Again" },
  { value: "hard", label: "Hard" },
  { value: "good", label: "Good" },
  { value: "easy", label: "Easy" }
];

export function ReviewView({ app, service, ankiImportService, notes, projects, onOpenNote }: Props) {
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [logs, setLogs] = useState<ReviewLog[]>([]);
  const [tab, setTab] = useState<ReviewTab>("today");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [studyMode, setStudyMode] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [recallConfidence, setRecallConfidence] = useState<ReviewConfidence>("unsure");
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [sourcePath, setSourcePath] = useState("");
  const [projectId, setProjectId] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [skillArea, setSkillArea] = useState("");
  const [radarScope, setRadarScope] = useState("all");
  const [analyticsPeriod, setAnalyticsPeriod] = useState(30);
  const [analyticsScope, setAnalyticsScope] = useState("all");
  const [now, setNow] = useState(Date.now());
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [decks, setDecks] = useState<ReviewDeck[]>([]);
  const [selectedLibraryDeck, setSelectedLibraryDeck] = useState("all");
  const [librarySearch, setLibrarySearch] = useState("");
  const [librarySort, setLibrarySort] = useState("due");
  const [librarySortDirection, setLibrarySortDirection] = useState<"asc" | "desc">("asc");
  const [libraryVisibleColumns, setLibraryVisibleColumns] = useState<string[] | null>(null);
  const [libraryColumnsOpen, setLibraryColumnsOpen] = useState(false);
  const [selectedLibraryCards, setSelectedLibraryCards] = useState<string[]>([]);
  const [previewLibraryCardId, setPreviewLibraryCardId] = useState<string | null>(null);

  const [mediaFiles, setMediaFiles] = useState<ReviewMediaFile[]>([]);
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<AnkiImportPreview | null>(null);
  const [importSummary, setImportSummary] = useState<AnkiImportSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const reviewStartedAtRef = useRef<number | null>(null);

  const refresh = async () => {
    try {
      const [nextCards, nextLogs, nextDecks, nextMedia] = await Promise.all([
        service.listCards(), service.listLogs(20000), ankiImportService.listDecks(), ankiImportService.listMedia()
      ]);
      setCards(nextCards);
      setLogs(nextLogs);
      setDecks(nextDecks);
      setMediaFiles(nextMedia);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Review could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    return service.subscribe(() => { void refresh(); });
  }, [service]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const introducedToday = logs.filter((log) => {
    const date = new Date(log.reviewedAt);
    return log.previousState === "new" && date.getFullYear() === new Date(now).getFullYear()
      && date.getMonth() === new Date(now).getMonth() && date.getDate() === new Date(now).getDate();
  }).length;
  const queue = useMemo(
    () => service.getQueue(cards, now, Math.max(0, 20 - introducedToday)),
    [service, cards, now, introducedToday]
  );
  const inspectAnkiFile = async (file: File) => {
    setImportError(null);
    setImportSummary(null);
    try {
      const preview = await ankiImportService.preview(file);
      setPendingImportFile(file);
      setImportPreview(preview);
    } catch (cause) {
      setPendingImportFile(null);
      setImportPreview(null);
      setImportError(cause instanceof Error ? cause.message : "This Anki package could not be read.");
    }
  };

  const importAnkiDeck = async () => {
    if (!pendingImportFile || importing) return;
    setImporting(true);
    setImportError(null);
    try {
      const summary = await ankiImportService.importFile(pendingImportFile);
      setImportSummary(summary);
      setPendingImportFile(null);
      setImportPreview(null);
      setSelectedLibraryDeck(summary.deck.id + "::" + summary.deck.name);
      setLibraryVisibleColumns(null);
      setSelectedLibraryCards([]);
      await refresh();
      setTab("library");
    } catch (cause) {
      setImportError(cause instanceof Error ? cause.message : "The Anki deck could not be imported.");
    } finally {
      setImporting(false);
    }
  };


  const toggleLibraryColumn = (key: string) => {
    const current = libraryVisibleColumns ?? defaultLibraryColumnKeys;
    const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
    setLibraryVisibleColumns(next.includes("card") ? next : ["card", ...next]);
  };

  const toggleLibraryCard = (cardId: string) => {
    setSelectedLibraryCards((current) =>
      current.includes(cardId) ? current.filter((id) => id !== cardId) : [...current, cardId]
    );
  };

  const toggleAllLibraryCards = () => {
    setSelectedLibraryCards((current) => allVisibleLibraryCardsSelected
      ? current.filter((id) => !librarySortedCards.some((card) => card.id === id))
      : [...new Set([...current, ...librarySortedCards.map((card) => card.id)])]
    );
  };

  const bulkSetLibrarySuspended = async (suspended: boolean) => {
    if (!selectedLibraryCards.length) return;
    try {
      await service.setCardsSuspended(selectedLibraryCards, suspended);
      setSelectedLibraryCards([]);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The selected cards could not be updated.");
    }
  };

  const bulkDeleteLibraryCards = async () => {
    if (!selectedLibraryCards.length) return;
    const confirmed = await confirmWithModal(app, { title: "Delete selected cards?", message: `Delete ${selectedLibraryCards.length} selected cards?`, confirmLabel: "Delete" });
    if (!confirmed) return;
    try {
      await service.deleteCards(selectedLibraryCards);
      setSelectedLibraryCards([]);
      setPreviewLibraryCardId(null);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The selected cards could not be deleted.");
    }
  };

  const sortLibraryBy = (key: string) => {
    if (librarySort === key) setLibrarySortDirection((direction) => direction === "asc" ? "desc" : "asc");
    else {
      setLibrarySort(key);
      setLibrarySortDirection(key === "due" || key === "lastReview" || key === "reps" || key === "lapses" ? "desc" : "asc");
    }
  };

  const deleteAnkiDeck = async (deck: ReviewDeck) => {
    const confirmed = await confirmWithModal(app, { title: "Remove imported deck?", message: `Remove “${deck.name}” and its imported cards and media from Achernus?`, confirmLabel: "Remove" });
    if (!confirmed) return;
    try {
      await ankiImportService.deleteDeck(deck.id);
      if (selectedLibraryDeck.startsWith(deck.id + "::")) setSelectedLibraryDeck("all");
      await refresh();
    } catch (cause) {
      setImportError(cause instanceof Error ? cause.message : "The imported deck could not be removed.");
    }
  };

  const startSession = () => {
    setSessionReviewed(0);
    setSessionTotal(queue.length);
    setStudyMode(true);
    setRevealed(false);
    setTab("today");
  };
  const activeCard = queue[0] ?? null;
  useEffect(() => {
    reviewStartedAtRef.current = studyMode && activeCard ? Date.now() : null;
    return () => { reviewStartedAtRef.current = null; };
  }, [studyMode, activeCard?.id]);
  const activeSchedulePreview = activeCard ? service.getSchedulingPreview(activeCard, now) : null;
  const activeMemoryStats = activeCard ? service.getMemoryStats(activeCard, now) : null;
  const activeDeckId = activeCard?.sourceDeckId ?? activeCard?.anki?.deckId ?? null;
  const activeDeck = activeDeckId ? decks.find((deck) => deck.id === activeDeckId) ?? null : null;
  const activeDeckMedia = activeDeckId ? mediaFiles.filter((media) => media.deckId === activeDeckId) : [];
  const libraryDeckOptions = useMemo(() => buildReviewLibraryDeckOptions(decks), [decks]);
  const libraryProjection = useMemo(() => projectReviewLibrary(cards, decks, selectedLibraryDeck), [cards, decks, selectedLibraryDeck]);
  const selectedLibraryPackage = selectedLibraryDeck.includes("::")
    ? decks.find((deck) => selectedLibraryDeck.startsWith(deck.id + "::")) ?? null
    : null;
  const hasNativeLibraryCards = cards.some((card) => !card.anki && !card.sourceDeckId);
  const librarySearchResults = useMemo(
    () => filterReviewLibraryCards(libraryProjection.cards, librarySearch, now),
    [libraryProjection.cards, librarySearch, now]
  );
  const librarySortedCards = useMemo(
    () => sortReviewLibraryCards(librarySearchResults, librarySort, librarySortDirection, now),
    [librarySearchResults, librarySort, librarySortDirection, now]
  );
  const defaultLibraryColumnKeys = [
    "card", "deck", "status",
    ...libraryProjection.fieldNames.map((field) => "field:" + field),
    ...(libraryProjection.hasNativeCards ? ["question", "answer"] : []),
    "tags", "skillArea", "due", "reps"
  ];
  const libraryColumnOptions = [
    { key: "card", label: "Card", group: "Identity" },
    { key: "deck", label: "Deck", group: "Identity" },
    { key: "status", label: "Status", group: "Review" },
    ...libraryProjection.fieldNames.map((field) => ({ key: "field:" + field, label: field, group: "Anki fields" })),
    ...(libraryProjection.hasNativeCards ? [
      { key: "question", label: "Question", group: "Achernus fields" },
      { key: "answer", label: "Answer", group: "Achernus fields" }
    ] : []),
    { key: "tags", label: "Tags", group: "Review" },
    { key: "skillArea", label: "Skill area", group: "Mastery" },
    { key: "due", label: "Due", group: "Review" },
    { key: "reps", label: "Reviews", group: "Review" },
    { key: "lastReview", label: "Last review", group: "Review" },
    { key: "lapses", label: "Lapses", group: "Review" },
    { key: "stability", label: "Stability", group: "FSRS memory" },
    { key: "difficulty", label: "Difficulty", group: "FSRS memory" },
    { key: "retrievability", label: "Retrievability", group: "FSRS memory" }
  ];
  const visibleLibraryColumnKeys = (libraryVisibleColumns ?? defaultLibraryColumnKeys)
    .filter((key) => libraryColumnOptions.some((option) => option.key === key));
  const selectedPreviewCard = previewLibraryCardId
    ? cards.find((card) => card.id === previewLibraryCardId) ?? null
    : null;
  const selectedPreviewMemoryStats = selectedPreviewCard ? service.getMemoryStats(selectedPreviewCard, now) : null;
  const allVisibleLibraryCardsSelected = librarySortedCards.length > 0 &&
    librarySortedCards.every((card) => selectedLibraryCards.includes(card.id));
  const selectedLibraryCardCount = selectedLibraryCards.length;
  const radarData = useMemo(() => buildReviewSkillRadar(cards, logs, now, radarScope), [cards, logs, now, radarScope]);
  const memoryMap = useMemo(() => buildReviewMemoryMap(cards, logs, now), [cards, logs, now]);
  const leechCards = useMemo(() => findReviewLeeches(cards, logs), [cards, logs]);
  const radarScopeOptions = [
    { value: "all", label: "Entire workspace" },
    ...projects.filter((project) => project.archivedAt === null).map((project) => ({ value: "project:" + project.id, label: project.name })),
    ...decks.map((deck) => ({ value: "deck:" + deck.id, label: deck.name }))
  ];
  const radarCenterX = 180;
  const radarCenterY = 145;
  const radarRadius = 96;
  const radarPoint = (score: number, index: number) => {
    const angle = Math.PI * 2 * index / Math.max(1, radarData.areas.length) - Math.PI / 2;
    const radius = radarRadius * Math.max(0, Math.min(100, score)) / 100;
    return [radarCenterX + Math.cos(angle) * radius, radarCenterY + Math.sin(angle) * radius] as const;
  };
  const radarCurrentPoints = radarData.areas.map((area, index) => radarPoint(area.score, index).join(",")).join(" ");
  const radarBeforePoints = radarData.areas.length >= 3 && radarData.areas.every((area) => area.before !== null)
    ? radarData.areas.map((area, index) => radarPoint(area.before ?? 0, index).join(",")).join(" ")
    : null;
  const radarGuidePoints = [25, 50, 75, 100].map((score) => radarData.areas.map((_, index) => radarPoint(score, index).join(",")).join(" "));

  const dueCount = cards.filter((card) => (card.state === "learning" || card.state === "review") && card.dueAt <= now).length;
  const newCount = cards.filter((card) => card.state === "new").length;
  const learningCount = cards.filter((card) => card.state === "learning").length;
  const reviewedToday = useMemo(() => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    return logs.filter((log) => log.reviewedAt >= date.getTime() && log.reviewedAt <= now).length;
  }, [logs, now]);
  const analyticsData = useMemo(
    () => buildReviewStatistics(cards, logs, now, analyticsPeriod, analyticsScope),
    [cards, logs, now, analyticsPeriod, analyticsScope]
  );
  const analyticsMaxCount = Math.max(1, ...analyticsData.series.map((day) => day.total));
  const analyticsScopeOptions = [
    { value: "all", label: "Entire workspace" },
    ...projects.filter((project) => project.archivedAt === null).map((project) => ({ value: "project:" + project.id, label: project.name })),
    ...decks.map((deck) => ({ value: "deck:" + deck.id, label: deck.name }))
  ];

  const resetComposer = () => {
    setComposerOpen(false);
    setEditingId(null);
    setTitle(""); setPrompt(""); setAnswer(""); setSourcePath(""); setProjectId(""); setTagsText(""); setSkillArea("");
  };

  const beginCreate = () => {
    resetComposer();
    setComposerOpen(true);
  };

  const beginEdit = (card: ReviewCard) => {
    setEditingId(card.id);
    setTitle(card.title);
    setPrompt(card.prompt);
    setAnswer(card.answer);
    setSourcePath(card.sourcePath ?? "");
    setProjectId(card.projectId ?? "");
    setTagsText(card.tags.join(", "));
    setSkillArea(card.skillArea ?? "");
    setComposerOpen(true);
    setTab("library");
  };

  const saveCard = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const payload = {
        title: title.trim() || prompt.trim().slice(0, 72),
        prompt: prompt.trim(),
        answer: answer.trim(),
        sourcePath: sourcePath || null,
        projectId: projectId || null,
        tags: tagsText.split(",").map((tag) => tag.trim()).filter(Boolean),
        skillArea: skillArea.trim() || null
      };
      if (editingId) await service.updateCard(editingId, payload);
      else await service.createCard(payload);
      resetComposer();
      await refresh();
      setTab("library");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The card could not be saved.");
    }
  };

  const rate = async (rating: ReviewRating) => {
    if (!activeCard) return;
    try {
      const reviewedAt = Date.now();
      const timeSpentMs = reviewStartedAtRef.current === null
        ? 0
        : Math.min(60_000, Math.max(0, reviewedAt - reviewStartedAtRef.current));
      await service.gradeCard(activeCard.id, rating, reviewedAt, recallConfidence, timeSpentMs);
      setSessionReviewed((count) => count + 1);
      reviewStartedAtRef.current = Date.now();
      setRevealed(false);
      setRecallConfidence("unsure");
      await refresh();
      // Keep the session surface open so the completion state is visible when the queue is empty.
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The review could not be saved.");
    }
  };

  const toggleSuspended = async (card: ReviewCard) => {
    try { await service.setSuspended(card.id, card.state !== "suspended"); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The card could not be updated."); }
  };

  const deleteCard = async (card: ReviewCard) => {
    const confirmed = await confirmWithModal(app, { title: "Delete review card?", message: `Delete “${card.title}” and its review history?`, confirmLabel: "Delete" });
    if (!confirmed) return;
    try { await service.deleteCard(card.id); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The card could not be deleted."); }
  };

  const stateLabel = (state: ReviewCard["state"]) => ({
    new: "NEW", learning: "LEARNING", review: "REVIEW", suspended: "SUSPENDED"
  }[state]);

  return (
    <div className="tw-review-page">
      <header className="tw-review-header">
        <div>
          <div className="tw-review-kicker"><span className="tw-review-pulse" /> FSRS-6 MEMORY SYSTEM</div>
          <h1>Review</h1>
          <p>Build durable knowledge, one session at a time.</p>
        </div>
        <div className="tw-review-header-actions">
          <button type="button" className="tw-secondary-button" onClick={beginCreate}>＋ New card</button>
          <button type="button" className="tw-secondary-button" onClick={() => importInputRef.current?.click()}>↥ Import Anki</button>
          <button type="button" className="tw-primary-button" onClick={startSession} disabled={!queue.length}>Start review <span>→</span></button>
          <input ref={importInputRef} className="tw-review-file-input" type="file" accept=".apkg,application/zip" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void inspectAnkiFile(file);
          }} />
        </div>
      </header>

      {error && <div className="tw-review-error" role="alert">{error}<button type="button" onClick={() => setError(null)}>Dismiss</button></div>}
      {importError && <div className="tw-review-error" role="alert">{importError}<button type="button" onClick={() => setImportError(null)}>Dismiss</button></div>}
      {importSummary && <div className="tw-review-import-success" role="status">
        <strong>{importSummary.deck.name}</strong> imported · {importSummary.created} new · {importSummary.updated} updated · {importSummary.unchanged} unchanged · {importSummary.mediaImported} media files
        <button type="button" onClick={() => setImportSummary(null)}>Dismiss</button>
      </div>}
      {importPreview && pendingImportFile && <section className="tw-review-import-preview">
        <div><span>ANKI PACKAGE DETECTED</span><h2>{importPreview.rootDeckName}</h2><p>{pendingImportFile.name} · Format {importPreview.packageFormat}</p></div>
        <div className="tw-review-import-metrics">
          <span><strong>{importPreview.cards}</strong> cards</span>
          <span><strong>{importPreview.notes}</strong> notes</span>
          <span><strong>{importPreview.mediaFiles}</strong> media files</span>
          <span><strong>{formatReviewBytes(importPreview.mediaBytes)}</strong> media size</span>
        </div>
        <div className="tw-review-import-actions">
          <button type="button" className="tw-secondary-button" onClick={() => { setPendingImportFile(null); setImportPreview(null); }}>Cancel</button>
          <button type="button" className="tw-primary-button" disabled={importing} onClick={() => { void importAnkiDeck(); }}>{importing ? "Importing…" : "Import deck"}</button>
        </div>
      </section>}

      <section className="tw-review-stats">
        <div className="tw-review-stat tw-review-stat-featured"><span>READY TO REVIEW</span><strong>{loading ? "—" : dueCount}</strong><small>Due now</small></div>
        <div className="tw-review-stat"><span>NEW CARDS</span><strong>{loading ? "—" : newCount}</strong><small>Waiting to learn</small></div>
        <div className="tw-review-stat"><span>IN LEARNING</span><strong>{loading ? "—" : learningCount}</strong><small>Short intervals</small></div>
        <div className="tw-review-stat"><span>COMPLETED TODAY</span><strong>{loading ? "—" : reviewedToday}</strong><small>Cards reviewed</small></div>
      </section>

      <nav className="tw-review-tabs" aria-label="Review sections">
        <button type="button" className={tab === "today" ? "is-active" : ""} onClick={() => { setTab("today"); setStudyMode(false); }}>TODAY</button>
        <button type="button" className={tab === "library" ? "is-active" : ""} onClick={() => { setTab("library"); setStudyMode(false); }}>LIBRARY <span>{cards.length}</span></button>
        <button type="button" className={tab === "radar" ? "is-active" : ""} onClick={() => { setTab("radar"); setStudyMode(false); }}>SKILL RADAR</button>
        <button type="button" className={tab === "insights" ? "is-active" : ""} onClick={() => { setTab("insights"); setStudyMode(false); }}>INSIGHTS</button>
      </nav>

      {composerOpen && <form className="tw-review-composer" onSubmit={(event) => { void saveCard(event); }}>
        <div className="tw-review-composer-heading"><div><span>FLASHCARD EDITOR</span><h2>{editingId ? "Edit card" : "Create a card"}</h2></div><button type="button" className="tw-review-close" onClick={resetComposer}>×</button></div>
        <label>Title <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} placeholder="Short card title" /></label>
        <label>Question <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} maxLength={1200} required placeholder="What do you want to remember?" /></label>
        <label>Answer <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} rows={4} maxLength={2400} required placeholder="Write the concise answer..." /></label>
        <div className="tw-review-form-row">
          <label>Linked note <select value={sourcePath} onChange={(event) => setSourcePath(event.target.value)}><option value="">No linked note</option>{notes.map((note) => <option key={note.filePath} value={note.filePath}>{note.title}</option>)}</select></label>
          <label>Project <select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">No project</option>{projects.filter((project) => project.archivedAt === null).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        </div>
        <label>Tags <input value={tagsText} onChange={(event) => setTagsText(event.target.value)} placeholder="e.g. biology, definitions, chapter 2" /></label>
        <label>Skill area <input list="tw-review-skill-area-options" value={skillArea} onChange={(event) => setSkillArea(event.target.value)} maxLength={80} placeholder="e.g. Cell biology, Algebra, Systems design" /><datalist id="tw-review-skill-area-options">{Array.from(new Set(cards.map((card) => card.skillArea).filter((value): value is string => Boolean(value)))).sort().map((area) => <option key={area} value={area} />)}</datalist><small>Groups this card into a competency axis on the Skill Radar.</small></label>
        <div className="tw-review-composer-actions"><button type="button" className="tw-secondary-button" onClick={resetComposer}>Cancel</button><button type="submit" className="tw-primary-button">{editingId ? "Save changes" : "Create card"}</button></div>
      </form>}

      {tab === "today" && !studyMode && <div className="tw-review-today-layout">
        <section className="tw-review-welcome">
          <div className="tw-review-welcome-top"><span>DAILY SESSION</span><span>{new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(new Date(now)).toUpperCase()}</span></div>
          <h2>{dueCount + Math.min(newCount, 20) === 0 ? "You're all caught up." : "Make today count."}</h2>
          <p>{dueCount + Math.min(newCount, 20) === 0 ? "Your knowledge queue is clear. Add a card or come back when the next review is due." : `You have ${dueCount} due cards and up to ${Math.min(newCount, 20)} new cards ready for this session.`}</p>
          <div className="tw-review-session-progress"><span style={{ width: `${cards.length ? reviewedToday / Math.max(cards.length, reviewedToday, 1) * 100 : 0}%` }} /></div>
          <div className="tw-review-welcome-footer"><span>{reviewedToday} reviewed today</span><button type="button" onClick={startSession} disabled={!queue.length}>Begin session <b>→</b></button></div>
        </section>
        <aside className="tw-review-side-panel">
          <div className="tw-review-side-heading">YOUR QUEUE <span>LIVE</span></div>
          <div className="tw-review-queue-row"><span className="tw-review-queue-icon is-due">◷</span><div><strong>Due now</strong><small>Scheduled repetitions</small></div><b>{dueCount}</b></div>
          <div className="tw-review-queue-row"><span className="tw-review-queue-icon is-new">✧</span><div><strong>New cards</strong><small>Daily limit: 20</small></div><b>{Math.min(newCount, 20)}</b></div>
          <div className="tw-review-queue-row"><span className="tw-review-queue-icon is-learning">⌁</span><div><strong>Learning</strong><small>Short-term steps</small></div><b>{learningCount}</b></div>
          <div className="tw-review-note"><strong>{FSRS_MODEL} SCHEDULER</strong><p>Per-card stability and difficulty · {(FSRS_DESIRED_RETENTION * 100).toFixed(0)}% desired retention · adaptive learning steps.</p></div>
        </aside>
      </div>}

      {tab === "today" && studyMode && <section className="tw-review-study">
        <div className="tw-review-study-top"><button type="button" onClick={() => { setStudyMode(false); setRevealed(false); setRecallConfidence("unsure"); }}>← Exit session</button><span>REVIEW SESSION</span><b>{activeCard ? Math.min(sessionReviewed + 1, sessionTotal) : sessionTotal} / {sessionTotal}</b></div>
        {activeCard ? <div className="tw-review-flashcard">
          <div className="tw-review-card-meta"><span>{activeCard.state === "new" ? "NEW CARD" : "SCHEDULED REVIEW"}</span><span>{activeCard.tags.slice(0, 3).join(" · ")}</span></div>
          {activeCard.anki && activeDeck ? <AnkiCardRenderer
            card={activeCard}
            deck={activeDeck}
            media={activeDeckMedia}
            revealed={revealed}
            getMediaUrl={(item) => ankiImportService.getMediaUrl(item)}
          /> : <div className="tw-review-card-content"><span className="tw-review-card-label">{revealed ? "ANSWER" : "QUESTION"}</span><h2>{revealed ? activeCard.answer : activeCard.prompt}</h2></div>}
          {activeCard.sourcePath && <button type="button" className="tw-review-source-link" onClick={() => onOpenNote(activeCard.sourcePath!)}>↗ Open linked note</button>}
          {!revealed ? <button type="button" className="tw-review-reveal" onClick={() => setRevealed(true)}>Reveal answer <span>↵</span></button> : <div className="tw-review-rating">
            <div className="tw-review-rating-caption">HOW WELL DID YOU REMEMBER?</div>
            <div className="tw-review-confidence">
              <span>RECALL CONFIDENCE</span>
              {([
                ["guess", "I guessed"],
                ["unsure", "Not sure"],
                ["sure", "I knew it"]
              ] as Array<[ReviewConfidence, string]>).map(([value, label]) => <button type="button" key={value} className={recallConfidence === value ? "is-selected" : ""} aria-pressed={recallConfidence === value} onClick={() => setRecallConfidence(value)}>{label}</button>)}
              <small>{recallConfidence === "guess" ? "A guessed answer is recorded as Again, even if it felt familiar." : recallConfidence === "unsure" ? "Easy is capped at Good when recall was uncertain." : "Your selected FSRS grade is applied as chosen."}</small>
            </div>
            {activeMemoryStats && <div className="tw-review-memory-strip">
              <span><b>STABILITY</b>{formatReviewInterval(activeMemoryStats.stability, "review")}</span>
              <span><b>DIFFICULTY</b>{activeMemoryStats.difficulty.toFixed(1)} / 10</span>
              <span><b>RETRIEVABILITY</b>{Math.round(activeMemoryStats.retrievability * 100)}%</span>
              <span className="tw-review-fsrs-model">{activeMemoryStats.model}</span>
            </div>}
            {RATING_OPTIONS.map((option) => {
              const effectiveRating = resolveConfidenceRating(option.value, recallConfidence);
              const previewLabel = effectiveRating !== option.value
                ? (effectiveRating === "again" ? "Again · " : "Good · ") + (activeSchedulePreview?.[effectiveRating] ?? "—")
                : activeSchedulePreview?.[effectiveRating] ?? "—";
              return <button type="button" key={option.value} className={"tw-review-rating-" + option.value} onClick={() => { void rate(option.value); }}><strong>{option.label}</strong><small>{previewLabel}</small></button>;
            })}
          </div>}
        </div> : <div className="tw-review-session-complete"><span>✦</span><h2>Session complete</h2><p>You have cleared your current review queue.</p><button type="button" className="tw-primary-button" onClick={() => setStudyMode(false)}>Back to Review</button></div>}
      </section>}


      {tab === "library" && <section className="tw-review-library">
        <div className="tw-review-section-heading tw-review-library-heading">
          <div><span>YOUR KNOWLEDGE BASE</span><h2>Card library</h2><small>{librarySortedCards.length.toLocaleString()} of {libraryProjection.cards.length.toLocaleString()} cards · {libraryProjection.fieldNames.length} Anki fields</small></div>
          <div className="tw-review-library-tools"><button type="button" className="tw-secondary-button" onClick={() => importInputRef.current?.click()}>↥ Import .apkg</button><button type="button" className="tw-secondary-button" onClick={beginCreate}>＋ Add card</button></div>
        </div>

        <div className="tw-review-browser-toolbar">
          <label className="tw-review-browser-search">
            <span>SEARCH CARDS</span>
            <input value={librarySearch} onChange={(event) => { setLibrarySearch(event.target.value); setSelectedLibraryCards([]); }} placeholder="Search text or try is:new, tag:biology, deck:science…" />
          </label>
          <button type="button" className={`tw-secondary-button tw-review-columns-toggle ${libraryColumnsOpen ? "is-active" : ""}`} onClick={() => setLibraryColumnsOpen((open) => !open)}>Columns <span>▤</span></button>
        </div>
        <div className="tw-review-browser-hints"><span>QUERY</span><code>is:new</code><code>tag:biology</code><code>deck:science</code><code>field:Front=cell</code><code>prop:reps&gt;10</code><button type="button" onClick={() => { setLibrarySearch(""); setSelectedLibraryCards([]); }}>Clear search</button></div>

        {libraryColumnsOpen && <section className="tw-review-columns-panel">
          <div className="tw-review-columns-panel-head"><strong>VISIBLE COLUMNS</strong><button type="button" onClick={() => setLibraryVisibleColumns(defaultLibraryColumnKeys)}>Reset</button></div>
          <div className="tw-review-columns-options">
            {libraryColumnOptions.map((option) => <label key={option.key}><input type="checkbox" checked={visibleLibraryColumnKeys.includes(option.key)} disabled={option.key === "card"} onChange={() => toggleLibraryColumn(option.key)} /><span>{option.label}</span><small>{option.group}</small></label>)}
          </div>
        </section>}

        <div className="tw-review-library-filterbar">
          <label className="tw-review-library-filter"><span>DECK VIEW</span><select value={selectedLibraryDeck} onChange={(event) => { setSelectedLibraryDeck(event.target.value); setSelectedLibraryCards([]); setLibraryVisibleColumns(null); }}>
            <option value="all">All decks · {cards.length}</option>
            {hasNativeLibraryCards && <option value="native">Achernus cards · {cards.filter((card) => !card.anki && !card.sourceDeckId).length}</option>}
            {libraryDeckOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select></label>
          <div className="tw-review-library-filter-meta"><span>{librarySortedCards.length.toLocaleString()} results</span>{selectedLibraryPackage && <button type="button" className="tw-review-deck-remove" onClick={() => { void deleteAnkiDeck(selectedLibraryPackage); }}>Remove imported deck</button>}</div>
        </div>

        {selectedLibraryCardCount > 0 && <div className="tw-review-bulk-toolbar">
          <strong>{selectedLibraryCardCount} selected</strong>
          <button type="button" onClick={() => { void bulkSetLibrarySuspended(true); }}>Suspend</button>
          <button type="button" onClick={() => { void bulkSetLibrarySuspended(false); }}>Resume</button>
          <button type="button" className="is-danger" onClick={() => { void bulkDeleteLibraryCards(); }}>Delete</button>
          <button type="button" className="is-clear" onClick={() => setSelectedLibraryCards([])}>Clear selection</button>
        </div>}

        {librarySortedCards.length ? <div className="tw-review-table-wrap">
          <table className="tw-review-data-table">
            <thead><tr>
              <th className="tw-review-table-select"><input type="checkbox" aria-label="Select all visible cards" checked={allVisibleLibraryCardsSelected} onChange={toggleAllLibraryCards} /></th>
              {visibleLibraryColumnKeys.map((key) => {
                const option = libraryColumnOptions.find((item) => item.key === key);
                const sortable = key === "card" || key === "deck" || key === "status" || key.startsWith("field:") || ["tags","due","reps","lapses","lastReview","stability","difficulty","retrievability"].includes(key);
                return <th key={key}><button type="button" disabled={!sortable} onClick={() => sortLibraryBy(key)}>{option?.label ?? key}{librarySort === key ? (librarySortDirection === "asc" ? " ↑" : " ↓") : ""}</button></th>;
              })}
              <th>Actions</th>
            </tr></thead>
            <tbody>{librarySortedCards.map((card) => {
              const sourceDeck = card.sourceDeckId ?? card.anki?.deckId;
              const sourcePackage = sourceDeck ? decks.find((deck) => deck.id === sourceDeck) : null;
              const noteType = sourcePackage?.noteTypes.find((item) => item.id === card.anki?.noteTypeId);
              const nativeCard = !card.anki && !card.sourceDeckId;
              const dueLabel = card.state === "new" ? "New" : card.state === "suspended" ? "Paused" : new Date(card.dueAt).toLocaleDateString();
              const memoryStats = visibleLibraryColumnKeys.some((key) => ["stability", "difficulty", "retrievability"].includes(key)) ? service.getMemoryStats(card, now) : null;
              const cellContent = (key: string) => {
                if (key === "card") return <div className="tw-review-table-card"><button type="button" onClick={() => setPreviewLibraryCardId(card.id)}>{card.anki?.templateName || card.title}</button><small>{card.anki ? noteType?.name ?? "Anki note" : "Achernus card"}</small></div>;
                if (key === "deck") return <span className="tw-review-table-deck">{card.anki?.sourceDeckName ?? "Achernus"}</span>;
                if (key === "status") return <span className={`tw-review-state state-${card.state}`}>{stateLabel(card.state)}</span>;
                if (key.startsWith("field:")) {
                  const field = key.slice(6);
                  const value = card.anki?.fields[field] ?? "";
                  const display = formatReviewLibraryFieldPreview(value);
                  return <div className="tw-review-table-field" title={formatReviewLibraryFieldPreview(value, 5000)}>{nativeCard ? "—" : display || "—"}</div>;
                }
                if (key === "question") return <div className="tw-review-table-field" title={nativeCard ? card.prompt : ""}>{nativeCard ? card.prompt : "—"}</div>;
                if (key === "answer") return <div className="tw-review-table-field" title={nativeCard ? card.answer : ""}>{nativeCard ? card.answer : "—"}</div>;
                if (key === "tags") return <div className="tw-review-table-tags">{card.tags.map((tag) => <span key={card.id + "-" + tag}>{tag}</span>)}</div>;
                if (key === "skillArea") return <span className="tw-review-skill-chip">{card.skillArea || "Unassigned"}</span>;
                if (key === "due") return <div className="tw-review-table-schedule"><strong>{dueLabel}</strong><small>{card.repetitions} reviews</small></div>;
                if (key === "reps") return String(card.repetitions);
                if (key === "lastReview") return card.lastReviewedAt ? new Date(card.lastReviewedAt).toLocaleDateString() : "—";
                if (key === "lapses") return String(card.lapses);
                if (key === "stability") return formatReviewInterval(memoryStats?.stability ?? 0, "review");
                if (key === "difficulty") return (memoryStats?.difficulty ?? 0).toFixed(1) + " / 10";
                if (key === "retrievability") return Math.round((memoryStats?.retrievability ?? 0) * 100) + "%";
                return "—";
              };
              return <tr key={card.id} className={selectedLibraryCards.includes(card.id) ? "is-selected" : ""}>
                <td className="tw-review-table-select"><input type="checkbox" aria-label={"Select " + card.title} checked={selectedLibraryCards.includes(card.id)} onChange={() => toggleLibraryCard(card.id)} /></td>
                {visibleLibraryColumnKeys.map((key) => <td key={key}>{cellContent(key)}</td>)}
                <td><div className="tw-review-library-actions"><button type="button" onClick={() => beginEdit(card)}>Edit</button><button type="button" onClick={() => { void toggleSuspended(card); }}>{card.state === "suspended" ? "Resume" : "Suspend"}</button><button type="button" className="is-danger" onClick={() => { void deleteCard(card); }}>Delete</button></div></td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <div className="tw-review-empty"><span>✧</span><h3>{libraryProjection.cards.length === 0 ? (selectedLibraryDeck === "all" ? "Your library is waiting." : "This deck is empty.") : "No cards match your search."}</h3><p>{libraryProjection.cards.length === 0 ? (selectedLibraryDeck === "all" ? "Import an Anki deck or create your first Achernus card." : "Choose another deck or import cards into this workspace.") : "Try a shorter search or remove one of the query operators."}</p><button type="button" className="tw-primary-button" onClick={() => { setLibrarySearch(""); setSelectedLibraryDeck("all"); }}>{libraryProjection.cards.length === 0 && selectedLibraryDeck === "all" ? "Clear search" : "Show all cards"}</button></div>}
      </section>}


      {selectedPreviewCard && <div className="tw-review-preview-overlay" role="presentation" onClick={() => setPreviewLibraryCardId(null)}>
        <section className="tw-review-preview-dialog" role="dialog" aria-modal="true" aria-label="Card details" onClick={(event) => event.stopPropagation()}>
          <header><div><span>CARD INSPECTOR</span><h2>{selectedPreviewCard.title}</h2><small>{selectedPreviewCard.anki?.sourceDeckName ?? "Achernus"} · {selectedPreviewCard.anki?.templateName ?? "Native card"}</small></div><button type="button" aria-label="Close preview" onClick={() => setPreviewLibraryCardId(null)}>×</button></header>
          <div className="tw-review-preview-meta"><span className={`tw-review-state state-${selectedPreviewCard.state}`}>{stateLabel(selectedPreviewCard.state)}</span><span>{selectedPreviewCard.repetitions} reviews</span><span>{selectedPreviewCard.lapses} lapses</span><span>Due: {selectedPreviewCard.state === "new" ? "New" : selectedPreviewCard.state === "suspended" ? "Paused" : new Date(selectedPreviewCard.dueAt).toLocaleString()}</span></div>
          {selectedPreviewMemoryStats && <div className="tw-review-inspector-memory">
            <div><span>MODEL</span><strong>{selectedPreviewMemoryStats.model}</strong></div>
            <div><span>STABILITY</span><strong>{formatReviewInterval(selectedPreviewMemoryStats.stability, "review")}</strong></div>
            <div><span>DIFFICULTY</span><strong>{selectedPreviewMemoryStats.difficulty.toFixed(1)} / 10</strong></div>
            <div><span>RETRIEVABILITY</span><strong>{Math.round(selectedPreviewMemoryStats.retrievability * 100)}%</strong></div>
            <div><span>MIGRATION</span><strong>{selectedPreviewMemoryStats.migration}</strong></div>
          </div>}
          {selectedPreviewCard.anki ? <div className="tw-review-preview-fields">
            {Object.entries(selectedPreviewCard.anki.fields).map(([field, value]) => <article key={field}><span>{field}</span><p>{formatReviewLibraryFieldPreview(value, 10000) || "—"}</p></article>)}
          </div> : <div className="tw-review-preview-fields"><article><span>Question</span><p>{selectedPreviewCard.prompt}</p></article><article><span>Answer</span><p>{selectedPreviewCard.answer}</p></article></div>}
          {selectedPreviewCard.skillArea && <div className="tw-review-inspector-skill"><span>SKILL AREA</span><strong>{selectedPreviewCard.skillArea}</strong></div>}
          <div className="tw-review-preview-tags">{selectedPreviewCard.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
          <footer><button type="button" className="tw-secondary-button" onClick={() => { beginEdit(selectedPreviewCard); setPreviewLibraryCardId(null); }}>Edit card</button><button type="button" className="tw-primary-button" onClick={() => { void toggleSuspended(selectedPreviewCard); setPreviewLibraryCardId(null); }}>{selectedPreviewCard.state === "suspended" ? "Resume" : "Suspend"}</button></footer>
        </section>
      </div>}



      {tab === "radar" && <section className="tw-review-radar">
        <div className="tw-review-section-heading tw-review-radar-heading">
          <div><span>COMPETENCY INTELLIGENCE</span><h2>Skill Radar</h2><small>Knowledge ownership adjusted by FSRS retrievability · dashed contour shows seven days ago</small></div>
          <label className="tw-review-radar-scope"><span>KNOWLEDGE SCOPE</span><select value={radarScope} onChange={(event) => setRadarScope(event.target.value)}>{radarScopeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        </div>
        <div className="tw-review-radar-summary">
          <div><span>SKILL AREAS</span><strong>{radarData.areas.length}</strong><small>Defined through card assignments</small></div>
          <div><span>TESTED AREAS</span><strong>{radarData.testedAreas}</strong><small>At least one reviewed card</small></div>
          <div><span>ASSIGNED CARDS</span><strong>{radarData.assignedCards}</strong><small>Of {radarData.totalCards} cards in this scope</small></div>
          <div><span>UNASSIGNED</span><strong>{radarData.unassignedCards}</strong><small>Cards without a skill area</small></div>
        </div>
        {radarData.weakestTested && <div className="tw-review-radar-focus">
          <span>LOWEST TESTED COMPETENCY</span><strong>{radarData.weakestTested.label}</strong><b>{radarData.weakestTested.score}%</b>
          <small>{radarData.weakestTested.testedCards} of {radarData.weakestTested.totalCards} assigned cards have review history. Prioritize this area in your next session.</small>
        </div>}
        <div className="tw-review-radar-layout">
          <div className="tw-review-radar-chart-panel">
            <div className="tw-review-radar-panel-heading"><span>MASTERY PROFILE</span><small>0–100 · live memory estimate</small></div>
            {radarData.areas.length >= 3 ? <svg className="tw-review-radar-svg" viewBox="0 0 360 290" role="img" aria-label="Skill mastery radar chart">
              {radarGuidePoints.map((points, index) => <polygon key={index} className="tw-review-radar-grid" points={points} />)}
              {radarData.areas.map((area, index) => {
                const [x, y] = radarPoint(100, index);
                return <line key={area.id} className="tw-review-radar-spoke" x1={radarCenterX} y1={radarCenterY} x2={x} y2={y} />;
              })}
              {radarBeforePoints && <polygon className="tw-review-radar-before" points={radarBeforePoints} />}
              <polygon className="tw-review-radar-current" points={radarCurrentPoints} />
              {radarData.areas.map((area, index) => {
                const [x, y] = radarPoint(area.score, index);
                const [lx, ly] = radarPoint(119, index);
                const anchor = lx < radarCenterX - 10 ? "end" : lx > radarCenterX + 10 ? "start" : "middle";
                return <g key={area.id}>
                  <title>{area.label}: {area.score}%</title>
                  <circle className="tw-review-radar-point" cx={x} cy={y} r="3.2" />
                  <text className="tw-review-radar-label" x={lx} y={ly} textAnchor={anchor}>{area.label.length > 17 ? area.label.slice(0, 16) + "…" : area.label}</text>
                </g>;
              })}
            </svg> : <div className="tw-review-radar-no-chart"><span>✧</span><strong>{radarData.areas.length ? "Build your radar" : "No skill areas mapped yet"}</strong><p>{radarData.areas.length ? "Add at least three distinct skill areas to see a competency shape. You can still inspect the scores in the list." : "Edit a card and assign a Skill area. Reuse the same area label across cards that test the same capability."}</p></div>}
            <div className="tw-review-radar-legend"><span><i className="is-current" /> Current mastery</span><span><i className="is-before" /> Seven days ago</span></div>
          </div>
          <div className="tw-review-radar-list-panel">
            <div className="tw-review-radar-panel-heading"><span>COMPETENCY BREAKDOWN</span><small>{radarData.areas.length} areas</small></div>
            {radarData.areas.length ? radarData.areas.map((area) => <article className="tw-review-radar-area" key={area.id}>
              <div className="tw-review-radar-area-top"><strong>{area.label}</strong><b>{area.score}%</b></div>
              <div className="tw-review-radar-track"><span style={{ width: area.score + "%" }} /></div>
              <small>{area.testedCards}/{area.totalCards} cards tested · {area.reviewCount} reviews{area.before === null ? "" : " · " + (area.score >= area.before ? "+" : "") + (area.score - area.before) + " pts / 7d"}</small>
              {area.testedCards === 0 && <em>Not tested yet</em>}
            </article>) : <p className="tw-review-muted">Skill areas appear here when cards are assigned to them.</p>}
          </div>
        </div>

        <div className="tw-review-memory-map">
          <div className="tw-review-radar-panel-heading"><span>NOTE MEMORY MAP</span><small>{memoryMap.notes.length} linked notes · {memoryMap.unlinkedCards} unlinked cards</small></div>
          {memoryMap.notes.length ? <div className="tw-review-memory-map-list">{memoryMap.notes.map((note) => {
            const linkedNote = notes.find((item) => item.filePath === note.path);
            const label = linkedNote?.title ?? note.path.split(/[\\/]/).pop() ?? note.path;
            return <article className="tw-review-memory-note" key={note.path}>
              <div className="tw-review-memory-note-main"><strong title={note.path}>{label}</strong><small>{note.dueCards} due · {note.reviewedCards}/{note.totalCards} reviewed · {note.reviewCount} reviews</small></div>
              <div className="tw-review-memory-note-score"><b>{note.score}%</b><span><i style={{ width: note.score + "%" }} /></span></div>
              <button type="button" onClick={() => onOpenNote(note.path)}>Open note ↗</button>
            </article>;
          })}</div> : <div className="tw-review-memory-empty"><strong>No note memory map yet</strong><p>Link Review cards to Vault notes to see which topics are retained, due, or need another pass.</p></div>}
        </div>
        <div className="tw-review-radar-footer">
          <div><strong>How the score works</strong><p>Each card uses the average of its last three FSRS ratings, multiplied by its predicted retrievability today. Unreviewed cards count as zero, so the radar measures coverage as well as performance.</p></div>
          <div><strong>Practical skill evidence</strong><p>This first layer measures review-based knowledge ownership. A separate evidence layer for projects, simulations and hands-on work can be added without inflating this memory score.</p></div>
        </div>
      </section>}

      {tab === "insights" && <section className="tw-review-insights">
        <div className="tw-review-section-heading tw-review-analytics-heading">
          <div><span>LEARNING INTELLIGENCE</span><h2>Insights</h2><small>Activity, retention, card maturity and review behavior</small></div>
          <label className="tw-review-analytics-scope"><span>ANALYTICS SCOPE</span><select value={analyticsScope} onChange={(event) => setAnalyticsScope(event.target.value)}>{analyticsScopeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        </div>
        <div className="tw-review-analytics-periods">
          {[7, 30, 90, 365].map((period) => <button type="button" key={period} className={analyticsPeriod === period ? "is-active" : ""} onClick={() => setAnalyticsPeriod(period)}>{period === 365 ? "1 YEAR" : period + " DAYS"}</button>)}
          <span>{analyticsData.totals.averagePerActiveDay.toFixed(1)} reviews per active day</span>
        </div>
        <div className="tw-review-analytics-tiles">
          <div><span>REVIEWS</span><strong>{analyticsData.totals.reviews.toLocaleString()}</strong><small>{analyticsData.totals.new} new · {analyticsData.totals.learning} learning · {analyticsData.totals.review} review</small></div>
          <div><span>TIME STUDIED</span><strong>{formatReviewStudyTime(analyticsData.trackedTimeMs)}</strong><small>{analyticsData.trackedHistoryAvailable ? formatReviewStudyTime(analyticsData.averageTimeMs ?? 0) + " average per card" : "New sessions will add tracked time"}</small></div>
          <div><span>REVIEW RETENTION</span><strong>{analyticsData.retentionPercent === null ? "—" : analyticsData.retentionPercent + "%"}</strong><small>Review-state cards answered without Again</small></div>
          <div><span>CURRENT STREAK</span><strong>{analyticsData.streak.current} days</strong><small>Best streak: {analyticsData.streak.best} days</small></div>
          <div><span>ACTIVE DAYS</span><strong>{analyticsData.totals.activeDays}</strong><small>Of the selected {analyticsPeriod}-day range</small></div>
          <div><span>LEARNING ACCURACY</span><strong>{analyticsData.learningSuccessPercent === null ? "—" : analyticsData.learningSuccessPercent + "%"}</strong><small>New and learning cards answered without Again</small></div>
        </div>

        <div className="tw-review-analytics-panel">
          <div className="tw-review-analytics-panel-heading"><strong>ACTIVITY</strong><span>Last 20 weeks · reviews per day</span></div>
          <div className="tw-review-activity-grid" role="img" aria-label="20-week review activity calendar">
            {analyticsData.heatmap.map((day) => <span key={day.key} title={day.key + " · " + day.count + " reviews"} className={day.future ? "is-future" : day.count ? "has-activity" : "is-empty"} style={{ opacity: day.count ? 0.18 + Math.min(day.count, 12) * 0.065 : 0.07 }} />)}
          </div>
          <div className="tw-review-activity-legend"><span>Less</span>{[0, 1, 2, 3, 4].map((level) => <i key={level} className={"level-" + level} />)}<span>More</span><small>{analyticsData.heatmap.filter((day) => day.count > 0).length} active days in view</small></div>
        </div>

        <div className="tw-review-analytics-panel">
          <div className="tw-review-analytics-panel-heading"><strong>{analyticsPeriod > 90 ? "REVIEWS PER WEEK" : "REVIEWS PER DAY"}</strong><span>New · learning · review</span></div>
          <div className="tw-review-bars-scroll"><div className="tw-review-bars">
            {analyticsData.series.map((day) => <div className="tw-review-bar-column" key={day.key} title={day.key + " · " + day.total + " reviews"}>
              <div className="tw-review-bar-track">
                <div className="tw-review-bar-stack" style={{ height: (day.total ? Math.max(3, day.total / analyticsMaxCount * 100) : 0) + "%" }}>
                  {day.review > 0 && <i className="is-review" style={{ height: day.review / day.total * 100 + "%" }} />}
                  {day.learning > 0 && <i className="is-learning" style={{ height: day.learning / day.total * 100 + "%" }} />}
                  {day.new > 0 && <i className="is-new" style={{ height: day.new / day.total * 100 + "%" }} />}
                </div>
              </div>
              <small>{analyticsPeriod > 90 ? new Date(day.timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : day.timestamp && new Date(day.timestamp).getDate() % (analyticsPeriod <= 7 ? 1 : 7) === 1 ? new Date(day.timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : ""}</small>
            </div>)}
          </div></div>
          <div className="tw-review-analytics-legend"><span><i className="is-new" /> New</span><span><i className="is-learning" /> Learning</span><span><i className="is-review" /> Review</span></div>
        </div>

        <div className="tw-review-analytics-two-col">
          <div className="tw-review-analytics-panel">
            <div className="tw-review-analytics-panel-heading"><strong>ANSWER BUTTONS</strong><span>Selected response</span></div>
            {(["learning", "review"] as const).map((phase) => {
              const counts = analyticsData.ratingDistribution[phase];
              const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
              return <div className="tw-review-rating-breakdown" key={phase}>
                <div className="tw-review-rating-breakdown-heading"><strong>{phase === "learning" ? "NEW + LEARNING" : "REVIEW CARDS"}</strong><span>{total} answers</span></div>
                {RATING_OPTIONS.map((option) => <div className="tw-review-rating-breakdown-row" key={option.value}>
                  <span className={"rating-" + option.value}>{option.label}</span><div><i className={"is-" + option.value} style={{ width: (total ? counts[option.value] / total * 100 : 0) + "%" }} /></div><b>{counts[option.value]}</b>
                </div>)}
              </div>;
            })}
            <div className="tw-review-confidence-summary">
              <span>CONFIDENCE SIGNALS</span>
              <strong>{analyticsData.confidenceDistribution.guess} guessed</strong>
              <strong>{analyticsData.confidenceDistribution.unsure} unsure</strong>
              <strong>{analyticsData.confidenceDistribution.sure} certain</strong>
              <strong>{analyticsData.confidenceDistribution.unknown} untracked</strong>
            </div>
          </div>
          <div className="tw-review-analytics-panel">
            <div className="tw-review-analytics-panel-heading"><strong>CARD MATURITY</strong><span>Current library</span></div>
            <div className="tw-review-maturity-grid">
              {([
                ["new", "New", "Not yet introduced"],
                ["learning", "Learning", "Short-term steps"],
                ["young", "Young", "Review interval under 21 days"],
                ["mature", "Mature", "Review interval 21+ days"],
                ["suspended", "Suspended", "Excluded from active queue"]
              ] as Array<[keyof typeof analyticsData.maturity, string, string]>).map(([key, label, description]) => <div key={key}><strong>{analyticsData.maturity[key]}</strong><span>{label}</span><small>{description}</small></div>)}
            </div>
          </div>
        </div>

        <div className="tw-review-analytics-panel">
          <div className="tw-review-analytics-panel-heading"><strong>7-DAY REVIEW FORECAST</strong><span>Scheduled learning + review cards</span></div>
          <div className="tw-review-forecast-grid">
            {analyticsData.forecast.map((day) => <div key={day.key}>
              <span>{new Date(day.timestamp).toLocaleDateString(undefined, { weekday: "short" })}</span>
              <strong>{day.total}</strong>
              <div className="tw-review-forecast-track"><i className="is-learning" style={{ height: (day.total ? day.learning / day.total * 100 : 0) + "%" }} /><i className="is-review" style={{ height: (day.total ? day.review / day.total * 100 : 0) + "%" }} /></div>
              <small>{new Date(day.timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small>
            </div>)}
          </div>
        </div>

        <div className="tw-review-analytics-panel">
          <div className="tw-review-analytics-panel-heading"><strong>MOST FORGOTTEN CARDS</strong><span>Ranked by FSRS lapses</span></div>
          {analyticsData.hardestCards.length ? analyticsData.hardestCards.map((item) => <article className="tw-review-hardest-row" key={item.cardId}>
            <div><strong>{item.title}</strong><small>{item.lapses} lapses · {item.skillArea || "No skill area"}{item.stability === null ? "" : " · " + item.stability.toFixed(1) + "d stability"}</small></div>
            <div><b>{item.lapses}</b>{item.sourcePath && <button type="button" onClick={() => onOpenNote(item.sourcePath!)}>Open note</button>}<button type="button" onClick={() => { const card = cards.find((entry) => entry.id === item.cardId); if (card) beginEdit(card); }}>Edit</button></div>
          </article>) : <p className="tw-review-muted">No cards have recorded lapses in this scope.</p>}
        </div>

        <div className="tw-review-history">
          <div className="tw-review-history-heading">RECENT ACTIVITY <span>{logs.length} records loaded</span></div>
          {logs.slice(0, 12).map((log) => {
            const card = cards.find((item) => item.id === log.cardId);
            return <div className="tw-review-history-row" key={log.id}><span className={"rating-" + log.rating}>{log.rating.toUpperCase()}</span><strong>{card?.title ?? "Deleted card"}</strong><time>{new Date(log.reviewedAt).toLocaleString()}</time><small>{formatFsrsDue(log.nextDueAt - log.reviewedAt)}</small></div>;
          })}
          {!logs.length && <p className="tw-review-muted">Your review history will appear here after your first session.</p>}
        </div>

        <div className="tw-review-leech-clinic">
          <div className="tw-review-history-heading">LEECH CLINIC <span>{leechCards.length} needs attention</span></div>
          <p className="tw-review-leech-intro">Cards with repeated lapses are separated from ordinary due reviews. Consider repairing the explanation or splitting a difficult concept before repeating it.</p>
          {leechCards.length ? leechCards.slice(0, 12).map((item) => <article className="tw-review-leech-row" key={item.card.id}>
            <div><strong>{item.card.title}</strong><small>{item.lapses} lapses · {item.card.skillArea || item.card.tags.slice(0, 2).join(" · ") || "No skill area"} · {item.recentRatings.map((rating) => rating.toUpperCase()).join(" / ")}</small></div>
            <div className="tw-review-leech-actions"><button type="button" onClick={() => beginEdit(item.card)}>Edit card</button>{item.card.sourcePath && <button type="button" onClick={() => onOpenNote(item.card.sourcePath!)}>Open note</button>}</div>
          </article>) : <div className="tw-review-memory-empty"><strong>No recurring problem cards</strong><p>Cards that accumulate four or more lapses without two consecutive successful reviews will appear here.</p></div>}
        </div>
      </section>}
    </div>
  );
}




function formatReviewStudyTime(milliseconds: number): string {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return "0s";
  const totalSeconds = Math.round(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours) return hours + "h " + minutes + "m";
  if (minutes) return minutes + "m " + seconds + "s";
  return seconds + "s";
}

function formatReviewLibraryFieldPreview(value: string | undefined, limit = 1200): string {
  const source = String(value ?? "");
  if (!source.trim()) return "";
  const plain = extractAnkiPlainText(source);
  const mediaLabels: string[] = [];
  const addMedia = (kind: string, names: string[]) => {
    for (const name of names) mediaLabels.push("[" + kind + ": " + (name.split(/[\\/]/).pop() || "embedded") + "]");
  };
  addMedia("Image", [...source.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1]));
  addMedia("Audio", [...source.matchAll(/\[sound:([^\]]+)\]/gi)].map((match) => match[1]));
  addMedia("Video", [...source.matchAll(/<(?:video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1]));
  const output = [plain, ...mediaLabels].filter(Boolean).join(" · ") || (/<(?:svg|canvas|audio|video)\b/i.test(source) ? "[Embedded content]" : "");
  return output.length > limit ? output.slice(0, Math.max(0, limit - 1)) + "…" : output;
}

function formatReviewBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}
