import React, { useEffect, useMemo, useState } from "react";
import type { DataHealthFinding, DataHealthReport, HealthSeverity, DataHealthService } from "../domain/health/DataHealthService";

interface Props { service: DataHealthService; }

type SeverityFilter = "all" | HealthSeverity;

export function DataHealthView({ service }: Props) {
  const [report, setReport] = useState<DataHealthReport | null>(null);
  const [filter, setFilter] = useState<SeverityFilter>("all");
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runScan = async () => {
    setScanning(true);
    try {
      setReport(await service.scan());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Data Health could not inspect the local database.");
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => { void runScan(); }, [service]);

  const findings = useMemo(() => {
    if (!report) return [];
    const normalizedQuery = query.trim().toLowerCase();
    return report.findings.filter((finding) => {
      if (filter !== "all" && finding.severity !== filter) return false;
      return !normalizedQuery || `${finding.title} ${finding.detail} ${finding.category} ${finding.entityId}`.toLowerCase().includes(normalizedQuery);
    });
  }, [report, filter, query]);

  const clean = report !== null && report.findings.length === 0;

  return (
    <div className="tw-page tw-health-page">
      <div className="tw-page-heading tw-health-heading">
        <div><div className="tw-eyebrow">SYSTEM / INTEGRITY DIAGNOSTICS</div><h1>Data Health</h1><p>Inspect workspace records, project links and native Markdown notes.</p></div>
        <button className="tw-primary-button" onClick={() => void runScan()} disabled={scanning}>{scanning ? "Scanning…" : "↻ Run scan"}</button>
      </div>

      <div className="tw-health-notice"><span>i</span><p><strong>Read-only diagnostic.</strong> Scanning does not alter, repair or delete workspace data. Review findings and create a backup before making any manual changes.</p></div>
      {error && <div className="tw-error" role="alert">{error}</div>}

      {report && <>
        <div className="tw-health-summary">
          <div className={`tw-health-status ${clean ? "is-clean" : report.counts.error > 0 ? "has-errors" : "has-warnings"}`}><span>{clean ? "✓" : report.counts.error > 0 ? "!" : "△"}</span><div><strong>{clean ? "No issues detected" : report.counts.error > 0 ? "Issues require review" : "Review recommended"}</strong><small>{clean ? "The inspected relationships and records passed the current checks." : `${report.findings.length.toLocaleString()} finding${report.findings.length === 1 ? "" : "s"} detected in this scan.`}</small></div></div>
          <div className="tw-health-metrics">
            <div className="tw-health-metric"><span>RECORDS SCANNED</span><strong>{report.totalRecords.toLocaleString()}</strong><small>Database records + {report.noteFilesScanned.toLocaleString()} Markdown files</small></div>
            <div className="tw-health-metric"><span>ERRORS</span><strong className="is-error">{report.counts.error}</strong><small>Integrity or data errors</small></div>
            <div className="tw-health-metric"><span>WARNINGS</span><strong className="is-warning">{report.counts.warning}</strong><small>Items worth reviewing</small></div>
            <div className="tw-health-metric"><span>SCAN TIME</span><strong>{report.durationMs.toLocaleString()} ms</strong><small>{formatDateTime(report.scannedAt)}</small></div>
          </div>
        </div>

        <div className="tw-health-toolbar">
          <label className="tw-activity-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search diagnostics…" /></label>
          <div className="tw-health-filters" role="group" aria-label="Filter findings by severity">
            {(["all", "error", "warning", "info"] as SeverityFilter[]).map((value) => <button key={value} className={filter === value ? "is-active" : ""} onClick={() => setFilter(value)}>{value === "all" ? "All" : `${value.charAt(0).toUpperCase()}${value.slice(1)}`}</button>)}
          </div>
        </div>

        {findings.length === 0 ? <div className="tw-health-empty"><span className="tw-health-empty-icon">✓</span><strong>{report.findings.length === 0 ? "Your workspace passed this scan" : "No findings match this filter"}</strong><p>{report.findings.length === 0 ? "No integrity problems were identified by the current diagnostic checks." : "Choose another severity or change your search."}</p></div> : (
          <div className="tw-health-findings">
            {findings.map((finding) => <FindingCard key={finding.id} finding={finding} />)}
          </div>
        )}
        {report.truncated && <div className="tw-health-truncated">The report reached the {(2000).toLocaleString()} finding display limit. Additional findings may exist; address the highest-severity items first and run the scan again.</div>}
        <div className="tw-activity-footer">Last scan: {formatDateTime(report.scannedAt)} · {report.durationMs.toLocaleString()} ms · {report.totalRecords.toLocaleString()} records inspected.</div>
      </>}
      {!report && scanning && <div className="tw-health-empty"><span className="tw-health-empty-icon">⌁</span><strong>Inspecting workspace data</strong><p>Checking task relationships, project records, boards, dashboards, time entries and Markdown notes.</p></div>}
    </div>
  );
}

function FindingCard({ finding }: { finding: DataHealthFinding }) {
  return <article className={`tw-health-finding severity-${finding.severity}`}>
    <span className="tw-health-severity-mark">{finding.severity === "error" ? "!" : finding.severity === "warning" ? "△" : "i"}</span>
    <div className="tw-health-finding-copy"><div className="tw-health-finding-heading"><strong>{finding.title}</strong><span>{finding.category.replace(/-/g, " ")}</span></div><p>{finding.detail}</p><div className="tw-health-recommendation"><b>Suggested review</b><span>{finding.recommendation}</span></div><small>{finding.entityType} · {finding.entityId}</small></div>
  </article>;
}

function formatDateTime(timestamp: number): string { return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp)); }
