import React, { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { App } from "obsidian";
import { confirmWithModal } from "../platform/obsidian/NativeDialogs";
import type { Habit, HabitScheduleRevision, HabitTrackingConfig, HabitTrackingRevision } from "../core/models/entities";
import type { HabitIsoWeekday, HabitScheduleRule, HabitScheduleProjection } from "../domain/habits/habit-scheduling.mjs";
import { HabitService } from "../domain/habits/HabitService";
import { HabitInsights } from "./HabitInsights";

interface Props {
  app: App;
  service: HabitService;
  initialHabitId?: string | null;
  onInitialHabitHandled?: () => void;
}

type HabitTab = "overview" | "library" | "history" | "analytics";
type ScheduleKind = HabitScheduleRule["kind"];
type EditorState = {
  name: string;
  description: string;
  icon: string;
  color: string;
  category: string;
  trackingMode: "binary" | "measurable";
  metric: "duration" | "quantity" | "numeric";
  unit: string;
  targetValue: string;
  targetOperator: "at-least" | "at-most" | "exact";
  aggregation: "sum" | "latest" | "max";
  scheduleKind: ScheduleKind;
  weekdays: number[];
  timesPerWeek: string;
  intervalEvery: string;
  intervalUnit: "days" | "weeks";
  monthlyDay: string;
  missingDayPolicy: "skip" | "last-day";
  effectiveFrom: string;
  timeZone: string;
  weekStartsOn: HabitIsoWeekday;
};
type HabitWeekCellState = "complete" | "missed" | "today" | "upcoming" | "flexible" | "rest" | "excused" | "skipped" | "unscheduled";
type HabitWeekCell = {
  date: string;
  label: string;
  fullLabel: string;
  state: HabitWeekCellState;
  entryCount: number;
  isCurrent: boolean;
};
type HabitRow = {
  habit: Habit;
  tracking: HabitTrackingRevision;
  schedule: HabitScheduleRevision;
  projection: HabitScheduleProjection;
  entries: Array<{ id: string; localDate: string; recordedAt: number; value: number | null }>;
  trackingHistory: HabitTrackingRevision[];
  todayDate: string;
  historyStart: string;
  scheduledToday: boolean;
  doneToday: boolean;
  todayProgress: string;
  weeklyTarget: { targetCount: number; periodStart: string; periodEnd: string } | null;
  weeklyCount: number;
  weekProgress: number;
  weekSummary: string;
  weekDays: HabitWeekCell[];
};

type OverviewStats = {
  consistencyRate: number;
  consistencyDone: number;
  consistencyExpected: number;
  logs30: number;
  activeDays30: number;
  perfectDays30: number;
  todayDone: number;
  todayExpected: number;
  weeklyDone: number;
  weeklyExpected: number;
  weeklyRate: number;
  heatmap: Array<{ date: string; count: number; level: number }>;
  heatmapTotal: number;
  weekdays: Array<{ label: string; completed: number; expected: number; rate: number; activity: number }>;
  categories: Array<{ name: string; count: number; color: string }>;
  weeklyTrend: Array<{ label: string; count: number }>;
  bestHabit: { name: string; rate: number; completed: number; expected: number } | null;
  averageLogsPerActiveDay: number;
};

const WEEKDAYS = [
  { value: 1, label: "Mon", full: "Monday" },
  { value: 2, label: "Tue", full: "Tuesday" },
  { value: 3, label: "Wed", full: "Wednesday" },
  { value: 4, label: "Thu", full: "Thursday" },
  { value: 5, label: "Fri", full: "Friday" },
  { value: 6, label: "Sat", full: "Saturday" },
  { value: 7, label: "Sun", full: "Sunday" }
];

const CATEGORY_COLORS = ["#9589ff", "#68c9a3", "#75a9ed", "#d8ad6d", "#d18bc0", "#65c6d5"];

function trackingRevisionForDate(revisions: HabitTrackingRevision[], date: string): HabitTrackingRevision | undefined {
  let selected: HabitTrackingRevision | undefined;
  for (const revision of revisions) {
    if (revision.effectiveFrom > date) break;
    selected = revision;
  }
  return selected;
}

function buildOverviewStats(rows: HabitRow[]): OverviewStats {
  const dashboardToday = dateInTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const heatmapStart = addDays(startOfWeek(dashboardToday, 1), -77);
  const periodStartByRow = (row: HabitRow) => addDays(row.todayDate, -29);
  let consistencyExpected = 0;
  let consistencyDone = 0;
  let logs30 = 0;
  const activeDates = new Set<string>();
  const perfectDays = new Map<string, { expected: number; completed: number }>();
  const weekdayTotals = WEEKDAYS.map((day) => ({ label: day.label, completed: 0, expected: 0, rate: 0, activity: 0 }));
  const activityCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  const habitScores: Array<{ name: string; rate: number; completed: number; expected: number }> = [];
  let todayDone = 0;
  let todayExpected = 0;
  let weeklyDone = 0;
  let weeklyExpected = 0;

  rows.forEach((row) => {
    categoryCounts.set(row.habit.category.trim() || "Uncategorized", (categoryCounts.get(row.habit.category.trim() || "Uncategorized") ?? 0) + 1);
    const periodStart = periodStartByRow(row);
    const entryDates = new Map<string, typeof row.entries>();
    row.entries.forEach((entry) => {
      const current = entryDates.get(entry.localDate) ?? [];
      current.push(entry);
      entryDates.set(entry.localDate, current);
      if (entry.localDate >= heatmapStart && entry.localDate <= row.todayDate) {
        activityCounts.set(entry.localDate, (activityCounts.get(entry.localDate) ?? 0) + 1);
      }
      if (entry.localDate >= periodStart && entry.localDate <= row.todayDate) {
        logs30 += 1;
        activeDates.add(entry.localDate);
        weekdayTotals[isoWeekday(entry.localDate) - 1].activity += 1;
      }
    });

    if (row.scheduledToday) {
      todayExpected += 1;
      if (row.doneToday) todayDone += 1;
    }

    if (row.weeklyTarget) {
      weeklyExpected += row.weeklyTarget.targetCount;
      weeklyDone += Math.min(row.weeklyCount, row.weeklyTarget.targetCount);
    }

    let habitExpected = 0;
    let habitCompleted = 0;
    row.projection.dailyOccurrences.forEach((occurrence) => {
      if (occurrence.state !== "scheduled" || occurrence.localDate < periodStart || occurrence.localDate > row.todayDate) return;
      habitExpected += 1;
      const entries = entryDates.get(occurrence.localDate) ?? [];
      const revision = trackingRevisionForDate(row.trackingHistory, occurrence.localDate);
      const completed = revision
        ? isTargetReached(aggregateEntries(entries, revision.config), entries.length, revision.config)
        : entries.length > 0;
      const dayIndex = isoWeekday(occurrence.localDate) - 1;
      weekdayTotals[dayIndex].expected += 1;
      perfectDays.set(occurrence.localDate, {
        expected: (perfectDays.get(occurrence.localDate)?.expected ?? 0) + 1,
        completed: (perfectDays.get(occurrence.localDate)?.completed ?? 0) + (completed ? 1 : 0)
      });
      if (completed) {
        habitCompleted += 1;
        weekdayTotals[dayIndex].completed += 1;
      }
    });

    row.projection.weeklyTargets.forEach((target) => {
      if (target.state !== "active" || target.periodEnd > row.todayDate || target.periodStart < periodStart) return;
      habitExpected += target.targetCount;
      const sessions = row.entries.filter((entry) => entry.localDate >= target.periodStart && entry.localDate <= target.periodEnd).length;
      habitCompleted += Math.min(sessions, target.targetCount);
    });

    consistencyExpected += habitExpected;
    consistencyDone += habitCompleted;
    if (habitExpected > 0) {
      habitScores.push({
        name: row.habit.name,
        rate: Math.round(habitCompleted / habitExpected * 100),
        completed: habitCompleted,
        expected: habitExpected
      });
    }
  });

  weekdayTotals.forEach((day) => { day.rate = day.expected ? Math.round(day.completed / day.expected * 100) : 0; });

  const heatmap = Array.from({ length: 84 }, (_, index) => {
    const date = addDays(heatmapStart, index);
    const count = activityCounts.get(date) ?? 0;
    return { date, count, level: 0 };
  });
  const maxDailyLogs = Math.max(1, ...heatmap.map((day) => day.count));
  heatmap.forEach((day) => { day.level = day.count ? Math.min(4, Math.ceil(day.count / maxDailyLogs * 4)) : 0; });

  const trendStart = addDays(startOfWeek(dashboardToday, 1), -49);
  const weeklyTrend = Array.from({ length: 8 }, (_, index) => {
    const start = addDays(trendStart, index * 7);
    const end = addDays(start, 6);
    const count = [...activityCounts.entries()].reduce((sum, [date, amount]) => sum + (date >= start && date <= end ? amount : 0), 0);
    return { label: index === 7 ? "NOW" : `W-${7 - index}`, count };
  });

  const categoriesRaw = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const categories = categoriesRaw.slice(0, 5).map(([name, count], index) => ({
    name, count, color: CATEGORY_COLORS[index % CATEGORY_COLORS.length]
  }));
  if (categoriesRaw.length > 5) {
    categories.push({
      name: "Other",
      count: categoriesRaw.slice(5).reduce((sum, item) => sum + item[1], 0),
      color: "#778397"
    });
  }

  const perfectDays30 = [...perfectDays.values()].filter((day) => day.expected > 0 && day.completed === day.expected).length;
  const bestHabit = habitScores.sort((a, b) => b.rate - a.rate || b.completed - a.completed)[0] ?? null;
  const weeklyRate = weeklyExpected ? Math.round(weeklyDone / weeklyExpected * 100) : 0;
  return {
    consistencyRate: consistencyExpected ? Math.round(consistencyDone / consistencyExpected * 100) : 0,
    consistencyDone,
    consistencyExpected,
    logs30,
    activeDays30: activeDates.size,
    perfectDays30,
    todayDone,
    todayExpected,
    weeklyDone,
    weeklyExpected,
    weeklyRate: Math.min(100, weeklyRate),
    heatmap,
    heatmapTotal: heatmap.reduce((sum, day) => sum + day.count, 0),
    weekdays: weekdayTotals,
    categories,
    weeklyTrend,
    bestHabit,
    averageLogsPerActiveDay: activeDates.size ? Number((logs30 / activeDates.size).toFixed(1)) : 0
  };
}

export function HabitsView({ app, service, initialHabitId, onInitialHabitHandled }: Props) {
  const [tab, setTab] = useState<HabitTab>("overview");
  const [rows, setRows] = useState<HabitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("active");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<HabitRow | null>(null);
  const [editor, setEditor] = useState<EditorState>(() => createEmptyEditor());
  const [quickValues, setQuickValues] = useState<Record<string, string>>({});
  const [logging, setLogging] = useState<string | null>(null);
  const handledInitialHabitId = useRef<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const habits = await service.list({ includeArchived: true });
      const nextRows: Array<HabitRow | null> = await Promise.all(habits.map(async (habit) => {
        try {
          const definition = await service.getDefinition(habit.id);
          const today = dateInTimeZone(definition.schedule.timeZone);
          const weekStart = startOfWeek(today, definition.schedule.weekStartsOn);
          const weekEnd = addDays(weekStart, 6);
          const historyStart = startOfWeek(addDays(today, -77), 1);
          const [projection, entries, tracking, trackingHistory] = await Promise.all([
            service.getProjection(habit.id, historyStart, weekEnd),
            service.listEntries(habit.id, historyStart, today),
            service.getTrackingRevisionForDate(habit.id, today).catch(() => definition.tracking),
            service.listTrackingRevisions(habit.id)
          ]);
          const occurrence = projection.dailyOccurrences.find((item) => item.localDate === today);
          const todayEntries = entries.filter((entry) => entry.localDate === today);
          const todayValue = aggregateEntries(todayEntries, tracking.config);
          const doneToday = todayEntries.length > 0 && isTargetReached(todayValue, todayEntries.length, tracking.config);
          const target = projection.weeklyTargets.find((item) => item.periodStart === weekStart && item.state === "active") ?? null;
          const weeklyCount = target
            ? entries.filter((entry) => entry.localDate >= target.periodStart && entry.localDate <= target.periodEnd).length
            : 0;
          const weekActivity = buildWeekActivity(projection, entries, weekStart, today);
          return {
            habit,
            tracking,
            trackingHistory,
            todayDate: today,
            historyStart,
            schedule: definition.schedule,
            projection,
            entries,
            weekDays: weekActivity.days,
            weekSummary: weekActivity.summary,
            scheduledToday: Boolean(occurrence && occurrence.state === "scheduled"),
            doneToday,
            todayProgress: tracking.config.mode === "binary"
              ? (doneToday ? "Completed today" : todayEntries.length ? "Logged today" : "Not logged yet")
              : (todayEntries.length ? formatMetric(todayValue, tracking.config.unit) : "No entries today"),
            weeklyTarget: target ? { targetCount: target.targetCount, periodStart: target.periodStart, periodEnd: target.periodEnd } : null,
            weeklyCount,
            weekProgress: weekActivity.progress
          } satisfies HabitRow;
        } catch (cause) {
          console.warn("Achernus: habit could not be loaded", habit.id, cause);
          return null;
        }
      }));
      setRows(nextRows.filter((row): row is HabitRow => row !== null));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load habits.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const habits = await service.list({ includeArchived: true });
        const nextRows: Array<HabitRow | null> = await Promise.all(habits.map(async (habit) => {
          try {
            const definition = await service.getDefinition(habit.id);
            const today = dateInTimeZone(definition.schedule.timeZone);
            const weekStart = startOfWeek(today, definition.schedule.weekStartsOn);
            const weekEnd = addDays(weekStart, 6);
            const historyStart = startOfWeek(addDays(today, -77), 1);
            const [projection, entries, tracking, trackingHistory] = await Promise.all([
              service.getProjection(habit.id, historyStart, weekEnd),
              service.listEntries(habit.id, historyStart, today),
              service.getTrackingRevisionForDate(habit.id, today).catch(() => definition.tracking),
              service.listTrackingRevisions(habit.id)
            ]);
            const occurrence = projection.dailyOccurrences.find((item) => item.localDate === today);
            const todayEntries = entries.filter((entry) => entry.localDate === today);
            const todayValue = aggregateEntries(todayEntries, tracking.config);
            const doneToday = todayEntries.length > 0 && isTargetReached(todayValue, todayEntries.length, tracking.config);
            const target = projection.weeklyTargets.find((item) => item.periodStart === weekStart && item.state === "active") ?? null;
            const weeklyCount = target ? entries.filter((entry) => entry.localDate >= target.periodStart && entry.localDate <= target.periodEnd).length : 0;
            const weekActivity = buildWeekActivity(projection, entries, weekStart, today);
            return {
              habit, tracking, trackingHistory, todayDate: today, historyStart,
              schedule: definition.schedule, projection, entries,
              scheduledToday: Boolean(occurrence && occurrence.state === "scheduled"), doneToday,
              todayProgress: tracking.config.mode === "binary" ? (doneToday ? "Completed today" : "Not logged yet") : (todayEntries.length ? formatMetric(todayValue, tracking.config.unit) : "No entries today"),
              weeklyTarget: target ? { targetCount: target.targetCount, periodStart: target.periodStart, periodEnd: target.periodEnd } : null,
              weeklyCount,
              weekDays: weekActivity.days,
              weekSummary: weekActivity.summary,
              weekProgress: weekActivity.progress
            } satisfies HabitRow;
          } catch (cause) {
            console.warn("Achernus: habit could not be loaded", habit.id, cause);
            return null;
          }
        }));
        if (active) {
          setRows(nextRows.filter((row): row is HabitRow => row !== null));
          setError(null);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load habits.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const unsubscribe = service.subscribe(() => { if (active) void load(); });
    return () => { active = false; unsubscribe(); };
  }, [service]);

  const activeRows = useMemo(() => rows.filter((row) => row.habit.status === "active"), [rows]);
  const scheduledRows = useMemo(() => activeRows.filter((row) => row.scheduledToday), [activeRows]);
  const weeklyRows = useMemo(() => activeRows.filter((row) => row.weeklyTarget), [activeRows]);
  const completedToday = scheduledRows.filter((row) => row.doneToday).length;
  const todayPercent = scheduledRows.length ? Math.round(completedToday / scheduledRows.length * 100) : 0;
  const overviewStats = useMemo(() => buildOverviewStats(activeRows), [activeRows]);
  const totalLogs = overviewStats.logs30;
  const categories = useMemo(() => [...new Set(rows.map((row) => row.habit.category.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [rows]);
  const filteredRows = useMemo(() => rows.filter((row) => {
    const matchesStatus = statusFilter === "all" || row.habit.status === statusFilter;
    const matchesCategory = categoryFilter === "all" || row.habit.category === categoryFilter;
    const normalizedQuery = query.trim().toLowerCase();
    const matchesQuery = !normalizedQuery || `${row.habit.name} ${row.habit.description} ${row.habit.category}`.toLowerCase().includes(normalizedQuery);
    return matchesStatus && matchesCategory && matchesQuery;
  }).sort((a, b) => a.habit.order - b.habit.order || a.habit.name.localeCompare(b.habit.name)), [rows, statusFilter, categoryFilter, query]);

  const openCreate = () => {
    setEditing(null);
    setEditor(createEmptyEditor());
    setError(null);
    setNotice(null);
    setEditorOpen(true);
  };

  const openEdit = async (row: HabitRow) => {
    try {
      const definition = await service.getDefinition(row.habit.id);
      setEditing(row);
      setEditor(editorFromDefinition(definition));
      setError(null);
      setNotice(null);
      setEditorOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this habit.");
    }
  };

  useEffect(() => {
    if (!initialHabitId || loading || handledInitialHabitId.current === initialHabitId) return;
    const target = rows.find((row) => row.habit.id === initialHabitId);
    handledInitialHabitId.current = initialHabitId;
    if (target) {
      setTab("library");
      setStatusFilter("all");
      setCategoryFilter("all");
      setQuery(target.habit.name);
      void openEdit(target);
    }
    onInitialHabitHandled?.();
  }, [initialHabitId, loading, onInitialHabitHandled, rows]);

  const saveHabit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const tracking = buildTrackingConfig(editor);
      const rule = buildScheduleRule(editor);
      if (!editor.name.trim()) throw new Error("Give this habit a name.");

      if (editing) {
        const definition = await service.getDefinition(editing.habit.id);
        await service.update(editing.habit.id, {
          name: editor.name, description: editor.description, icon: editor.icon,
          color: editor.color, category: editor.category
        });
        if (JSON.stringify(tracking) !== JSON.stringify(definition.tracking.config)) {
          await service.changeTracking(editing.habit.id, tracking, editor.effectiveFrom);
        }
        const scheduleChanged =
          JSON.stringify(rule) !== JSON.stringify(definition.schedule.rule) ||
          editor.timeZone !== definition.schedule.timeZone ||
          editor.weekStartsOn !== definition.schedule.weekStartsOn;
        if (scheduleChanged) {
          await service.changeSchedule(editing.habit.id, {
            effectiveFrom: editor.effectiveFrom,
            rule,
            timeZone: editor.timeZone,
            weekStartsOn: editor.weekStartsOn,
            state: definition.schedule.state
          });
        }
        setNotice("Habit updated.");
      } else {
        await service.create({
          name: editor.name, description: editor.description, icon: editor.icon,
          color: editor.color, category: editor.category, tracking,
          schedule: {
            effectiveFrom: editor.effectiveFrom,
            rule,
            timeZone: editor.timeZone,
            weekStartsOn: editor.weekStartsOn,
            state: "active"
          }
        });
        setNotice("Habit created.");
      }
      setEditorOpen(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this habit.");
    } finally {
      setSaving(false);
    }
  };

  const logHabit = async (row: HabitRow, value: number | null = null) => {
    setLogging(row.habit.id);
    setError(null);
    try {
      const today = dateInTimeZone(row.schedule.timeZone);
      const tracking = await service.getTrackingRevisionForDate(row.habit.id, today);
      await service.log({
        habitId: row.habit.id,
        localDate: today,
        trackingRevisionId: tracking.id,
        recordedAt: Date.now(),
        value: tracking.config.mode === "binary" ? null : value,
        unitSnapshot: tracking.config.mode === "measurable" ? tracking.config.unit : null,
        note: "",
        source: "manual",
        sourceId: null
      });
      setQuickValues((current) => ({ ...current, [row.habit.id]: "" }));
      await refresh();
      setNotice(`Logged “${row.habit.name}”.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not log this habit.");
    } finally {
      setLogging(null);
    }
  };

  const changeStatus = async (row: HabitRow, status: "active" | "paused" | "archived") => {
    try {
      const today = dateInTimeZone(row.schedule.timeZone);
      await service.setStatus(row.habit.id, status, today);
      setNotice(status === "paused" ? "Habit paused." : status === "archived" ? "Habit archived." : "Habit resumed.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update habit status.");
    }
  };

  const deleteHabit = async (row: HabitRow) => {
    const confirmed = await confirmWithModal(app, { title: "Delete habit?", message: `Delete “${row.habit.name}” and its habit history? This cannot be undone.`, confirmLabel: "Delete" });
    if (!confirmed) return;
    try {
      await service.delete(row.habit.id);
      setNotice("Habit and its history deleted.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete this habit.");
    }
  };

  return (
    <div className="tw-habits-page">
      <div className="tw-page-heading tw-habits-heading">
        <div>
          <span className="tw-eyebrow">WORKSPACE / PERSONAL SYSTEM</span>
          <h1>Habits</h1>
          <p>Build your rhythm. Track the actions that shape your days.</p>
        </div>
        <button className="tw-primary-button" type="button" onClick={openCreate}>＋ New habit</button>
      </div>

      <div className="tw-habits-tabs" role="tablist" aria-label="Habits sections">
        <button type="button" role="tab" aria-selected={tab === "overview"} className={tab === "overview" ? "is-active" : ""} onClick={() => setTab("overview")}>Overview</button>
        <button type="button" role="tab" aria-selected={tab === "library"} className={tab === "library" ? "is-active" : ""} onClick={() => setTab("library")}>My Habits <small>{rows.length}</small></button>
        <button type="button" role="tab" aria-selected={tab === "history"} className={tab === "history" ? "is-active" : ""} onClick={() => setTab("history")}>History</button>
        <button type="button" role="tab" aria-selected={tab === "analytics"} className={tab === "analytics" ? "is-active" : ""} onClick={() => setTab("analytics")}>Analytics</button>
      </div>

      {error && <div className="tw-error" role="alert">{error}<button type="button" className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}
      {notice && <div className="tw-habits-notice" role="status">{notice}<button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">×</button></div>}

      {tab === "overview" ? (
        <>
          <div className="tw-habits-kpis">
            <HabitKpi icon="◉" label="ACTIVE HABITS" value={activeRows.length} detail="Routines in your system" tone="violet" />
            <HabitKpi icon="✓" label="TODAY COMPLETION" value={`${todayPercent}%`} detail={`${completedToday} / ${scheduledRows.length} scheduled today`} tone="green" />
            <HabitKpi icon="◌" label="30D CONSISTENCY" value={overviewStats.consistencyExpected ? `${overviewStats.consistencyRate}%` : "—"} detail={`${overviewStats.consistencyDone} / ${overviewStats.consistencyExpected} expected`} tone="blue" />
            <HabitKpi icon="↗" label="WEEKLY TARGETS" value={weeklyRows.length} detail={overviewStats.weeklyExpected ? `${overviewStats.weeklyDone} / ${overviewStats.weeklyExpected} sessions` : "No flexible goals active"} tone="amber" />
            <HabitKpi icon="⌁" label="LOGS · 30 DAYS" value={totalLogs} detail="Recorded habit entries" tone="violet" />
          </div>

          <section className="tw-habits-command-deck">
            <div className="tw-habits-donut-grid">
              <HabitDonutCard
                code="01 / PERFORMANCE"
                eyebrow="CONSISTENCY INDEX · 30D"
                title="Scheduled execution"
                rate={overviewStats.consistencyRate}
                center={overviewStats.consistencyExpected ? `${overviewStats.consistencyRate}%` : "—"}
                detail={`${overviewStats.consistencyDone} / ${overviewStats.consistencyExpected}`}
                footnote="Completed scheduled units"
                tone="violet"
              />
              <HabitDonutCard
                code="02 / LIVE STATUS"
                eyebrow="TODAY EXECUTION"
                title="Today's rhythm"
                rate={todayPercent}
                center={scheduledRows.length ? `${todayPercent}%` : "—"}
                detail={`${completedToday} / ${scheduledRows.length}`}
                footnote="Scheduled habits completed"
                tone="green"
              />
              <HabitDonutCard
                code="03 / FLEXIBLE GOALS"
                eyebrow="WEEKLY TARGETS"
                title="Session delivery"
                rate={overviewStats.weeklyRate}
                center={overviewStats.weeklyExpected ? `${overviewStats.weeklyRate}%` : "—"}
                detail={overviewStats.weeklyExpected ? `${overviewStats.weeklyDone} / ${overviewStats.weeklyExpected}` : "No targets"}
                footnote="Sessions toward active goals"
                tone="blue"
              />
            </div>

            <section className="tw-panel tw-habits-heatmap-panel">
              <div className="tw-habits-section-heading">
                <div><span className="tw-eyebrow">ACTIVITY MATRIX / 12 WEEKS</span><h2>Consistency heatmap</h2><p>Daily activity across your active habit system.</p></div>
                <div className="tw-habits-heatmap-total"><strong>{overviewStats.heatmapTotal}</strong><span>LOGGED EVENTS</span></div>
              </div>
              <div className="tw-habits-heatmap-wrap">
                <div className="tw-habits-heatmap-day-labels"><span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span><span>SUN</span></div>
                <div className="tw-habits-heatmap-grid">
                  {overviewStats.heatmap.map((day) => <span key={day.date} className={`tw-habits-heatmap-cell level-${day.level}`} title={`${day.date} · ${day.count} logged ${day.count === 1 ? "event" : "events"}`} aria-label={`${day.date}: ${day.count} events`} />)}
                </div>
              </div>
              <div className="tw-habits-heatmap-legend"><span>LESS</span>{[0, 1, 2, 3, 4].map((level) => <i key={level} className={`level-${level}`} />)}<span>MORE</span><small>· 84-day activity window</small></div>
            </section>

            <div className="tw-habits-overview-analytics">
              <section className="tw-panel tw-habits-overview-chart-panel">
                <div className="tw-habits-section-heading">
                  <div><span className="tw-eyebrow">WEEKDAY DISTRIBUTION</span><h2>Cadence profile</h2><p>Scheduled completion and recorded activity.</p></div>
                  <span className="tw-habits-section-icon">⌁</span>
                </div>
                <div className="tw-habits-cadence-list">
                  {overviewStats.weekdays.map((day) => {
                    const activityMax = Math.max(1, ...overviewStats.weekdays.map((item) => item.activity));
                    const width = day.expected ? day.rate : Math.round(day.activity / activityMax * 100);
                    return <div className="tw-habits-cadence-row" key={day.label}>
                      <span>{day.label}</span>
                      <div className="tw-habits-cadence-track"><i className={day.expected ? "" : "is-activity"} style={{ width: `${width}%` }} /></div>
                      <strong>{day.expected ? `${day.completed}/${day.expected}` : day.activity}</strong>
                    </div>;
                  })}
                </div>
                <div className="tw-habits-chart-footnote"><i /> Completion / <span /> Activity-only logs on flexible schedules</div>
              </section>

              <section className="tw-panel tw-habits-overview-chart-panel">
                <div className="tw-habits-section-heading">
                  <div><span className="tw-eyebrow">VOLUME / 8 WEEKS</span><h2>Weekly pulse</h2><p>How your activity volume changes over time.</p></div>
                  <span className="tw-habits-section-icon">▥</span>
                </div>
                <div className="tw-habits-weekly-bars">
                  {overviewStats.weeklyTrend.map((week) => {
                    const max = Math.max(1, ...overviewStats.weeklyTrend.map((item) => item.count));
                    const height = week.count ? Math.max(7, Math.round(week.count / max * 100)) : 2;
                    return <div className="tw-habits-weekly-bar-column" key={week.label}>
                      <strong>{week.count}</strong>
                      <div className="tw-habits-weekly-bar-track"><i style={{ height: `${height}%` }} /></div>
                      <small>{week.label}</small>
                    </div>;
                  })}
                </div>
              </section>

              <section className="tw-panel tw-habits-overview-chart-panel tw-habits-category-panel">
                <div className="tw-habits-section-heading">
                  <div><span className="tw-eyebrow">SYSTEM ARCHITECTURE</span><h2>Habit composition</h2><p>Active routines by category.</p></div>
                  <span className="tw-habits-section-icon">◉</span>
                </div>
                <div className="tw-habits-category-content">
                  <div className="tw-habits-category-donut" style={{ "--tw-category-gradient": categoryGradient(overviewStats.categories) } as React.CSSProperties}>
                    <div><strong>{activeRows.length}</strong><small>HABITS</small></div>
                  </div>
                  <div className="tw-habits-category-legend">
                    {overviewStats.categories.length ? overviewStats.categories.map((item) => <div key={item.name}><i style={{ background: item.color }} /><span>{item.name}</span><strong>{item.count}</strong></div>) : <small>No active habits yet.</small>}
                  </div>
                </div>
              </section>
            </div>

            <div className="tw-habits-overview-insight-strip">
              <div><span>ACTIVE DAYS · 30D</span><strong>{overviewStats.activeDays30}</strong><small>Days with at least one log</small></div>
              <div><span>PERFECT DAYS · 30D</span><strong>{overviewStats.perfectDays30}</strong><small>All scheduled habits completed</small></div>
              <div><span>AVG. LOGS / ACTIVE DAY</span><strong>{overviewStats.averageLogsPerActiveDay}</strong><small>Activity density</small></div>
              <div><span>TOP CONSISTENCY</span><strong>{overviewStats.bestHabit ? `${overviewStats.bestHabit.rate}%` : "—"}</strong><small>{overviewStats.bestHabit ? overviewStats.bestHabit.name : "Awaiting activity"}</small></div>
            </div>
          </section>

          <div className="tw-habits-overview-grid">
            <section className="tw-panel tw-habits-today-panel">
              <div className="tw-habits-section-heading">
                <div><span className="tw-eyebrow">DAILY RHYTHM</span><h2>Today</h2><p>{formatLongDate(new Date())}</p></div>
                <span className="tw-habits-section-icon">◷</span>
              </div>
              {loading ? <HabitLoading /> : scheduledRows.length ? (
                <div className="tw-habits-today-list">
                  {scheduledRows.map((row) => (
                    <HabitTodayRow
                      key={row.habit.id}
                      row={row}
                      value={quickValues[row.habit.id] ?? ""}
                      logging={logging === row.habit.id}
                      onValueChange={(value) => setQuickValues((current) => ({ ...current, [row.habit.id]: value }))}
                      onLog={(value) => void logHabit(row, value)}
                      onEdit={() => void openEdit(row)}
                    />
                  ))}
                </div>
              ) : <HabitEmpty title="Nothing scheduled for today" detail="Add a habit or enjoy an open day. Flexible weekly targets can be completed whenever they fit your week." onCreate={openCreate} />}
            </section>

            <section className="tw-panel tw-habits-weekly-panel">
              <div className="tw-habits-section-heading">
                <div><span className="tw-eyebrow">FLEXIBLE FREQUENCY</span><h2>This week</h2><p>Progress toward weekly targets.</p></div>
                <span className="tw-habits-section-icon">⌁</span>
              </div>
              {loading ? <HabitLoading /> : weeklyRows.length ? (
                <div className="tw-habits-weekly-list">
                  {weeklyRows.map((row) => (
                    <div className="tw-habits-weekly-row" key={row.habit.id}>
                      <div className="tw-habits-weekly-top">
                        <span className="tw-habit-icon" style={{ "--habit-color": row.habit.color } as React.CSSProperties}>{row.habit.icon}</span>
                        <div className="tw-habits-weekly-copy"><strong>{row.habit.name}</strong><small>{row.weeklyCount} / {row.weeklyTarget?.targetCount} sessions</small></div>
                        <b>{row.weekProgress}%</b>
                      </div>
                      <div className="tw-habits-progress-track"><span style={{ width: `${row.weekProgress}%` }} /></div>
                    </div>
                  ))}
                </div>
              ) : <div className="tw-habits-empty-inline"><strong>No weekly targets yet</strong><span>Set a flexible weekly frequency when creating a habit.</span></div>}
            </section>
          </div>

          <section className="tw-panel tw-habits-rhythm-panel">
            <div className="tw-habits-section-heading">
              <div><span className="tw-eyebrow">YOUR SYSTEM</span><h2>Active habits</h2><p>A quick snapshot of the routines currently in rotation.</p></div>
              <button type="button" className="tw-text-button" onClick={() => { setStatusFilter("active"); setCategoryFilter("all"); setTab("library"); }}>View all habits ↗</button>
            </div>
            {activeRows.length ? <div className="tw-habits-mini-grid">{activeRows.slice(0, 6).map((row) => <button type="button" className="tw-habits-mini-card" key={row.habit.id} onClick={() => void openEdit(row)}>
              <span className="tw-habit-icon" style={{ "--habit-color": row.habit.color } as React.CSSProperties}>{row.habit.icon}</span>
              <strong>{row.habit.name}</strong>
              <small>{scheduleLabel(row.schedule.rule)}</small>
              <span className={`tw-habits-mini-status ${row.doneToday ? "is-complete" : "is-pending"}`}>{row.doneToday ? "DONE TODAY" : row.scheduledToday ? "TODAY" : row.weeklyTarget ? "WEEKLY GOAL" : "ACTIVE"}</span>
              <span className="tw-habits-mini-week">
                <span className="tw-habits-mini-week-head">
                  <span>WEEKLY ACTIVITY</span>
                  <strong>{row.weekSummary}</strong>
                </span>
                <span className="tw-habits-mini-week-days">
                  {row.weekDays.map((day) => <span className={`tw-habits-mini-week-day is-${day.state}${day.isCurrent ? " is-current" : ""}`} key={day.date} title={`${day.fullLabel} · ${day.state === "complete" ? `Completed · ${day.entryCount} log(s)` : day.state === "missed" ? "Scheduled · not completed" : day.state === "today" ? "Scheduled for today" : day.state === "upcoming" ? "Upcoming scheduled day" : day.state === "flexible" ? "Flexible day · no daily requirement" : day.state === "rest" ? "Rest day" : day.state === "excused" ? "Excused day" : day.state === "skipped" ? "Skipped" : "Not scheduled"}`}>
                    <span>{day.label}</span>
                    <i />
                    <small>{day.date.slice(-2)}</small>
                  </span>)}
                </span>
              </span>
              <span className="tw-habits-mini-footer">
                <span>WEEKLY CONSISTENCY</span>
                <strong>{row.weekProgress}%</strong>
              </span>
              <span className="tw-habits-mini-progress"><i style={{ width: `${row.weekProgress}%` }} /></span>
            </button>)}</div> : <HabitEmpty title="Your habit system starts here" detail="Create your first habit to begin building a consistent rhythm." onCreate={openCreate} />}
          </section>
        </>
      ) : tab === "library" ? (
        <section className="tw-habits-library">
          <div className="tw-habits-library-toolbar">
            <div className="tw-habits-filter-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search habits..." aria-label="Search habits" /></div>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by status">
              <option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived</option><option value="all">All statuses</option>
            </select>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Filter by category">
              <option value="all">All categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
            <div className="tw-habits-layout-toggle" aria-label="Habit layout">
              <button type="button" className={layout === "grid" ? "is-active" : ""} onClick={() => setLayout("grid")} aria-label="Grid view">▦</button>
              <button type="button" className={layout === "list" ? "is-active" : ""} onClick={() => setLayout("list")} aria-label="List view">☷</button>
            </div>
          </div>

          {loading ? <HabitLoading /> : filteredRows.length ? (
            <div className={`tw-habits-library-grid ${layout === "list" ? "is-list" : ""}`}>
              {filteredRows.map((row) => (
                <HabitLibraryCard
                  key={row.habit.id}
                  row={row}
                  onEdit={() => void openEdit(row)}
                  onPause={() => void changeStatus(row, "paused")}
                  onResume={() => void changeStatus(row, "active")}
                  onArchive={() => void changeStatus(row, "archived")}
                  onDelete={() => void deleteHabit(row)}
                />
              ))}
            </div>
          ) : <HabitEmpty title="No habits found" detail={rows.length ? "Try changing the search or filters." : "Create your first habit to populate your library."} onCreate={openCreate} />}
        </section>
      ) : <HabitInsights service={service} mode={tab} />}

      {editorOpen && <HabitEditor
        value={editor}
        editing={editing?.habit ?? null}
        saving={saving}
        onChange={setEditor}
        onClose={() => setEditorOpen(false)}
        onSubmit={(event) => { void saveHabit(event); }}
      />}
    </div>
  );
}

function HabitKpi({ icon, label, value, detail, tone }: { icon: string; label: string; value: string | number; detail: string; tone: string }) {
  return <div className="tw-habits-kpi"><span className={`tw-habits-kpi-icon tone-${tone}`}>{icon}</span><span className="tw-habits-kpi-label">{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function HabitDonutCard({ code, eyebrow, title, rate, center, detail, footnote, tone }: {
  code: string; eyebrow: string; title: string; rate: number; center: string; detail: string; footnote: string; tone: "violet" | "green" | "blue";
}) {
  return <article className="tw-panel tw-habits-donut-card">
    <div className="tw-habits-donut-head"><span className="tw-eyebrow">{eyebrow}</span><small>{code}</small></div>
    <div className="tw-habits-donut-body">
      <div className={`tw-habits-donut is-${tone}`} style={{ "--tw-donut-value": `${Math.max(0, Math.min(100, rate))}%` } as React.CSSProperties}>
        <div><strong>{center}</strong><small>RATE</small></div>
      </div>
      <div className="tw-habits-donut-copy"><h3>{title}</h3><strong>{detail}</strong><span>{footnote}</span></div>
    </div>
  </article>;
}

function categoryGradient(categories: OverviewStats["categories"]): string {
  const total = categories.reduce((sum, item) => sum + item.count, 0);
  if (!total) return "rgba(132,145,170,.18) 0deg 360deg";
  let current = 0;
  return categories.map((item) => {
    const start = current;
    current += item.count / total * 360;
    return `${item.color} ${start}deg ${current}deg`;
  }).join(", ");
}

function HabitTodayRow({ row, value, logging, onValueChange, onLog, onEdit }: {
  row: HabitRow; value: string; logging: boolean; onValueChange: (value: string) => void;
  onLog: (value: number | null) => void; onEdit: () => void;
}) {
  const measurable = row.tracking.config.mode === "measurable";
  const alreadyDone = row.doneToday;
  return <div className={`tw-habits-today-row ${alreadyDone ? "is-done" : ""}`}>
    <span className="tw-habit-icon" style={{ "--habit-color": row.habit.color } as React.CSSProperties}>{row.habit.icon}</span>
    <button type="button" className="tw-habits-today-main" onClick={onEdit}>
      <strong>{row.habit.name}</strong>
      <small>{measurable ? row.todayProgress : alreadyDone ? "Completed for today" : row.habit.category || "Daily habit"}</small>
    </button>
    {measurable ? <div className="tw-habits-log-control">
      <input type="number" min="0" step="any" value={value} onChange={(event) => onValueChange(event.target.value)} placeholder={row.tracking.config.mode === "measurable" ? row.tracking.config.unit : ""} aria-label={`Log ${row.habit.name}`} />
      <button type="button" disabled={logging || !value.trim() || !Number.isFinite(Number(value)) || Number(value) < 0} onClick={() => onLog(Number(value))}>{logging ? "…" : "Log"}</button>
    </div> : <button type="button" className={`tw-habits-check ${alreadyDone ? "is-checked" : ""}`} disabled={alreadyDone || logging} onClick={() => onLog(null)} aria-label={alreadyDone ? `${row.habit.name} completed` : `Complete ${row.habit.name}`}>{alreadyDone ? "✓" : logging ? "…" : "＋"}</button>}
  </div>;
}

function HabitLibraryCard({ row, onEdit, onPause, onResume, onArchive, onDelete }: {
  row: HabitRow; onEdit: () => void; onPause: () => void; onResume: () => void; onArchive: () => void; onDelete: () => void;
}) {
  const status = row.habit.status;
  return <article className="tw-habits-library-card">
    <div className="tw-habits-card-top">
      <span className="tw-habit-icon" style={{ "--habit-color": row.habit.color } as React.CSSProperties}>{row.habit.icon}</span>
      <span className={`tw-habits-status is-${status}`}>{status}</span>
      <button type="button" className="tw-icon-button" onClick={onEdit} aria-label={`Edit ${row.habit.name}`} title="Edit habit">···</button>
    </div>
    <button type="button" className="tw-habits-card-title" onClick={onEdit}>{row.habit.name}</button>
    <p>{row.habit.description || "A personal routine in your Achernus workspace."}</p>
    <div className="tw-habits-card-meta"><span>{row.habit.category || "Uncategorized"}</span><span>{row.tracking.config.mode === "binary" ? "Binary tracking" : `Measured · ${row.tracking.config.unit}`}</span></div>
    <div className="tw-habits-card-schedule"><span>FREQUENCY</span><strong>{scheduleLabel(row.schedule.rule)}</strong></div>
    {row.weeklyTarget && <div className="tw-habits-card-progress"><div><span>This week</span><b>{row.weeklyCount}/{row.weeklyTarget.targetCount}</b></div><div className="tw-habits-progress-track"><span style={{ width: `${row.weekProgress}%` }} /></div></div>}
    <div className="tw-habits-card-actions">
      <button type="button" onClick={onEdit}>Edit</button>
      {status === "active" && <button type="button" onClick={onPause}>Pause</button>}
      {status === "paused" && <button type="button" onClick={onResume}>Resume</button>}
      {status !== "archived" && <button type="button" onClick={onArchive}>Archive</button>}
      <button type="button" className="is-danger" onClick={onDelete}>Delete</button>
    </div>
  </article>;
}

function HabitEmpty({ title, detail, onCreate }: { title: string; detail: string; onCreate: () => void }) {
  return <div className="tw-habits-empty"><span>◈</span><strong>{title}</strong><p>{detail}</p><button type="button" className="tw-primary-button" onClick={onCreate}>＋ New habit</button></div>;
}

function HabitLoading() {
  return <div className="tw-habits-loading"><span /><span /><span /></div>;
}

function HabitEditor({ value, editing, saving, onChange, onClose, onSubmit }: {
  value: EditorState; editing: Habit | null; saving: boolean; onChange: (value: EditorState) => void;
  onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const update = <K extends keyof EditorState>(key: K, next: EditorState[K]) => onChange({ ...value, [key]: next });
  const toggleWeekday = (day: number) => update("weekdays", value.weekdays.includes(day) ? value.weekdays.filter((item) => item !== day) : [...value.weekdays, day].sort((a, b) => a - b));
  const updateScheduleKind = (kind: ScheduleKind) => {
    let effectiveFrom = value.effectiveFrom;
    if (kind === "weekly-target") effectiveFrom = alignToWeekStart(effectiveFrom, value.weekStartsOn);
    const weekdays = kind === "weekly-target"
      ? [1, 2, 3, 4, 5, 6, 7]
      : kind === "weekly-days" && value.scheduleKind !== "weekly-days"
        ? [1, 2, 3, 4, 5]
        : value.weekdays;
    onChange({ ...value, scheduleKind: kind, effectiveFrom, weekdays });
  };

  return <div className="tw-modal-backdrop tw-habits-modal" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <form className="tw-composer tw-habits-editor" onSubmit={onSubmit}>
      <div className="tw-composer-top"><span>{editing ? "HABIT CONFIGURATION" : "NEW HABIT"}</span><button type="button" className="tw-icon-button" onClick={onClose} disabled={saving} aria-label="Close">×</button></div>
      <h2>{editing ? "Edit habit" : "Create a habit"}</h2>
      <div className="tw-habits-editor-grid">
        <label className="tw-field-label tw-habits-field-wide">Habit name<input className="tw-field-input" autoFocus value={value.name} onChange={(event) => update("name", event.target.value)} placeholder="e.g. Read, walk, practice..." maxLength={120} required /></label>
        <label className="tw-field-label tw-habits-field-wide">Description<textarea className="tw-field-input tw-textarea" value={value.description} onChange={(event) => update("description", event.target.value)} placeholder="What does this habit mean to you?" rows={2} maxLength={1000} /></label>
        <label className="tw-field-label">Category<input className="tw-field-input" value={value.category} onChange={(event) => update("category", event.target.value)} placeholder="Personal, learning..." maxLength={60} /></label>
        <label className="tw-field-label">Icon<input className="tw-field-input" value={value.icon} onChange={(event) => update("icon", event.target.value)} maxLength={8} /></label>
        <label className="tw-field-label">Accent color<input className="tw-color-input" type="color" value={value.color} onChange={(event) => update("color", event.target.value)} /></label>
      </div>

      <div className="tw-habits-editor-section">
        <div><span className="tw-eyebrow">TRACKING METHOD</span><h3>How do you measure it?</h3></div>
        <div className="tw-habits-choice-row">
          <button type="button" className={value.trackingMode === "binary" ? "is-selected" : ""} onClick={() => update("trackingMode", "binary")}><strong>Binary</strong><small>Done / not done</small></button>
          <button type="button" className={value.trackingMode === "measurable" ? "is-selected" : ""} onClick={() => update("trackingMode", "measurable")}><strong>Measurable</strong><small>Duration or quantity</small></button>
        </div>
        {value.trackingMode === "measurable" && <div className="tw-habits-editor-grid">
          <label className="tw-field-label">Metric<select className="tw-field-input" value={value.metric} onChange={(event) => update("metric", event.target.value as EditorState["metric"])}><option value="duration">Duration</option><option value="quantity">Quantity</option><option value="numeric">Numeric</option></select></label>
          <label className="tw-field-label">Unit<input className="tw-field-input" value={value.unit} onChange={(event) => update("unit", event.target.value)} placeholder="minutes, pages..." maxLength={24} required /></label>
          <label className="tw-field-label">Daily target<input className="tw-field-input" type="number" min="0" step="any" value={value.targetValue} onChange={(event) => update("targetValue", event.target.value)} placeholder="Optional" /></label>
          <label className="tw-field-label">Target rule<select className="tw-field-input" value={value.targetOperator} onChange={(event) => update("targetOperator", event.target.value as EditorState["targetOperator"])}><option value="at-least">At least</option><option value="at-most">At most</option><option value="exact">Exactly</option></select></label>
          <label className="tw-field-label">Combine entries<select className="tw-field-input" value={value.aggregation} onChange={(event) => update("aggregation", event.target.value as EditorState["aggregation"])}><option value="sum">Add them together</option><option value="latest">Latest entry</option><option value="max">Highest entry</option></select></label>
        </div>}
      </div>

      <div className="tw-habits-editor-section">
        <div><span className="tw-eyebrow">SCHEDULE</span><h3>Choose your rhythm</h3></div>
        <div className="tw-habits-editor-grid">
          <label className="tw-field-label">Frequency<select className="tw-field-input" value={value.scheduleKind} onChange={(event) => updateScheduleKind(event.target.value as ScheduleKind)}>
            <option value="daily">Every day</option><option value="weekly-days">Selected weekdays</option><option value="weekly-target">Times per week</option><option value="interval">Every N days / weeks</option><option value="monthly-days">Monthly dates</option>
          </select></label>
          <label className="tw-field-label">Effective from<input className="tw-field-input" type="date" value={value.effectiveFrom} onChange={(event) => update("effectiveFrom", event.target.value)} required /></label>
          <label className="tw-field-label">Timezone<select className="tw-field-input" value={value.timeZone} onChange={(event) => update("timeZone", event.target.value)}>
            <option value={value.timeZone}>{value.timeZone}</option><option value="UTC">UTC</option><option value="America/Argentina/Buenos_Aires">Buenos Aires</option><option value="America/Santiago">Santiago</option><option value="America/Mexico_City">Mexico City</option><option value="Europe/Madrid">Madrid</option><option value="Europe/London">London</option><option value="America/New_York">New York</option>
          </select></label>
          <label className="tw-field-label">Week starts on<select className="tw-field-input" value={value.weekStartsOn} onChange={(event) => {
            const weekStartsOn = Number(event.target.value) as HabitIsoWeekday;
            onChange({ ...value, weekStartsOn, effectiveFrom: value.scheduleKind === "weekly-target" ? alignToWeekStart(value.effectiveFrom, weekStartsOn) : value.effectiveFrom });
          }}>{WEEKDAYS.map((day) => <option key={day.value} value={day.value}>{day.full}</option>)}</select></label>
          {(value.scheduleKind === "weekly-days" || value.scheduleKind === "weekly-target") && <div className="tw-field-label tw-habits-field-wide"><span>{value.scheduleKind === "weekly-target" ? "Eligible days (optional restriction)" : "Repeat on"}</span><div className="tw-habits-weekday-picks">{WEEKDAYS.map((day) => <button type="button" key={day.value} className={value.weekdays.includes(day.value) ? "is-selected" : ""} onClick={() => toggleWeekday(day.value)} title={day.full}>{day.label}</button>)}</div></div>}
          {value.scheduleKind === "weekly-target" && <label className="tw-field-label">Times per week<input className="tw-field-input" type="number" min="1" max="7" step="1" value={value.timesPerWeek} onChange={(event) => update("timesPerWeek", event.target.value)} required /></label>}
          {value.scheduleKind === "interval" && <>
            <label className="tw-field-label">Every<input className="tw-field-input" type="number" min="1" max="365" value={value.intervalEvery} onChange={(event) => update("intervalEvery", event.target.value)} required /></label>
            <label className="tw-field-label">Unit<select className="tw-field-input" value={value.intervalUnit} onChange={(event) => update("intervalUnit", event.target.value as EditorState["intervalUnit"])}><option value="days">Days</option><option value="weeks">Weeks</option></select></label>
          </>}
          {value.scheduleKind === "monthly-days" && <>
            <label className="tw-field-label">Day of month<input className="tw-field-input" type="number" min="1" max="31" value={value.monthlyDay} onChange={(event) => update("monthlyDay", event.target.value)} required /></label>
            <label className="tw-field-label">Missing day<select className="tw-field-input" value={value.missingDayPolicy} onChange={(event) => update("missingDayPolicy", event.target.value as EditorState["missingDayPolicy"])}><option value="skip">Skip months without this date</option><option value="last-day">Use the last day of the month</option></select></label>
          </>}
        </div>
      </div>

      <div className="tw-composer-footer">
        <span>{editing ? "Changes are versioned; previous history remains intact." : "Stored locally in your Achernus workspace."}</span>
        <button className="tw-primary-button" type="submit" disabled={saving || !value.name.trim()}>{saving ? "Saving..." : editing ? "Save changes" : "Create habit"}</button>
      </div>
    </form>
  </div>;
}

function createEmptyEditor(): EditorState {
  const today = dateInTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  return {
    name: "", description: "", icon: "◈", color: "#827aff", category: "",
    trackingMode: "binary", metric: "duration", unit: "minutes", targetValue: "",
    targetOperator: "at-least", aggregation: "sum",
    scheduleKind: "daily", weekdays: [1, 2, 3, 4, 5], timesPerWeek: "3",
    intervalEvery: "2", intervalUnit: "days", monthlyDay: "1", missingDayPolicy: "skip",
    effectiveFrom: today, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", weekStartsOn: 1
  };
}

function editorFromDefinition(definition: { habit: Habit; tracking: HabitTrackingRevision; schedule: HabitScheduleRevision }): EditorState {
  const base = createEmptyEditor();
  const tracking = definition.tracking.config;
  const schedule = definition.schedule;
  const effectiveFrom = nextEditableDate(definition.tracking.effectiveFrom, schedule.effectiveFrom, schedule.rule.kind === "weekly-target" ? schedule.weekStartsOn : 1);
  const rule = schedule.rule;
  return {
    ...base,
    name: definition.habit.name, description: definition.habit.description, icon: definition.habit.icon,
    color: definition.habit.color, category: definition.habit.category,
    trackingMode: tracking.mode,
    metric: tracking.mode === "measurable" ? tracking.metric : "duration",
    unit: tracking.mode === "measurable" ? tracking.unit : "minutes",
    targetValue: tracking.mode === "measurable" && tracking.targetValue !== null ? String(tracking.targetValue) : "",
    targetOperator: tracking.mode === "measurable" ? tracking.targetOperator : "at-least",
    aggregation: tracking.mode === "measurable" ? tracking.aggregation : "sum",
    scheduleKind: rule.kind,
    weekdays: rule.kind === "weekly-days" ? rule.weekdays : rule.kind === "weekly-target" ? rule.eligibleWeekdays ?? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5],
    timesPerWeek: rule.kind === "weekly-target" ? String(rule.timesPerWeek) : "3",
    intervalEvery: rule.kind === "interval" ? String(rule.every) : "2",
    intervalUnit: rule.kind === "interval" ? rule.unit : "days",
    monthlyDay: rule.kind === "monthly-days" ? String(rule.daysOfMonth[0] ?? 1) : "1",
    missingDayPolicy: rule.kind === "monthly-days" ? (rule.missingDayPolicy ?? "skip") : "skip",
    effectiveFrom,
    timeZone: schedule.timeZone,
    weekStartsOn: schedule.weekStartsOn
  };
}

function buildTrackingConfig(editor: EditorState): HabitTrackingConfig {
  if (editor.trackingMode === "binary") return { mode: "binary" };
  const targetValue = editor.targetValue.trim() ? Number(editor.targetValue) : null;
  if (editor.targetValue.trim() && (targetValue === null || !Number.isFinite(targetValue) || targetValue < 0)) {
    throw new RangeError("Enter a valid non-negative daily target.");
  }
  return {
    mode: "measurable",
    metric: editor.metric,
    unit: editor.unit.trim(),
    targetValue,
    targetOperator: editor.targetOperator,
    aggregation: editor.aggregation
  };
}

function buildScheduleRule(editor: EditorState): HabitScheduleRule {
  if (editor.scheduleKind === "daily") return { kind: "daily" };
  if (editor.scheduleKind === "weekly-days") {
    if (!editor.weekdays.length) throw new Error("Select at least one weekday.");
    return { kind: "weekly-days", weekdays: editor.weekdays as Array<1 | 2 | 3 | 4 | 5 | 6 | 7> };
  }
  if (editor.scheduleKind === "weekly-target") {
    const times = Number(editor.timesPerWeek);
    if (!Number.isInteger(times) || times < 1 || times > 7) throw new Error("Weekly target must be between 1 and 7.");
    return { kind: "weekly-target", timesPerWeek: times, eligibleWeekdays: editor.weekdays as Array<1 | 2 | 3 | 4 | 5 | 6 | 7> };
  }
  if (editor.scheduleKind === "interval") {
    const every = Number(editor.intervalEvery);
    if (!Number.isInteger(every) || every < 1 || every > 365) throw new Error("Interval must be between 1 and 365.");
    return { kind: "interval", every, unit: editor.intervalUnit, anchorDate: editor.effectiveFrom };
  }
  const day = Number(editor.monthlyDay);
  if (!Number.isInteger(day) || day < 1 || day > 31) throw new Error("Monthly day must be between 1 and 31.");
  return { kind: "monthly-days", daysOfMonth: [day], missingDayPolicy: editor.missingDayPolicy };
}

function aggregateEntries(entries: Array<{ recordedAt: number; value: number | null }>, config: HabitTrackingConfig): number {
  if (config.mode === "binary" || !entries.length) return entries.length ? 1 : 0;
  const values = entries.map((entry) => entry.value ?? 0);
  if (config.aggregation === "max") return Math.max(...values);
  if (config.aggregation === "latest") {
    const ordered = entries.slice().sort((a, b) => a.recordedAt - b.recordedAt);
    return ordered[ordered.length - 1]?.value ?? 0;
  }
  return values.reduce((sum, value) => sum + value, 0);
}

function isTargetReached(value: number, count: number, config: HabitTrackingConfig): boolean {
  if (config.mode === "binary") return count > 0;
  if (!count) return false;
  if (config.targetValue === null) return true;
  if (config.targetOperator === "at-most") return value <= config.targetValue;
  if (config.targetOperator === "exact") return value === config.targetValue;
  return value >= config.targetValue;
}

function formatMetric(value: number, unit: string): string {
  return `${Number(value.toFixed(2))} ${unit}`;
}

function scheduleLabel(rule: HabitScheduleRule): string {
  if (rule.kind === "daily") return "Every day";
  if (rule.kind === "weekly-days") return rule.weekdays.map((day) => WEEKDAYS.find((item) => item.value === day)?.label).join(" · ");
  if (rule.kind === "weekly-target") return `${rule.timesPerWeek} times per week`;
  if (rule.kind === "interval") return `Every ${rule.every} ${rule.unit}`;
  return `Monthly · day ${rule.daysOfMonth.join(", ")}`;
}

function nextEditableDate(trackingDate: string, scheduleDate: string, weekStartsOn: HabitIsoWeekday): string {
  let candidate = laterDate(addDays(dateInTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"), 1), addDays(trackingDate, 1), addDays(scheduleDate, 1));
  candidate = alignToWeekStart(candidate, weekStartsOn);
  return candidate;
}

function alignToWeekStart(date: string, weekStartsOn: HabitIsoWeekday): string {
  const weekday = isoWeekday(date);
  const delta = (weekday - weekStartsOn + 7) % 7;
  return delta === 0 ? date : addDays(date, 7 - delta);
}

function dateInTimeZone(timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  } catch {
    return dateInTimeZoneFallback();
  }
}

function dateInTimeZoneFallback(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function addDays(dateKey: string, amount: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + amount));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

function isoWeekday(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

function startOfWeek(dateKey: string, weekStartsOn: HabitIsoWeekday): string {
  return addDays(dateKey, -((isoWeekday(dateKey) - weekStartsOn + 7) % 7));
}

function laterDate(...values: string[]): string {
  const ordered = values.sort();
  return ordered[ordered.length - 1] ?? dateInTimeZone("UTC");
}

function buildWeekActivity(
  projection: HabitScheduleProjection,
  entries: Array<{ id: string; localDate: string; recordedAt: number; value: number | null }>,
  weekStart: string,
  today: string
): { days: HabitWeekCell[]; summary: string; progress: number } {
  const weeklyTarget = projection.weeklyTargets.find((target) => target.periodStart === weekStart);
  const entriesByDate = new Map<string, number>();
  for (const entry of entries) entriesByDate.set(entry.localDate, (entriesByDate.get(entry.localDate) ?? 0) + 1);
  const loggedDates = new Set(entriesByDate.keys());
  const scheduledOccurrences = projection.dailyOccurrences.filter((occurrence) => occurrence.state === "scheduled");
  const completedScheduledDays = scheduledOccurrences.filter((occurrence) => loggedDates.has(occurrence.localDate)).length;

  const days = Array.from({ length: 7 }, (_, index): HabitWeekCell => {
    const date = addDays(weekStart, index);
    const weekday = WEEKDAYS.find((item) => item.value === isoWeekday(date));
    const occurrence = projection.dailyOccurrences.find((item) => item.localDate === date);
    const entryCount = entriesByDate.get(date) ?? 0;
    let state: HabitWeekCellState;

    if (entryCount > 0) state = "complete";
    else if (occurrence?.state === "rest" || weeklyTarget?.state === "rest") state = "rest";
    else if (occurrence?.state === "excused" || weeklyTarget?.state === "excused") state = "excused";
    else if (occurrence?.state === "skipped" || weeklyTarget?.state === "skipped") state = "skipped";
    else if (weeklyTarget?.state === "active") state = "flexible";
    else if (occurrence?.state === "scheduled") state = date < today ? "missed" : date === today ? "today" : "upcoming";
    else state = "unscheduled";

    return {
      date,
      label: weekday?.label ?? "",
      fullLabel: `${weekday?.full ?? "Day"} · ${date}`,
      state,
      entryCount,
      isCurrent: date === today
    };
  });

  if (weeklyTarget?.state === "active") {
    const targetEntries = entries.filter((entry) => entry.localDate >= weeklyTarget.periodStart && entry.localDate <= weeklyTarget.periodEnd).length;
    return {
      days,
      summary: `${targetEntries} / ${weeklyTarget.targetCount} sessions`,
      progress: Math.min(100, Math.round(targetEntries / weeklyTarget.targetCount * 100))
    };
  }

  if (scheduledOccurrences.length) {
    return {
      days,
      summary: `${completedScheduledDays} / ${scheduledOccurrences.length} days`,
      progress: Math.round(completedScheduledDays / scheduledOccurrences.length * 100)
    };
  }

  return { days, summary: entries.length ? `${entries.length} logs this week` : "No scheduled sessions", progress: 0 };
}

function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(date);
}
