import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Task } from "../core/models/entities";
import { buildTaskActivityHeatmap, localDateInput, startOfLocalDay } from "../domain/tasks/task-activity-heatmap.mjs";

 type RangePreset = "12m" | "6m" | "3m" | "custom";

interface Props {
  tasks: Task[];
}

function monthStartOffset(monthsBack: number, now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
}

function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(date);
}

function formatRange(start: Date, end: Date): string {
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return "Choose a valid date range";
  const formatter = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
  return `${formatter.format(start)} – ${formatter.format(end)}`;
}

export function TaskActivityHeatmap({ tasks }: Props) {
  const [preset, setPreset] = useState<RangePreset>("12m");
  const [customStart, setCustomStart] = useState(() => localDateInput(monthStartOffset(11, new Date())));
  const [customEnd, setCustomEnd] = useState(() => localDateInput(new Date()));
  const [showCustom, setShowCustom] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  const now = useMemo(() => startOfLocalDay(new Date(clock)), [clock]);
  const range = useMemo(() => {
    const end = preset === "custom" ? new Date(`${customEnd}T12:00:00`) : now;
    const start = preset === "custom"
      ? new Date(`${customStart}T12:00:00`)
      : monthStartOffset(preset === "12m" ? 11 : preset === "6m" ? 5 : 2, now);
    return { start: startOfLocalDay(start), end: startOfLocalDay(end), valid: end.getTime() >= start.getTime() };
  }, [preset, customStart, customEnd, now]);
  const model = useMemo(() => range.valid ? buildTaskActivityHeatmap(tasks, range.start, range.end) : null, [tasks, range]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(() => typeof window === "undefined" ? 1280 : window.innerWidth);
  const [availableWidth, setAvailableWidth] = useState(0);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const updateWidth = () => {
      setViewportWidth(window.innerWidth);
      setAvailableWidth(element.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);
  const weekCount = model?.weekCount ?? 53;
  const cellGap = viewportWidth >= 1785 ? 5 : 4;
  const weekdayWidth = Math.max(29, Math.min(49, viewportWidth * 0.025));
  const weekdayGap = Math.max(7, Math.min(11, viewportWidth * 0.0052));
  const availableGridWidth = Math.max(0, availableWidth - weekdayWidth - weekdayGap);
  const fallbackCellSize = Math.round(viewportWidth * 0.0112);
  const fittedCellSize = availableWidth > 0
    ? (availableGridWidth - (weekCount - 1) * cellGap) / weekCount
    : fallbackCellSize;
  // Fit every week column into the visible chart width so the 12-month heatmap
  // stretches like the command-center reference instead of leaving unused space.
  const cellSize = Math.max(8, Math.min(23, fittedCellSize));

  const choosePreset = (value: RangePreset) => {
    setPreset(value);
    setShowCustom(value === "custom");
    if (value === "custom") {
      const today = localDateInput(new Date());
      setCustomEnd(today);
    }
  };

  return <section className="tw-task-activity-card" aria-label="Task activity heatmap">
    <div className="tw-task-activity-heading">
      <div className="tw-task-activity-title">
        <span className="tw-task-activity-icon" aria-hidden="true">▣</span>
        <div>
          <h2>Calendar &amp; Scheduler</h2>
          <p>View your scheduled tasks over time</p>
        </div>
      </div>
      <div className="tw-task-activity-period" role="group" aria-label="Heatmap date range">
        <button type="button" className={preset === "12m" ? "is-active" : ""} onClick={() => choosePreset("12m")}>Last 12 Months</button>
        <button type="button" className={preset === "6m" ? "is-active" : ""} onClick={() => choosePreset("6m")}>Last 6 Months</button>
        <button type="button" className={preset === "3m" ? "is-active" : ""} onClick={() => choosePreset("3m")}>Last 3 Months</button>
        <button type="button" className={preset === "custom" ? "is-active" : ""} onClick={() => choosePreset("custom")}>Custom <span aria-hidden="true">▦</span></button>
      </div>
    </div>

    {showCustom && <div className="tw-task-activity-custom-range">
      <label>From <input type="date" value={customStart} max={customEnd} onChange={(event) => setCustomStart(event.target.value)}/></label>
      <label>To <input type="date" value={customEnd} min={customStart} onChange={(event) => setCustomEnd(event.target.value)}/></label>
      <span>{range.valid ? formatRange(range.start, range.end) : "End date must be on or after start date."}</span>
    </div>}

    <div className="tw-task-activity-content">
      <div ref={scrollRef} className="tw-task-activity-scroll" aria-label={`Task schedule from ${formatRange(range.start, range.end)}`}>
        {model && <div className="tw-task-activity-chart" style={{ "--tw-heatmap-weeks": model.weekCount, "--tw-heatmap-cell": `${cellSize.toFixed(2)}px`, "--tw-heatmap-gap": `${cellGap}px` } as React.CSSProperties}>
          <div className="tw-task-activity-months" aria-hidden="true">
            {model.months.map((month, index) => <span key={`${month.dateKey}-${index}`} style={{ left: `${(month.dayOffset / 7) * (cellSize + cellGap)}px` }}>{month.label}</span>)}
          </div>
          <div className="tw-task-activity-grid-wrap">
            <div className="tw-task-activity-weekdays" aria-hidden="true">
              <span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span>
            </div>
            <div className="tw-task-activity-grid" style={{ gridTemplateColumns: `repeat(${model.weekCount}, ${cellSize.toFixed(2)}px)` }}>
              {model.cells.map((cell) => <span
                key={cell.dateKey}
                className={`tw-task-activity-cell level-${cell.level} ${cell.inRange ? "is-in-range" : "is-outside-range"}`}
                title={cell.inRange ? `${formatLongDate(cell.date)} · ${cell.count} scheduled ${cell.count === 1 ? "task" : "tasks"}` : "Outside selected period"}
                aria-label={cell.inRange ? `${cell.dateKey}: ${cell.count} scheduled tasks` : `${cell.dateKey}: outside selected period`}
              />)}
            </div>
          </div>
        </div>}
        {!range.valid && <div className="tw-task-activity-invalid">Choose an end date on or after the start date.</div>}
      </div>

      <aside className="tw-task-activity-summary">
        <div className="tw-task-activity-legend">
          <strong>Activity</strong>
          <div className="tw-task-activity-spectrum" aria-hidden="true"><i/></div>
          <div className="tw-task-activity-legend-labels"><span>Low</span><span>High</span></div>
        </div>
        <div className="tw-task-activity-total"><div><span className="tw-task-activity-bars" aria-hidden="true">▂▅▇</span><strong>{model?.taskCount ?? 0}</strong></div><span>Tasks this period</span></div>
        <div className="tw-task-activity-meta">{model?.activeDays ?? 0} active days · {formatRange(range.start, range.end)}</div>
      </aside>
    </div>
    <div className="tw-task-activity-footnote">Each day counts non-archived tasks in the current task view, scheduled across their start and due dates. Undated tasks are excluded.</div>
  </section>;
}
