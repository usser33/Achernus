import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import { buildWritingHeatmap, getDailyWritingTotals, getWritingRhythmSummary } from "../domain/writing-rhythm/writing-rhythm.mjs";
import type { WritingRhythmData } from "../domain/writing-rhythm/writing-rhythm.mjs";

interface Props {
  data: WritingRhythmData;
  onSetDailyGoal: (value: number) => void;
  onSetUnit: (unit: "words" | "characters") => void;
  onOpenFile: (path: string) => void;
}

export function WritingRhythmWidget({ data, onSetDailyGoal, onSetUnit, onOpenFile }: Props) {
  const [now, setNow] = useState(() => new Date());
  const todayKey = localDateKey(now);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(data.settings.dailyGoal));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { setSelectedDate(todayKey); }, [todayKey]);
  const summary = useMemo(() => getWritingRhythmSummary(data, now), [data, now]);
  const heatmap = useMemo(() => buildWritingHeatmap(data, now, 12), [data, now]);
  const selectedDay = data.days.find((day) => day.date === selectedDate) ?? { date: selectedDate, files: [] };
  const selectedTotals = getDailyWritingTotals(selectedDay);
  const selectedValue = data.settings.unit === "characters" ? selectedTotals.characters : selectedTotals.words;
  const unitLabel = data.settings.unit === "characters" ? "chars" : "words";

  const saveGoal = (event?: FormEvent) => {
    event?.preventDefault();
    const parsed = Number(goalDraft);
    if (!Number.isFinite(parsed) || parsed < 1) return;
    onSetDailyGoal(Math.round(parsed));
    setEditingGoal(false);
  };

  return (
    <section className="tw-writing-rhythm" aria-label="Writing Rhythm">
      <div className="tw-writing-rhythm-heading">
        <div><h3>WRITING RHYTHM</h3><small>Daily writing activity</small></div>
        <button type="button" className="tw-writing-rhythm-unit" onClick={() => onSetUnit(data.settings.unit === "words" ? "characters" : "words")} title="Switch between words and characters">{data.settings.unit === "words" ? "WORDS" : "CHARS"}</button>
      </div>

      <div className="tw-writing-rhythm-today">
        <div className="tw-writing-rhythm-count"><strong>{summary.todayValue.toLocaleString()}</strong><span> / {summary.goal.toLocaleString()} {unitLabel}</span></div>
        <div className="tw-writing-rhythm-progress" role="progressbar" aria-label="Daily writing goal" aria-valuemin={0} aria-valuemax={summary.goal} aria-valuenow={Math.min(summary.todayValue, summary.goal)}>
          <span style={{ width: `${summary.percent}%` }}/>
        </div>
        <div className="tw-writing-rhythm-meta">
          <span>{summary.percent}% of daily goal</span>
          <button type="button" onClick={() => { setGoalDraft(String(data.settings.dailyGoal)); setEditingGoal((value) => !value); }} aria-expanded={editingGoal}>{editingGoal ? "Close" : "Set goal"}</button>
        </div>
        {editingGoal && <form className="tw-writing-rhythm-goal-form" onSubmit={saveGoal}>
          <input aria-label="Daily writing goal" type="number" min={1} max={100000} value={goalDraft} onChange={(event) => setGoalDraft(event.target.value)} />
          <button type="submit" disabled={!Number.isFinite(Number(goalDraft)) || Number(goalDraft) < 1}>Save</button>
        </form>}
      </div>

      <div className="tw-writing-rhythm-streak-row">
        <span className="tw-writing-rhythm-streak-icon">✦</span>
        <strong>{summary.streak} day{summary.streak === 1 ? "" : "s"}</strong>
        <small>current streak</small>
        <span className="tw-writing-rhythm-week-total">{summary.weekWords.toLocaleString()} words this week</span>
      </div>

      <div className="tw-writing-rhythm-heatmap" aria-label="Last 12 weeks writing heatmap">
        <div className="tw-writing-rhythm-months" aria-hidden="true">
          {Array.from({ length: heatmap.weeks }, (_, week) => <span key={week}>{heatmap.monthLabels.find((label) => label.week === week)?.label ?? ""}</span>)}
        </div>
        <div className="tw-writing-rhythm-cells">
          {heatmap.cells.map((cell) => <button
            key={cell.date}
            type="button"
            className={`tw-writing-rhythm-cell level-${cell.level}${cell.isToday ? " is-today" : ""}${cell.date === selectedDate ? " is-selected" : ""}${cell.isFuture ? " is-future" : ""}`}
            title={`${cell.date}: ${cell.words.toLocaleString()} words · ${cell.characters.toLocaleString()} characters · ${cell.files} files edited`}
            aria-label={`${cell.date}, ${cell.words} words written, ${cell.files} files edited`}
            onClick={() => setSelectedDate(cell.date)}
            disabled={cell.isFuture}
          />)}
        </div>
        <div className="tw-writing-rhythm-legend"><span>Less</span><i className="level-0"/><i className="level-1"/><i className="level-2"/><i className="level-3"/><i className="level-4"/><span>More</span></div>
      </div>

      <div className="tw-writing-rhythm-entries">
        <div className="tw-writing-rhythm-entry-heading"><strong>{selectedDate === summary.date ? "TODAY'S ENTRIES" : selectedDate}</strong><span>{selectedValue.toLocaleString()} {unitLabel}</span></div>
        {selectedDay.files.length > 0 ? [...selectedDay.files].sort((a, b) => b.lastEditedAt - a.lastEditedAt).slice(0, 3).map((file) => <button type="button" className="tw-writing-rhythm-file" key={file.path} onClick={() => onOpenFile(file.path)} title={`Open ${file.path}`}><span>{file.name}</span><small>+{(data.settings.unit === "characters" ? file.characters : file.words).toLocaleString()}</small></button>) : <p className="tw-writing-rhythm-empty">No writing tracked for this day.</p>}
      </div>
    </section>
  );
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
