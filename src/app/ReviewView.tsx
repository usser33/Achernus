import React, { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Project, ReviewCard, ReviewDeck, ReviewLog, ReviewMediaFile, ReviewRating } from "../core/models/entities";
import type { VaultNote } from "../domain/notes/VaultNotesService";
import type { ReviewService } from "../domain/review/ReviewService";
import type { AnkiImportService, AnkiImportSummary } from "../domain/review/AnkiImportService";
import { AnkiCardRenderer } from "./review/AnkiCardRenderer";
import { formatReviewInterval } from "../domain/review/spaced-repetition.mjs";
import { buildReviewLibraryDeckOptions, projectReviewLibrary } from "../domain/review/review-library-table.mjs";
import { extractAnkiPlainText } from "../domain/review/anki-template-renderer.mjs";

type ReviewTab = "today" | "library" | "insights";
type AnkiImportPreview = Awaited<ReturnType<AnkiImportService["preview"]>>;
interface Props {
  service: ReviewService;
  ankiImportService: AnkiImportService;
  notes: VaultNote[];
  projects: Project[];
  onOpenNote: (path: string) => void;
}

const RATING_OPTIONS: Array<{ value: ReviewRating; label: string; hint: string }> = [
  { value: "again", label: "Again", hint: "10 min" },
  { value: "hard", label: "Hard", hint: "Difficult" },
  { value: "good", label: "Good", hint: "Remembered" },
  { value: "easy", label: "Easy", hint: "Effortless" }
];

export function ReviewView({ service, ankiImportService, notes, projects, onOpenNote }: Props) {
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [logs, setLogs] = useState<ReviewLog[]>([]);
  const [tab, setTab] = useState<ReviewTab>("today");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [studyMode, setStudyMode] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [sourcePath, setSourcePath] = useState("");
  const [projectId, setProjectId] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [now, setNow] = useState(Date.now());
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionReviewed, setSessionReviewed] = useState(0);
  const [decks, setDecks] = useState<ReviewDeck[]>([]);
  const [selectedLibraryDeck, setSelectedLibraryDeck] = useState("all");
  const [mediaFiles, setMediaFiles] = useState<ReviewMediaFile[]>([]);
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<AnkiImportPreview | null>(null);
  const [importSummary, setImportSummary] = useState<AnkiImportSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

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
      await refresh();
      setTab("library");
    } catch (cause) {
      setImportError(cause instanceof Error ? cause.message : "The Anki deck could not be imported.");
    } finally {
      setImporting(false);
    }
  };

  const deleteAnkiDeck = async (deck: ReviewDeck) => {
    if (!window.confirm(`Remove “${deck.name}” and its imported cards and media from Achernus?`)) return;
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
  const activeDeckId = activeCard?.sourceDeckId ?? activeCard?.anki?.deckId ?? null;
  const activeDeck = activeDeckId ? decks.find((deck) => deck.id === activeDeckId) ?? null : null;
  const activeDeckMedia = activeDeckId ? mediaFiles.filter((media) => media.deckId === activeDeckId) : [];
  const libraryDeckOptions = useMemo(() => buildReviewLibraryDeckOptions(decks), [decks]);
  const libraryProjection = useMemo(() => projectReviewLibrary(cards, decks, selectedLibraryDeck), [cards, decks, selectedLibraryDeck]);
  const selectedLibraryPackage = selectedLibraryDeck.includes("::")
    ? decks.find((deck) => selectedLibraryDeck.startsWith(deck.id + "::")) ?? null
    : null;
  const hasNativeLibraryCards = cards.some((card) => !card.anki && !card.sourceDeckId);
  const dueCount = cards.filter((card) => (card.state === "learning" || card.state === "review") && card.dueAt <= now).length;
  const newCount = cards.filter((card) => card.state === "new").length;
  const learningCount = cards.filter((card) => card.state === "learning").length;
  const reviewedToday = useMemo(() => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    return logs.filter((log) => log.reviewedAt >= date.getTime() && log.reviewedAt <= now).length;
  }, [logs, now]);
  const recentLogs = logs.filter((log) => log.reviewedAt >= now - 30 * 86_400_000);
  const retention = recentLogs.length
    ? Math.round(recentLogs.filter((log) => log.rating !== "again").length / recentLogs.length * 100)
    : 0;

  const resetComposer = () => {
    setComposerOpen(false);
    setEditingId(null);
    setTitle(""); setPrompt(""); setAnswer(""); setSourcePath(""); setProjectId(""); setTagsText("");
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
        tags: tagsText.split(",").map((tag) => tag.trim()).filter(Boolean)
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
      await service.gradeCard(activeCard.id, rating);
      setSessionReviewed((count) => count + 1);
      setRevealed(false);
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
    if (!window.confirm(`Delete “${card.title}” and its review history?`)) return;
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
          <div className="tw-review-kicker"><span className="tw-review-pulse" /> KNOWLEDGE RETENTION SYSTEM</div>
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
          <div className="tw-review-note"><strong>SM-2 SCHEDULER</strong><p>Each answer updates the next interval. Difficult cards return sooner; easy cards move further into the future.</p></div>
        </aside>
      </div>}

      {tab === "today" && studyMode && <section className="tw-review-study">
        <div className="tw-review-study-top"><button type="button" onClick={() => { setStudyMode(false); setRevealed(false); }}>← Exit session</button><span>REVIEW SESSION</span><b>{activeCard ? Math.min(sessionReviewed + 1, sessionTotal) : sessionTotal} / {sessionTotal}</b></div>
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
            {RATING_OPTIONS.map((option) => <button type="button" key={option.value} className={`tw-review-rating-${option.value}`} onClick={() => { void rate(option.value); }}><strong>{option.label}</strong><small>{option.hint}</small></button>)}
          </div>}
        </div> : <div className="tw-review-session-complete"><span>✦</span><h2>Session complete</h2><p>You have cleared your current review queue.</p><button type="button" className="tw-primary-button" onClick={() => setStudyMode(false)}>Back to Review</button></div>}
      </section>}

      {tab === "library" && <section className="tw-review-library">
        <div className="tw-review-section-heading tw-review-library-heading">
          <div><span>YOUR KNOWLEDGE BASE</span><h2>Card library</h2><small>{libraryProjection.cards.length.toLocaleString()} cards · {libraryProjection.fieldNames.length} Anki fields</small></div>
          <div className="tw-review-library-tools"><button type="button" className="tw-secondary-button" onClick={() => importInputRef.current?.click()}>↥ Import .apkg</button><button type="button" className="tw-secondary-button" onClick={beginCreate}>＋ Add card</button></div>
        </div>
        <div className="tw-review-library-filterbar">
          <label className="tw-review-library-filter"><span>DECK VIEW</span><select value={selectedLibraryDeck} onChange={(event) => setSelectedLibraryDeck(event.target.value)}>
            <option value="all">All decks · {cards.length}</option>
            {hasNativeLibraryCards && <option value="native">Achernus cards · {cards.filter((card) => !card.anki && !card.sourceDeckId).length}</option>}
            {libraryDeckOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select></label>
          <div className="tw-review-library-filter-meta"><span>{libraryProjection.cards.length.toLocaleString()} rows</span>{selectedLibraryPackage && <button type="button" className="tw-review-deck-remove" onClick={() => { void deleteAnkiDeck(selectedLibraryPackage); }}>Remove imported deck</button>}</div>
        </div>
        {libraryProjection.cards.length ? <div className="tw-review-table-wrap">
          <table className="tw-review-data-table">
            <thead><tr>
              <th>Card</th><th>Deck</th><th>Status</th>
              {libraryProjection.fieldNames.map((field) => <th key={field}>{field}</th>)}
              {libraryProjection.hasNativeCards && <><th>Question</th><th>Answer</th></>}
              <th>Tags</th><th>Schedule</th><th>Actions</th>
            </tr></thead>
            <tbody>{libraryProjection.cards.map((card) => {
              const sourceDeck = card.sourceDeckId ?? card.anki?.deckId;
              const sourcePackage = sourceDeck ? decks.find((deck) => deck.id === sourceDeck) : null;
              const noteType = sourcePackage?.noteTypes.find((item) => item.id === card.anki?.noteTypeId);
              const nativeCard = !card.anki && !card.sourceDeckId;
              const dueLabel = card.state === "new" ? "New" : card.state === "suspended" ? "Paused" : new Date(card.dueAt).toLocaleDateString();
              return <tr key={card.id}>
                <td className="tw-review-table-card"><strong>{card.anki?.templateName || card.title}</strong><small>{card.anki ? noteType?.name ?? "Anki note" : "Achernus card"}</small></td>
                <td className="tw-review-table-deck">{card.anki?.sourceDeckName ?? "Achernus"}</td>
                <td><span className={`tw-review-state state-${card.state}`}>{stateLabel(card.state)}</span></td>
                {libraryProjection.fieldNames.map((field) => {
                  const value = card.anki?.fields[field] ?? "";
                  const display = formatReviewLibraryFieldPreview(value);
                  return <td key={field}><div className="tw-review-table-field" title={formatReviewLibraryFieldPreview(value, 5000)}>{nativeCard ? "—" : display || "—"}</div></td>;
                })}
                {libraryProjection.hasNativeCards && <><td><div className="tw-review-table-field" title={nativeCard ? card.prompt : ""}>{nativeCard ? card.prompt : "—"}</div></td><td><div className="tw-review-table-field" title={nativeCard ? card.answer : ""}>{nativeCard ? card.answer : "—"}</div></td></>}
                <td><div className="tw-review-table-tags">{card.tags.map((tag) => <span key={card.id + "-" + tag}>{tag}</span>)}</div></td>
                <td className="tw-review-table-schedule"><strong>{dueLabel}</strong><small>{card.repetitions} reps</small></td>
                <td><div className="tw-review-library-actions"><button type="button" onClick={() => beginEdit(card)}>Edit</button><button type="button" onClick={() => { void toggleSuspended(card); }}>{card.state === "suspended" ? "Resume" : "Suspend"}</button><button type="button" className="is-danger" onClick={() => { void deleteCard(card); }}>Delete</button></div></td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <div className="tw-review-empty"><span>✧</span><h3>{selectedLibraryDeck === "all" ? "Your library is waiting." : "This deck is empty."}</h3><p>{selectedLibraryDeck === "all" ? "Import an Anki deck or create your first Achernus card." : "Choose another deck or import cards into this workspace."}</p><button type="button" className="tw-primary-button" onClick={() => selectedLibraryDeck === "all" ? beginCreate() : setSelectedLibraryDeck("all")}>{selectedLibraryDeck === "all" ? "Create first card" : "Show all decks"}</button></div>}
      </section>}

      {tab === "insights" && <section className="tw-review-insights">
        <div className="tw-review-section-heading"><div><span>MEMORY PERFORMANCE</span><h2>Insights</h2></div><span className="tw-review-window">LAST 30 DAYS</span></div>
        <div className="tw-review-insight-grid"><div><span>RETENTION RATE</span><strong>{retention}%</strong><small>Hard, Good + Easy ratings</small></div><div><span>TOTAL REVIEWS</span><strong>{recentLogs.length}</strong><small>Recorded in the last 30 days</small></div><div><span>ACTIVE LIBRARY</span><strong>{cards.filter((card) => card.state !== "suspended").length}</strong><small>Cards not suspended</small></div></div>
        <div className="tw-review-history"><div className="tw-review-history-heading">RECENT ACTIVITY <span>{logs.length} records</span></div>{logs.slice(0, 12).map((log) => {
          const card = cards.find((item) => item.id === log.cardId);
          return <div className="tw-review-history-row" key={log.id}><span className={`rating-${log.rating}`}>{log.rating.toUpperCase()}</span><strong>{card?.title ?? "Deleted card"}</strong><time>{new Date(log.reviewedAt).toLocaleString()}</time><small>{formatReviewInterval(log.intervalDays, log.nextState)}</small></div>;
        })}{!logs.length && <p className="tw-review-muted">Your review history will appear here after your first session.</p>}</div>
      </section>}
    </div>
  );
}



function formatReviewLibraryFieldPreview(value: string | undefined, limit = 1200): string {
  const source = String(value ?? "");
  if (!source.trim()) return "";
  const plain = extractAnkiPlainText(source);
  const mediaLabels: string[] = [];
  const addMedia = (kind: string, names: string[]) => {
    for (const name of names) mediaLabels.push("[" + kind + ": " + (name.split(/[\\\\/]/).pop() || "embedded") + "]");
  };
  addMedia("Image", [...source.matchAll(/<img\\b[^>]*\\bsrc\\s*=\\s*["']([^"']+)["']/gi)].map((match) => match[1]));
  addMedia("Audio", [...source.matchAll(/\\[sound:([^\\]]+)\\]/gi)].map((match) => match[1]));
  addMedia("Video", [...source.matchAll(/<(?:video|source)\\b[^>]*\\bsrc\\s*=\\s*["']([^"']+)["']/gi)].map((match) => match[1]));
  const output = [plain, ...mediaLabels].filter(Boolean).join(" · ") || (/<(?:svg|canvas|audio|video)\\b/i.test(source) ? "[Embedded content]" : "");
  return output.length > limit ? output.slice(0, Math.max(0, limit - 1)) + "…" : output;
}

function formatReviewBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}
