import React, { useEffect, useMemo, useState } from "react";
import type { Habit, HabitEntry, HabitException, HabitScheduleRevision, HabitTrackingRevision } from "../core/models/entities";
import type { HabitScheduleProjection } from "../domain/habits/habit-scheduling.mjs";
import { HabitService } from "../domain/habits/HabitService";

type InsightsMode = "history" | "analytics";
type PeriodDays = 7 | 30 | 90 | 365;
interface InsightRow {
  habit: Habit;
  today: string;
  startDate: string;
  endDate: string;
  entries: HabitEntry[];
  exceptions: HabitException[];
  tracking: HabitTrackingRevision[];
  schedule: HabitScheduleRevision;
  projection: HabitScheduleProjection;
}
interface HabitMetrics {
  expected: number;
  completed: number;
  entries: number;
  completionRate: number;
  frequency: number;
  weekday: Array<{ day: string; expected: number; completed: number; rate: number }>;
  currentWeekly: { progress: number; target: number; sessions: number } | null;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function HabitInsights({ service, mode }: { service: HabitService; mode: InsightsMode }) {
  const [period, setPeriod] = useState<PeriodDays>(mode === "history" ? 90 : 30);
  const [customRange, setCustomRange] = useState(false);
  const [customStart, setCustomStart] = useState(() => addDays(todayLocal(), -29));
  const [customEnd, setCustomEnd] = useState(todayLocal());
  const [rows, setRows] = useState<InsightRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [habitFilter, setHabitFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedDate, setSelectedDate] = useState(todayLocal());

  useEffect(() => {
    setPeriod(mode === "history" ? 90 : 30);
    setCustomRange(false);
    setHabitFilter("all");
    setCategoryFilter("all");
  }, [mode]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const applyCustomRange = mode === "analytics" && customRange;
        if (applyCustomRange && (customStart > customEnd || customEnd > todayLocal())) {
          throw new Error("Choose a valid date range ending today or earlier.");
        }
        const habits = await service.list({ includeArchived: true });
        const nextRows = await Promise.all(habits.map(async (habit) => {
          const definition = await service.getDefinition(habit.id);
          const today = dateInTimeZone(definition.schedule.timeZone || "UTC");
          const endDate = applyCustomRange ? (customEnd < today ? customEnd : today) : today;
          const startDate = applyCustomRange ? customStart : addDays(today, -(period - 1));
          if (endDate < startDate) return null;
          const currentWeekStart = addDays(today, -((isoWeekday(today) - definition.schedule.weekStartsOn + 7) % 7));
          const entriesStartDate = definition.schedule.rule.kind === "weekly-target" && currentWeekStart < startDate ? currentWeekStart : startDate;
          const [entries, exceptions, tracking, projection] = await Promise.all([
            service.listEntries(habit.id, entriesStartDate, endDate),
            service.listExceptions(habit.id),
            service.listTrackingRevisions(habit.id),
            service.getProjection(habit.id, startDate, endDate)
          ]);
          return { habit, today, startDate, endDate, entries, exceptions, tracking, schedule: definition.schedule, projection } satisfies InsightRow;
        }));
        if (mounted) {
          setRows(nextRows.filter((row): row is InsightRow => row !== null));
          setSelectedDate((current) => current < addDays(todayLocal(), -(period - 1)) || current > todayLocal() ? todayLocal() : current);
        }
      } catch (cause) {
        if (mounted) setError(cause instanceof Error ? cause.message : "Could not load habit insights.");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    const unsubscribe = service.subscribe(() => { if (mounted) void load(); });
    return () => { mounted = false; unsubscribe(); };
  }, [service, mode, period, customRange, customStart, customEnd]);

  const visibleRows = useMemo(() => rows.filter((row) => {
    if (habitFilter !== "all" && row.habit.id !== habitFilter) return false;
    if (categoryFilter !== "all" && row.habit.category !== categoryFilter) return false;
    return true;
  }), [rows, habitFilter, categoryFilter]);
  const categories = useMemo(() => [...new Set(rows.map((row) => row.habit.category.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [rows]);
  const allEntries = useMemo(() => visibleRows.flatMap((row) => row.entries.map((entry) => ({ ...entry, habit: row.habit }))).sort((a, b) => b.recordedAt - a.recordedAt), [visibleRows]);
  const calendarDates = useMemo(() => {
    const end = todayLocal();
    const start = addDays(end, -(period - 1));
    return makeDateRange(start, end);
  }, [period, customRange, customStart, mode]);

  const metrics = useMemo(() => visibleRows.map((row) => ({ row, metrics: calculateMetrics(row, customRange ? customStart : undefined) })), [visibleRows, customRange, customStart]);

  if (mode === "history") {
    return <HistoryView
      service={service}
      rows={visibleRows}
      loading={loading}
      error={error}
      period={period}
      setPeriod={setPeriod}
      habitFilter={habitFilter}
      setHabitFilter={setHabitFilter}
      selectedDate={selectedDate}
      setSelectedDate={setSelectedDate}
      dates={calendarDates}
      entries={allEntries}
    />;
  }


  const expected = metrics.reduce((sum, item) => sum + item.metrics.expected, 0);
  const completed = metrics.reduce((sum, item) => sum + item.metrics.completed, 0);
  const entryCount = metrics.reduce((sum, item) => sum + item.metrics.entries, 0);
  const overallRate = expected ? Math.round(completed / expected * 100) : 0;
  const analyticsDays = customRange
    ? Math.max(1, Math.round((Date.parse(customEnd + "T00:00:00Z") - Date.parse(customStart + "T00:00:00Z")) / 86400000) + 1)
    : period;
  const weekdayTotals = WEEKDAYS.map((day, index) => {
    const expectedCount = metrics.reduce((sum, item) => sum + item.metrics.weekday[index].expected, 0);
    const completedCount = metrics.reduce((sum, item) => sum + item.metrics.weekday[index].completed, 0);
    return { day, expected: expectedCount, completed: completedCount, rate: expectedCount ? Math.round(completedCount / expectedCount * 100) : 0 };
  });
  const bestWeekday = weekdayTotals.filter((day) => day.expected > 0).sort((a, b) => b.rate - a.rate || b.completed - a.completed)[0];
  const activityByWeekday = WEEKDAYS.map((day, index) => ({
    day,
    count: visibleRows.reduce((sum, row) => sum + row.entries.filter((entry) => isoWeekday(entry.localDate) === index + 1).length, 0)
  }));
  const maxWeekdayActivity = Math.max(1, ...activityByWeekday.map((item) => item.count));

  return <section className="tw-habits-insights">
    <div className="tw-habits-insights-heading">
      <div><span className="tw-eyebrow">PATTERNS / PERFORMANCE</span><h2>Analytics</h2><p>Understand consistency, frequency and how your routines evolve.</p></div>
      <div className="tw-habits-period-picks" aria-label="Analytics period">
        {([7, 30, 90, 365] as PeriodDays[]).map((days) => <button key={days} type="button" className={!customRange && period === days ? "is-active" : ""} onClick={() => { setCustomRange(false); setPeriod(days); }}>{days === 365 ? "12 mo" : days + "d"}</button>)}
        <button type="button" className={customRange ? "is-active" : ""} onClick={() => setCustomRange(true)}>Custom</button>
      </div>
    </div>
    {customRange && <div className="tw-habits-insights-custom-range">
      <label>From <input type="date" value={customStart} max={customEnd} onChange={(event) => setCustomStart(event.target.value)} /></label>
      <label>To <input type="date" value={customEnd} min={customStart} max={todayLocal()} onChange={(event) => setCustomEnd(event.target.value)} /></label>
    </div>}
    <div className="tw-habits-insights-toolbar">
      <label>Category <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
    </div>
    {error && <div className="tw-error" role="alert">{error}</div>}
    {loading ? <InsightLoading /> : <>
      <div className="tw-habits-kpis tw-habits-insights-kpis">
        <InsightKpi label="SCHEDULE ADHERENCE" value={expected ? overallRate + "%" : "—"} detail={completed + " of " + expected + " completed"} tone="violet" />
        <InsightKpi label="EXPECTED SESSIONS" value={expected} detail="Past scheduled opportunities" tone="blue" />
        <InsightKpi label="RECORDED ENTRIES" value={entryCount} detail="Entries within this period" tone="green" />
        <InsightKpi label="AVERAGE FREQUENCY" value={(entryCount / Math.max(1, analyticsDays / 7)).toFixed(1)} detail="Entries per week" tone="amber" />
      </div>
      <div className="tw-habits-insights-grid">
        <section className="tw-panel tw-habits-insights-panel">
          <div className="tw-habits-section-heading"><div><span className="tw-eyebrow">HABIT BREAKDOWN</span><h2>Consistency by habit</h2><p>Each habit is evaluated against its own schedule.</p></div></div>
          {metrics.length ? <div className="tw-habits-metric-list">{metrics.sort((a, b) => b.metrics.completionRate - a.metrics.completionRate).map(({ row, metrics: item }) => <div className="tw-habits-metric-row" key={row.habit.id}>
            <span className="tw-habit-icon" style={{ "--habit-color": row.habit.color } as React.CSSProperties}>{row.habit.icon}</span>
            <div className="tw-habits-metric-main"><div><strong>{row.habit.name}</strong><small>{item.completed} / {item.expected} expected</small></div><div className="tw-habits-progress-track"><span style={{ width: item.completionRate + "%" }} /></div></div>
            <b>{item.expected ? item.completionRate + "%" : "—"}</b>
          </div>)}</div> : <InsightEmpty text="No habits match this category yet." />}
        </section>
        <section className="tw-panel tw-habits-insights-panel">
          <div className="tw-habits-section-heading"><div><span className="tw-eyebrow">WEEKDAY ANALYSIS</span><h2>When you follow through</h2><p>Completion rate across scheduled days.</p></div></div>
          <div className="tw-habits-weekday-chart">{weekdayTotals.map((day) => <div className="tw-habits-weekday-row" key={day.day}>
            <span>{day.day}</span><div className="tw-habits-weekday-track"><i style={{ width: day.rate + "%" }} /></div><b>{day.expected ? day.rate + "%" : "—"}</b><small>{day.completed}/{day.expected}</small>
          </div>)}</div>
          <div className="tw-habits-insights-footnote">{bestWeekday ? "Strongest day: " + bestWeekday.day + " (" + bestWeekday.rate + "%)." : "No completed schedule history in this period yet."} Rest and excused days are excluded from the denominator.</div>
          <div className="tw-habits-weekday-subheading">RECORDED ACTIVITY</div>
          <div className="tw-habits-weekday-chart">{activityByWeekday.map((day) => <div className="tw-habits-weekday-row is-activity" key={day.day}>
            <span>{day.day}</span><div className="tw-habits-weekday-track"><i style={{ width: (day.count / maxWeekdayActivity * 100) + "%" }} /></div><b>{day.count}</b><small>logs</small>
          </div>)}</div>
        </section>
      </div>
      <section className="tw-panel tw-habits-insights-panel tw-habits-insights-current">
        <div className="tw-habits-section-heading"><div><span className="tw-eyebrow">IN PROGRESS</span><h2>Current weekly targets</h2><p>Flexible weekly goals remain open until their period ends.</p></div></div>
        <div className="tw-habits-current-targets">
          {metrics.filter(({ metrics: item }) => item.currentWeekly).map(({ row, metrics: item }) => <div className="tw-habits-current-target" key={row.habit.id}>
            <span className="tw-habit-icon" style={{ "--habit-color": row.habit.color } as React.CSSProperties}>{row.habit.icon}</span>
            <div><strong>{row.habit.name}</strong><small>{item.currentWeekly!.sessions} / {item.currentWeekly!.target} sessions this week</small><div className="tw-habits-progress-track"><span style={{ width: item.currentWeekly!.progress + "%" }} /></div></div>
            <b>{item.currentWeekly!.progress}%</b>
          </div>)}
          {!metrics.some(({ metrics: item }) => item.currentWeekly) && <InsightEmpty text="No active weekly target is in progress." />}
        </div>
      </section>
    </>}
  </section>;
}

function HistoryView({ service, rows, loading, error, period, setPeriod, habitFilter, setHabitFilter, selectedDate, setSelectedDate, dates, entries }: {
  service: HabitService; rows: InsightRow[]; loading: boolean; error: string | null; period: PeriodDays; setPeriod: (value: PeriodDays) => void;
  habitFilter: string; setHabitFilter: (value: string) => void; selectedDate: string; setSelectedDate: (value: string) => void;
  dates: string[]; entries: Array<HabitEntry & { habit: Habit }>;
}) {
  const [exceptionBusy, setExceptionBusy] = useState<string | null>(null);
  const [exceptionError, setExceptionError] = useState<string | null>(null);
  const markException = async (row: InsightRow, kind: "rest" | "excused") => {
    setExceptionBusy(row.habit.id);
    setExceptionError(null);
    try {
      const weekly = row.projection.weeklyTargets.find((item) => item.periodStart <= selectedDate && item.periodEnd >= selectedDate);
      const occurrence = row.projection.dailyOccurrences.find((item) => item.localDate === selectedDate && item.state === "scheduled");
      if (!weekly && !occurrence) throw new Error("There is no active scheduled occurrence to excuse on this date.");
      const exceptionStart = weekly ? weekly.periodStart : selectedDate;
      const exceptionEnd = weekly ? weekly.periodEnd : selectedDate;
      const periodEntries = await service.listEntries(row.habit.id, exceptionStart, exceptionEnd);
      if (periodEntries.length) {
        throw new Error("This day or weekly period already contains a logged entry; it cannot also be marked as rest or excused.");
      }
      await service.addException({
        id: createId(), habitId: row.habit.id,
        startDate: exceptionStart,
        endDate: exceptionEnd,
        kind, note: "", createdAt: Date.now()
      });
    } catch (cause) {
      setExceptionError(cause instanceof Error ? cause.message : "Could not save this exception.");
    } finally {
      setExceptionBusy(null);
    }
  };
  const removeException = async (row: InsightRow, exception: HabitException) => {
    setExceptionBusy(row.habit.id);
    setExceptionError(null);
    try {
      await service.removeException(exception.id, row.habit.id);
    } catch (cause) {
      setExceptionError(cause instanceof Error ? cause.message : "Could not remove this exception.");
    } finally {
      setExceptionBusy(null);
    }
  };
  const visibleEntries = entries.filter((entry) => entry.localDate >= dates[0] && entry.localDate <= dates[dates.length - 1]);
  const dayCounts = new Map<string, number>();
  visibleEntries.forEach((entry) => dayCounts.set(entry.localDate, (dayCounts.get(entry.localDate) ?? 0) + 1));
  const offset = dates.length ? isoWeekday(dates[0]) - 1 : 0;
  const selectedEntries = visibleEntries.filter((entry) => entry.localDate === selectedDate);
  const selectedRows = rows.map((row) => {
    const occurrence = row.projection.dailyOccurrences.find((item) => item.localDate === selectedDate);
    const exception = row.exceptions.find((item) => item.startDate <= selectedDate && item.endDate >= selectedDate);
    const weekly = row.projection.weeklyTargets.find((item) => item.periodStart <= selectedDate && item.periodEnd >= selectedDate);
    const weeklyEntries = weekly ? row.entries.filter((entry) => entry.localDate >= weekly.periodStart && entry.localDate <= weekly.periodEnd).length : 0;
    return { row, occurrence, exception, weekly, weeklyEntries };
  }).filter((item) => item.occurrence || item.exception || item.weekly || item.row.entries.some((entry) => entry.localDate === selectedDate));

  return <section className="tw-habits-insights">
    <div className="tw-habits-insights-heading">
      <div><span className="tw-eyebrow">ACTIVITY / JOURNAL</span><h2>History</h2><p>A calendar of completed sessions, scheduled days and intentional breaks.</p></div>
      <div className="tw-habits-period-picks" aria-label="History period">
        {([30, 90, 365] as PeriodDays[]).map((days) => <button key={days} type="button" className={period === days ? "is-active" : ""} onClick={() => setPeriod(days)}>{days === 365 ? "12 mo" : days + "d"}</button>)}
      </div>
    </div>
    <div className="tw-habits-insights-toolbar">
      <label>Habit <select value={habitFilter} onChange={(event) => setHabitFilter(event.target.value)}><option value="all">All habits</option>{rows.map((row) => <option key={row.habit.id} value={row.habit.id}>{row.habit.name}</option>)}</select></label>
    </div>
    {error && <div className="tw-error" role="alert">{error}</div>}
    {exceptionError && <div className="tw-error" role="alert">{exceptionError}<button type="button" className="tw-error-dismiss" onClick={() => setExceptionError(null)}>Dismiss</button></div>}
    {loading ? <InsightLoading /> : <>
      <div className="tw-habits-history-grid">
        <section className="tw-panel tw-habits-history-calendar">
          <div className="tw-habits-section-heading"><div><span className="tw-eyebrow">CONSISTENCY MAP</span><h2>Activity calendar</h2><p>Select any day to inspect its entries and schedule.</p></div></div>
          <div className="tw-habits-calendar-weekdays">{WEEKDAYS.map((day) => <span key={day}>{day[0]}</span>)}</div>
          <div className="tw-habits-calendar-grid">
            {Array.from({ length: offset }, (_, index) => <span className="tw-habits-calendar-blank" key={"blank-" + index} />)}
            {dates.map((date) => {
              const count = dayCounts.get(date) ?? 0;
              const isSelected = date === selectedDate;
              const isToday = date === todayLocal();
              return <button type="button" key={date} title={formatDateLong(date) + " · " + count + " entr" + (count === 1 ? "y" : "ies")} className={["tw-habits-calendar-day", count ? "level-" + Math.min(count, 4) : "", isSelected ? "is-selected" : "", isToday ? "is-today" : ""].filter(Boolean).join(" ")} onClick={() => setSelectedDate(date)}><span>{Number(date.slice(-2))}</span></button>;
            })}
          </div>
          <div className="tw-habits-calendar-legend"><span>Less</span><i className="level-0" /><i className="level-1" /><i className="level-2" /><i className="level-3" /><i className="level-4" /><span>More</span></div>
          <div className="tw-habits-history-summary"><strong>{visibleEntries.length}</strong><span>entries in this period</span><strong>{new Set(visibleEntries.map((entry) => entry.localDate)).size}</strong><span>active days</span></div>
        </section>
        <section className="tw-panel tw-habits-history-day">
          <div className="tw-habits-section-heading"><div><span className="tw-eyebrow">DAY DETAILS</span><h2>{formatDateLong(selectedDate)}</h2><p>{selectedEntries.length} recorded {selectedEntries.length === 1 ? "entry" : "entries"}</p></div></div>
          {selectedRows.length ? <div className="tw-habits-history-day-list">{selectedRows.map(({ row, occurrence, exception, weekly, weeklyEntries }) => <div className="tw-habits-history-status" key={row.habit.id}>
            <span className="tw-habit-icon" style={{ "--habit-color": row.habit.color } as React.CSSProperties}>{row.habit.icon}</span>
            <div><strong>{row.habit.name}</strong><small>{exception ? exception.kind + (exception.note ? " · " + exception.note : "") : occurrence ? occurrence.state === "scheduled" ? "Scheduled occurrence" : occurrence.state : weekly ? "Weekly target period" : "Recorded activity"}{weekly ? " · " + weeklyEntries + "/" + weekly.targetCount + " sessions" : ""}</small></div>
            <b className={row.entries.some((entry) => entry.localDate === selectedDate) ? "is-complete" : exception ? "is-neutral" : "is-pending"}>{row.entries.some((entry) => entry.localDate === selectedDate) ? "Logged" : exception ? exception.kind === "rest" ? "Rest" : exception.kind === "excused" ? "Excused" : "Skipped" : "Open"}</b>
            {exception ? <button type="button" className="tw-habits-exception-action" disabled={exceptionBusy === row.habit.id} onClick={() => void removeException(row, exception)}>Undo</button> : (occurrence?.state === "scheduled" || weekly?.state === "active") ? <div className="tw-habits-exception-actions"><button type="button" disabled={exceptionBusy === row.habit.id} onClick={() => void markException(row, "rest")}>Rest</button><button type="button" disabled={exceptionBusy === row.habit.id} onClick={() => void markException(row, "excused")}>Excuse</button></div> : null}
          </div>)}</div> : <InsightEmpty text="No scheduled activity or entries for this date." />}
          {selectedEntries.length > 0 && <div className="tw-habits-history-entry-list">{selectedEntries.map((entry) => <div className="tw-habits-history-entry" key={entry.id}>
            <span className="tw-habit-icon" style={{ "--habit-color": entry.habit.color } as React.CSSProperties}>{entry.habit.icon}</span>
            <div><strong>{entry.habit.name}</strong><small>{entry.note || entry.source + " entry"} · {new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(entry.recordedAt)}</small></div>
            <b>{entry.value === null ? "✓" : Number(entry.value.toFixed(2)) + (entry.unitSnapshot ? " " + entry.unitSnapshot : "")}</b>
          </div>)}</div>}
        </section>
      </div>
      <section className="tw-panel tw-habits-insights-panel tw-habits-history-feed">
        <div className="tw-habits-section-heading"><div><span className="tw-eyebrow">RECENT ACTIVITY</span><h2>Entry log</h2><p>Most recent records first.</p></div></div>
        {visibleEntries.length ? <div className="tw-habits-history-feed-list">{visibleEntries.slice().sort((a, b) => b.recordedAt - a.recordedAt).slice(0, 40).map((entry) => <div className="tw-habits-history-feed-row" key={entry.id}>
          <span className="tw-habit-icon" style={{ "--habit-color": entry.habit.color } as React.CSSProperties}>{entry.habit.icon}</span>
          <div><strong>{entry.habit.name}</strong><small>{formatDateLong(entry.localDate)} · {entry.note || entry.source + " entry"}</small></div>
          <b>{entry.value === null ? "Completed" : Number(entry.value.toFixed(2)) + (entry.unitSnapshot ? " " + entry.unitSnapshot : "")}</b>
        </div>)}</div> : <InsightEmpty text="Your logged sessions will appear here." />}
      </section>
    </>}
  </section>;
}

function calculateMetrics(row: InsightRow, customStart?: string): HabitMetrics {
  const startDate = customStart ?? row.startDate;
  const periodEntries = row.entries.filter((entry) => entry.localDate >= startDate && entry.localDate <= row.today);
  const weekday = WEEKDAYS.map(() => ({ day: "", expected: 0, completed: 0, rate: 0 }));
  let expected = 0;
  let completed = 0;
  const occurrences = row.projection.dailyOccurrences.filter((item) => item.state === "scheduled" && item.localDate >= startDate && item.localDate <= row.today);
  occurrences.forEach((occurrence) => {
    expected += 1;
    const entries = row.entries.filter((entry) => entry.localDate === occurrence.localDate);
    const tracking = trackingForDate(row.tracking, occurrence.localDate);
    const done = tracking ? targetReached(entries, tracking.config) : entries.length > 0;
    if (done) completed += 1;
    const index = isoWeekday(occurrence.localDate) - 1;
    weekday[index].day = WEEKDAYS[index];
    weekday[index].expected += 1;
    if (done) weekday[index].completed += 1;
  });
  const completedPeriods = row.projection.weeklyTargets.filter((target) =>
    target.state === "active" && target.periodEnd <= row.today && target.periodStart >= startDate
  );
  completedPeriods.forEach((target) => {
    expected += target.targetCount;
    const sessions = row.entries.filter((entry) => entry.localDate >= target.periodStart && entry.localDate <= target.periodEnd).length;
    completed += Math.min(sessions, target.targetCount);
  });
  weekday.forEach((item) => { item.rate = item.expected ? Math.round(item.completed / item.expected * 100) : 0; });
  const current = row.projection.weeklyTargets.find((target) => target.state === "active" && target.periodStart <= row.today && target.periodEnd >= row.today);
  const currentSessions = current ? row.entries.filter((entry) => entry.localDate >= current.periodStart && entry.localDate <= row.today).length : 0;
  return {
    expected, completed, entries: periodEntries.length,
    completionRate: expected ? Math.round(completed / expected * 100) : 0,
    frequency: periodEntries.length / Math.max(1, ((Date.parse(row.endDate + "T00:00:00Z") - Date.parse(row.startDate + "T00:00:00Z")) / 86400000 + 1) / 7),
    weekday,
    currentWeekly: current ? { sessions: currentSessions, target: current.targetCount, progress: Math.min(100, Math.round(currentSessions / current.targetCount * 100)) } : null
  };
}

function trackingForDate(revisions: HabitTrackingRevision[], date: string): HabitTrackingRevision | undefined {
  let selected: HabitTrackingRevision | undefined;
  for (const revision of revisions) {
    if (revision.effectiveFrom > date) break;
    selected = revision;
  }
  return selected;
}
function targetReached(entries: HabitEntry[], config: HabitTrackingRevision["config"]): boolean {
  if (!entries.length) return false;
  if (config.mode === "binary") return true;
  if (config.targetValue === null) return true;
  const values = entries.map((entry) => entry.value ?? 0);
  const value = config.aggregation === "max" ? Math.max(...values)
    : config.aggregation === "latest" ? entries.slice().sort((a, b) => a.recordedAt - b.recordedAt)[entries.length - 1]?.value ?? 0
      : values.reduce((sum, item) => sum + item, 0);
  if (config.targetOperator === "at-most") return value <= config.targetValue;
  if (config.targetOperator === "exact") return value === config.targetValue;
  return value >= config.targetValue;
}

function InsightKpi({ label, value, detail, tone }: { label: string; value: string | number; detail: string; tone: string }) {
  return <div className="tw-habits-kpi"><span className={"tw-habits-kpi-icon tone-" + tone}>◈</span><span className="tw-habits-kpi-label">{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}
function InsightEmpty({ text }: { text: string }) { return <div className="tw-habits-empty-inline"><strong>{text}</strong></div>; }
function InsightLoading() { return <div className="tw-habits-loading"><span /><span /><span /></div>; }

function createId(): string { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); }
function todayLocal(): string {
  const date = new Date();
  return dateKey(date);
}
function dateInTimeZone(timeZone: string): string {
  try {
    const values = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((part) => [part.type, part.value]));
    return String(values.year) + "-" + String(values.month) + "-" + String(values.day);
  } catch { return todayLocal(); }
}
function dateKey(date: Date): string {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}
function addDays(date: string, amount: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + amount));
  return value.getUTCFullYear() + "-" + String(value.getUTCMonth() + 1).padStart(2, "0") + "-" + String(value.getUTCDate()).padStart(2, "0");
}
function makeDateRange(start: string, end: string): string[] {
  if (end < start) return [];
  const length = Math.min(3660, Math.round((Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000) + 1);
  return Array.from({ length }, (_, index) => addDays(start, index));
}
function isoWeekday(date: string): number {
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  return day === 0 ? 7 : day;
}
function formatDateLong(date: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
}
