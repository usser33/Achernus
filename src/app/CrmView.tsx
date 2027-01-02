import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import type { App } from "obsidian";
import { confirmWithModal } from "../platform/obsidian/NativeDialogs";
import { EMPTY_CRM_WORKSPACE_DATA, type CrmActivity, type CrmCompany, type CrmContact, type CrmDeal, type CrmDealStage, type CrmWorkspaceData, type Project, type Task } from "../core/models/entities";
import type { CrmService } from "../domain/crm/CrmService";
import { CRM_STAGES, buildActivityReport, buildCrmDashboardMetrics, buildPipelineReport, buildSalesReport, stageProbability } from "../domain/crm/crm-analytics.mjs";

type CrmTab = "dashboard" | "pipeline" | "contacts" | "companies" | "activities";
type CrmReport = "pipeline" | "sales" | "activity";
type CrmGraphTarget = { type: "contact" | "company" | "deal" | "activity"; id: string };
type EditorState =
  | { type: "contact"; record?: CrmContact }
  | { type: "company"; record?: CrmCompany }
  | { type: "deal"; record?: CrmDeal }
  | { type: "activity"; record?: CrmActivity }
  | null;

interface Props { app: App; service: CrmService; projects: Project[]; tasks: Task[]; onSelectProject: (id: string) => void; onSelectTask: (id: string) => void; initialObject?: CrmGraphTarget | null; onInitialObjectHandled?: () => void; }

const money = (value: number, currency = "USD") => {
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(Number.isFinite(value) ? value : 0); }
  catch { return `${currency} ${Math.round(Number.isFinite(value) ? value : 0).toLocaleString()}`; }
};
const dateLabel = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const dateInput = (value: number | null | undefined) => { if (value == null) return ""; const date = new Date(value); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; };
const dateValue = (value: FormDataEntryValue | null) => { const text = String(value ?? "").trim(); if (!text) return null; const [year, month, day] = text.split("-").map(Number); return Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day) ? new Date(year, month - 1, day, 12).getTime() : null; };
const valueText = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const valuesText = (form: FormData, key: string) => form.getAll(key).map(String).filter(Boolean);

export function CrmView({ app, service, projects, tasks, onSelectProject, onSelectTask, initialObject, onInitialObjectHandled }: Props) {
  const [data, setData] = useState<CrmWorkspaceData>(EMPTY_CRM_WORKSPACE_DATA);
  const [initialDataReady, setInitialDataReady] = useState(false);
  const [tab, setTab] = useState<CrmTab>("dashboard");
  const [report, setReport] = useState<CrmReport | null>(null);
  const [query, setQuery] = useState("");
  const [pipelineMode, setPipelineMode] = useState<"kanban" | "table">("kanban");
  const [editor, setEditor] = useState<EditorState>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stageFilter, setStageFilter] = useState<CrmDealStage | "all">("all");
  const [currencyFilter, setCurrencyFilter] = useState("all");

  const refresh = async () => { try { setData(await service.load()); setInitialDataReady(true); setError(null); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load CRM data."); setInitialDataReady(true); } };
  useEffect(() => { let active = true; const load = async () => { try { const next = await service.load(); if (active) setData(next); } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "Could not load CRM data."); } finally { if (active) setInitialDataReady(true); } }; void load(); const unsubscribe = service.subscribe(() => { if (active) void load(); }); return () => { active = false; unsubscribe(); }; }, [service]);

  useEffect(() => {
    if (!initialObject || !initialDataReady) return;
    let found = false;
    if (initialObject.type === "contact") {
      const record = data.contacts.find((item) => item.id === initialObject.id);
      if (record) { setTab("contacts"); setQuery(""); setEditor({ type: "contact", record }); found = true; }
    } else if (initialObject.type === "company") {
      const record = data.companies.find((item) => item.id === initialObject.id);
      if (record) { setTab("companies"); setQuery(""); setEditor({ type: "company", record }); found = true; }
    } else if (initialObject.type === "deal") {
      const record = data.deals.find((item) => item.id === initialObject.id);
      if (record) { setTab("pipeline"); setQuery(""); setEditor({ type: "deal", record }); found = true; }
    } else {
      const record = data.activities.find((item) => item.id === initialObject.id);
      if (record) { setTab("activities"); setQuery(record.title); found = true; }
    }
    if (!found) setError("The selected CRM record is no longer available.");
    onInitialObjectHandled?.();
  }, [data.activities, data.companies, data.contacts, data.deals, initialDataReady, initialObject, onInitialObjectHandled]);

  const metrics = useMemo(() => buildCrmDashboardMetrics(data), [data]);
  const contactById = useMemo(() => new Map(data.contacts.map((item) => [item.id, item])), [data.contacts]);
  const companyById = useMemo(() => new Map(data.companies.map((item) => [item.id, item])), [data.companies]);
  const dealById = useMemo(() => new Map(data.deals.map((item) => [item.id, item])), [data.deals]);
  const projectById = useMemo(() => new Map(projects.map((item) => [item.id, item])), [projects]);
  const taskById = useMemo(() => new Map(tasks.map((item) => [item.id, item])), [tasks]);
  const currencies = useMemo(() => [...new Set(data.deals.map((deal) => deal.currency))].sort(), [data.deals]);
  const filteredDeals = useMemo(() => data.deals.filter((deal) => {
    if (stageFilter !== "all" && deal.stage !== stageFilter) return false;
    if (currencyFilter !== "all" && deal.currency !== currencyFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const company = deal.companyId ? companyById.get(deal.companyId)?.name ?? "" : "";
    const contact = deal.contactId ? contactById.get(deal.contactId)?.name ?? "" : "";
    const project = deal.projectId ? projectById.get(deal.projectId)?.name ?? "" : "";
    return `${deal.title} ${deal.description} ${deal.owner} ${company} ${contact} ${project}`.toLowerCase().includes(q);
  }), [data.deals, stageFilter, currencyFilter, query, companyById, contactById, projectById]);
  const filteredContacts = useMemo(() => data.contacts.filter((contact) => {
    const company = contact.companyId ? companyById.get(contact.companyId)?.name ?? "" : "";
    return `${contact.name} ${contact.email} ${contact.phone} ${contact.role} ${contact.owner} ${company} ${contact.tags.join(" ")}`.toLowerCase().includes(query.trim().toLowerCase());
  }), [data.contacts, companyById, query]);
  const filteredCompanies = useMemo(() => data.companies.filter((company) => `${company.name} ${company.domain} ${company.industry} ${company.size} ${company.owner} ${company.tags.join(" ")}`.toLowerCase().includes(query.trim().toLowerCase())), [data.companies, query]);
  const filteredActivities = useMemo(() => data.activities.filter((activity) => {
    const contact = activity.contactId ? contactById.get(activity.contactId)?.name ?? "" : "";
    const company = activity.companyId ? companyById.get(activity.companyId)?.name ?? "" : "";
    const deal = activity.dealId ? dealById.get(activity.dealId)?.title ?? "" : "";
    return `${activity.title} ${activity.description} ${activity.type} ${contact} ${company} ${deal}`.toLowerCase().includes(query.trim().toLowerCase());
  }), [data.activities, contactById, companyById, dealById, query]);

  const submitEditor = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!editor) return;
    const form = new FormData(event.currentTarget); setBusy(true); setError(null);
    try {
      if (editor.type === "contact") {
        const input = {
          name: valueText(form, "name"), email: valueText(form, "email"), phone: valueText(form, "phone"), role: valueText(form, "role"),
          companyId: valueText(form, "companyId") || null, lifecycleStage: valueText(form, "lifecycleStage") as CrmContact["lifecycleStage"],
          owner: valueText(form, "owner"), nextFollowUpAt: dateValue(form.get("nextFollowUpAt")), tags: valueText(form, "tags").split(",").map((v) => v.trim()).filter(Boolean),
          projectIds: valuesText(form, "projectIds"), linkedTaskIds: valuesText(form, "linkedTaskIds"), notes: valueText(form, "notes")
        };
        if (editor.record) await service.updateContact(editor.record.id, input); else await service.createContact(input);
      } else if (editor.type === "company") {
        const input = { name: valueText(form, "name"), website: valueText(form, "website"), domain: valueText(form, "domain"), industry: valueText(form, "industry"), size: valueText(form, "size"), owner: valueText(form, "owner"), tags: valueText(form, "tags").split(",").map((v) => v.trim()).filter(Boolean), projectIds: valuesText(form, "projectIds"), notes: valueText(form, "notes") };
        if (editor.record) await service.updateCompany(editor.record.id, input); else await service.createCompany(input);
      } else if (editor.type === "deal") {
        const input = {
          title: valueText(form, "title"), value: Number(form.get("value") ?? 0), currency: valueText(form, "currency") || "USD",
          stage: valueText(form, "stage") as CrmDealStage, probability: valueText(form, "probability") === "" ? undefined : Number(form.get("probability")), companyId: valueText(form, "companyId") || null,
          contactId: valueText(form, "contactId") || null, projectId: valueText(form, "projectId") || null, linkedTaskIds: valuesText(form, "linkedTaskIds"),
          owner: valueText(form, "owner"), expectedCloseAt: dateValue(form.get("expectedCloseAt")), nextStep: valueText(form, "nextStep"), description: valueText(form, "description")
        };
        if (editor.record) await service.updateDeal(editor.record.id, input); else await service.createDeal(input);
      } else {
        await service.createActivity({ type: valueText(form, "type") as CrmActivity["type"], title: valueText(form, "title"), description: valueText(form, "description"), contactId: valueText(form, "contactId") || null, companyId: valueText(form, "companyId") || null, dealId: valueText(form, "dealId") || null, projectId: valueText(form, "projectId") || null, taskId: valueText(form, "taskId") || null, occurredAt: dateValue(form.get("occurredAt")) ?? Date.now() });
      }
      setEditor(null); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save CRM record."); }
    finally { setBusy(false); }
  };

  const moveDeal = async (deal: CrmDeal, stage: CrmDealStage) => { if (deal.stage === stage) return; try { await service.updateDeal(deal.id, { stage }); await refresh(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not move opportunity."); } };
  const deleteRecord = async (kind: "contact" | "company" | "deal" | "activity", id: string, name: string): Promise<boolean> => {
    const confirmed = await confirmWithModal(app, { title: `Delete ${kind}?`, message: `Delete ${kind} “${name}”? Related records will keep their history with the link cleared.`, confirmLabel: "Delete" });
    if (!confirmed) return false;
    try { if (kind === "contact") await service.deleteContact(id); else if (kind === "company") await service.deleteCompany(id); else if (kind === "deal") await service.deleteDeal(id); else await service.deleteActivity(id); await refresh(); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : `Could not delete ${kind}.`); return false; }
  };

  const openReport = (next: CrmReport) => { setReport(next); setQuery(""); };
  const title = report ? "CRM Reports" : "CRM";
  const subtitle = report ? "Measure pipeline health, closed revenue and relationship activity." : "Manage commercial relationships, opportunities and customer activity.";

  return <div className="tw-page tw-crm-page">
    <div className="tw-page-heading tw-crm-page-heading">
      <div><div className="tw-eyebrow">WORKSPACE / CUSTOMER RELATIONSHIPS</div><h1>{title}</h1><p>{subtitle}</p></div>
      <div className="tw-crm-heading-actions">
        {report ? <button className="tw-small-button" onClick={() => setReport(null)}>← Back to CRM</button> : <><button className="tw-small-button" onClick={() => openReport("pipeline")}>▥ Reports</button><button className="tw-primary-button" onClick={() => setEditor({ type: tab === "contacts" ? "contact" : tab === "companies" ? "company" : tab === "activities" ? "activity" : "deal" })}>＋ {tab === "contacts" ? "New contact" : tab === "companies" ? "New company" : tab === "activities" ? "Log activity" : "New deal"}</button></>}
      </div>
    </div>

    {error && <div className="tw-error" role="alert">{error}<button className="tw-error-dismiss" onClick={() => setError(null)}>Dismiss</button></div>}

    {!report ? <>
      <div className="tw-crm-tabs" role="tablist" aria-label="CRM sections">
        {([ ["dashboard", "Dashboard", "◫"], ["pipeline", "Pipeline", "⌁"], ["contacts", "Contacts", "♙"], ["companies", "Companies", "▦"], ["activities", "Activities", "◷"] ] as Array<[CrmTab, string, string]>).map(([id, label, icon]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "is-active" : ""} onClick={() => { setTab(id); setQuery(""); }}>{icon}<span>{label}</span>{id === "pipeline" && <small>{metrics.openDeals}</small>}</button>)}
      </div>
      {tab !== "dashboard" && <div className="tw-crm-toolbar"><label className="tw-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${tab}...`} /></label>{tab === "pipeline" && <><select className="tw-inline-select" value={stageFilter} onChange={(event) => setStageFilter(event.target.value as CrmDealStage | "all")}><option value="all">All stages</option>{CRM_STAGES.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}</select><select className="tw-inline-select" value={currencyFilter} onChange={(event) => setCurrencyFilter(event.target.value)}><option value="all">All currencies</option>{currencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}</select><div className="tw-view-toggle"><button className={pipelineMode === "kanban" ? "is-active" : ""} onClick={() => setPipelineMode("kanban")}>Kanban</button><button className={pipelineMode === "table" ? "is-active" : ""} onClick={() => setPipelineMode("table")}>Table</button></div></>}</div>}
      {tab === "dashboard" && <CrmDashboard data={data} metrics={metrics} companyById={companyById} contactById={contactById} onOpenReport={openReport} onOpenDeal={(deal) => setEditor({ type: "deal", record: deal })} onGoTab={setTab} />}
      {tab === "pipeline" && (pipelineMode === "kanban" ? <div className="tw-crm-kanban">{CRM_STAGES.filter((stage) => stageFilter === "all" || stage.id === stageFilter).map((stage) => {
        const rows = filteredDeals.filter((deal) => deal.stage === stage.id);
        return <div className={`tw-crm-stage-column is-${stage.id}`} key={stage.id} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const id = event.dataTransfer.getData("text/achernus-crm-deal"); const deal = data.deals.find((item) => item.id === id); if (deal) void moveDeal(deal, stage.id as CrmDealStage); }}>
          <div className="tw-crm-stage-heading"><span className="tw-crm-stage-dot" style={{ background: stage.color }}/><strong>{stage.label}</strong><small>{rows.length}</small><b>{rows.length ? moneyForDeals(rows, (deal) => deal.value) : money(0, currencyFilter === "all" ? "USD" : currencyFilter)}</b></div>
          <div className="tw-crm-stage-cards">{rows.map((deal) => <DealCard key={deal.id} deal={deal} company={deal.companyId ? companyById.get(deal.companyId) : undefined} contact={deal.contactId ? contactById.get(deal.contactId) : undefined} project={deal.projectId ? projectById.get(deal.projectId) : undefined} onOpen={() => setEditor({ type: "deal", record: deal })} onDragStart={(event) => event.dataTransfer.setData("text/achernus-crm-deal", deal.id)} />)}{rows.length === 0 && <div className="tw-crm-stage-empty">Drop an opportunity here</div>}</div>
        </div>;
      })}</div> : <div className="tw-panel tw-crm-table-wrap"><table className="tw-crm-table"><thead><tr><th>Opportunity</th><th>Stage</th><th>Company</th><th>Project</th><th>Linked tasks</th><th>Owner</th><th>Value</th><th>Expected close</th></tr></thead><tbody>{filteredDeals.map((deal) => <tr key={deal.id}><td><button className="tw-crm-cell-link" onClick={() => setEditor({ type: "deal", record: deal })}>{deal.title}</button></td><td><span className={`tw-crm-pill is-${deal.stage}`}>{stageLabel(deal.stage)}</span></td><td>{deal.companyId ? companyById.get(deal.companyId)?.name ?? "Missing company" : "—"}</td><td>{deal.projectId ? <button className="tw-crm-cell-link" onClick={() => { if (deal.projectId) onSelectProject(deal.projectId); }}>{projectById.get(deal.projectId)?.name ?? "Missing project"}</button> : "—"}</td><td>{deal.linkedTaskIds.length ? <div className="tw-crm-linked-task-list">{deal.linkedTaskIds.map((id) => <button key={id} className="tw-crm-cell-link" onClick={() => onSelectTask(id)}>{taskById.get(id)?.issueKey ?? "Task"}</button>)}</div> : "—"}</td><td>{deal.owner || "Unassigned"}</td><td>{money(deal.value, deal.currency)}</td><td>{dateLabel(deal.expectedCloseAt)}</td></tr>)}</tbody></table>{filteredDeals.length === 0 && <EmptyState title="No opportunities found" text="Create a deal or adjust the search and filters." />}</div>)}
      {tab === "contacts" && <div className="tw-panel tw-crm-table-wrap"><table className="tw-crm-table"><thead><tr><th>Contact</th><th>Company</th><th>Role</th><th>Lifecycle</th><th>Owner</th><th>Next follow-up</th><th/></tr></thead><tbody>{filteredContacts.map((contact) => <tr key={contact.id}><td><button className="tw-crm-cell-link" onClick={() => setEditor({ type: "contact", record: contact })}>{contact.name}</button><small>{contact.email}</small></td><td>{contact.companyId ? companyById.get(contact.companyId)?.name ?? "Missing company" : "—"}</td><td>{contact.role || "—"}</td><td><span className={`tw-crm-pill is-${contact.lifecycleStage}`}>{stageLabel(contact.lifecycleStage)}</span></td><td>{contact.owner || "Unassigned"}</td><td>{dateLabel(contact.nextFollowUpAt)}</td><td><button className="tw-icon-button" onClick={() => setEditor({ type: "contact", record: contact })}>✎</button></td></tr>)}</tbody></table>{filteredContacts.length === 0 && <EmptyState title="No contacts yet" text="Create your first contact to start building your customer base." />}</div>}
      {tab === "companies" && <div className="tw-crm-company-grid">{filteredCompanies.map((company) => <article className="tw-panel tw-crm-company-card" key={company.id}><div className="tw-crm-company-mark">{company.name.slice(0, 1).toUpperCase()}</div><div className="tw-crm-company-body"><h3>{company.name}</h3><p>{company.industry || company.domain || "Company profile"}</p><div className="tw-crm-record-meta"><i>{data.contacts.filter((contact) => contact.companyId === company.id).length} contacts</i><i>{data.deals.filter((deal) => deal.companyId === company.id).length} deals</i></div><div className="tw-crm-card-actions"><button className="tw-text-button" onClick={() => setEditor({ type: "company", record: company })}>Edit company</button><button className="tw-text-button" onClick={() => setEditor({ type: "activity" })}>Log activity</button></div></div></article>)}{filteredCompanies.length === 0 && <div className="tw-panel tw-crm-empty-panel"><EmptyState title="No companies yet" text="Add organizations to connect contacts and opportunities." /></div>}</div>}
      {tab === "activities" && <div className="tw-panel tw-crm-activity-list">{filteredActivities.map((activity) => <div className="tw-crm-activity-row" key={activity.id}><span className={`tw-crm-activity-icon is-${activity.type}`}>{activityIcon(activity.type)}</span><div className="tw-crm-activity-copy"><strong>{activity.title}</strong><p>{activity.description || activity.type}</p><small>{[activity.contactId ? contactById.get(activity.contactId)?.name : null, activity.companyId ? companyById.get(activity.companyId)?.name : null, activity.dealId ? dealById.get(activity.dealId)?.title : null].filter(Boolean).join(" · ") || "General activity"}</small></div><time>{dateLabel(activity.occurredAt)}</time><button className="tw-icon-button" onClick={() => void deleteRecord("activity", activity.id, activity.title)}>×</button></div>)}{filteredActivities.length === 0 && <EmptyState title="No activities recorded" text="Log calls, emails, meetings, notes and follow-up tasks." />}</div>}
    </> : <CrmReports report={report} data={data} companyById={companyById} contactById={contactById} onChange={setReport} onOpenDeal={(deal) => setEditor({ type: "deal", record: deal })} />}

    {editor && <CrmEditor editor={editor} data={data} projects={projects} tasks={tasks} busy={busy} onClose={() => setEditor(null)} onSubmit={(event) => { void submitEditor(event); }} onDelete={editor.record ? () => { const record = editor.record!; const label = "name" in record ? record.name : record.title; void deleteRecord(editor.type, record.id, label).then((deleted) => { if (deleted) setEditor(null); }); } : undefined} />}
  </div>;
}

function CrmDashboard({ data, metrics, companyById, contactById, onOpenReport, onOpenDeal, onGoTab }: { data: CrmWorkspaceData; metrics: ReturnType<typeof buildCrmDashboardMetrics>; companyById: Map<string, CrmCompany>; contactById: Map<string, CrmContact>; onOpenReport: (report: CrmReport) => void; onOpenDeal: (deal: CrmDeal) => void; onGoTab: (tab: CrmTab) => void }) {
  const openDeals = data.deals.filter((deal) => ["lead", "qualified", "proposal", "negotiation"].includes(deal.stage));
  const wonDeals = data.deals.filter((deal) => deal.stage === "won");
  return <div className="tw-crm-dashboard">
    <div className="tw-crm-kpis">
      <Kpi label="Open pipeline" value={moneyForDeals(openDeals, (deal) => deal.value)} detail={`${metrics.openDeals} active opportunities`} accent="violet" />
      <Kpi label="Weighted forecast" value={moneyForDeals(openDeals, (deal) => deal.value * deal.probability / 100)} detail="Probability-adjusted value" accent="blue" />
      <Kpi label="Won revenue" value={moneyForDeals(wonDeals, (deal) => deal.value)} detail={`${metrics.wonCount} won deals`} accent="green" />
      <Kpi label="Win rate" value={`${metrics.winRate.toFixed(1)}%`} detail={`${metrics.wonCount} won · ${metrics.lostCount} lost`} accent="amber" />
      <Kpi label="Contacts" value={String(metrics.totalContacts)} detail={`${metrics.totalCompanies} companies`} accent="slate" />
    </div>
    <div className="tw-crm-dashboard-grid">
      <section className="tw-panel tw-crm-panel-wide"><PanelHeading title="Pipeline by stage" detail="Opportunity count and value across the sales cycle" action="Pipeline report" onAction={() => onOpenReport("pipeline")} />
        <div className="tw-crm-stage-bars">{metrics.stageBreakdown.map((stage) => <div className="tw-crm-stage-bar-row" key={stage.id}><span>{stage.label}</span><div className="tw-crm-stage-bar-track"><i style={{ width: `${Math.max(stage.count ? 4 : 0, stage.count / Math.max(1, metrics.stageBreakdown.reduce((n, row) => n + row.count, 0)) * 100)}%`, background: stage.color }}/></div><b>{stage.count}</b><small>{moneyForDeals(data.deals.filter((deal) => deal.stage === stage.id), (deal) => deal.value)}</small></div>)}</div>
      </section>
      <section className="tw-panel"><PanelHeading title="Hot deals" detail="Top active opportunities by value" action="Open pipeline" onAction={() => onGoTab("pipeline")} />
        {metrics.hotDeals.length ? metrics.hotDeals.map((deal) => <button className="tw-crm-compact-row" key={deal.id} onClick={() => onOpenDeal(deal)}><span><strong>{deal.title}</strong><small>{deal.companyId ? companyById.get(deal.companyId)?.name ?? "Company" : "Unlinked company"}</small></span><b>{money(deal.value, deal.currency)}</b></button>) : <EmptyInline text="No open opportunities yet." />}
      </section>
      <section className="tw-panel"><PanelHeading title="Stale deals" detail="No updates in 14+ days" />
        {metrics.staleDeals.length ? metrics.staleDeals.map((deal) => <button className="tw-crm-compact-row" key={deal.id} onClick={() => onOpenDeal(deal)}><span><strong>{deal.title}</strong><small>Last updated {dateLabel(deal.updatedAt)}</small></span><b>{money(deal.value, deal.currency)}</b></button>) : <EmptyInline text="No stale deals. Pipeline is up to date." />}
      </section>
      <section className="tw-panel tw-crm-panel-wide"><PanelHeading title="Recent activity" detail="Latest commercial interactions" action="View activities" onAction={() => onGoTab("activities")} />
        {metrics.recentActivities.length ? metrics.recentActivities.map((item) => <div className="tw-crm-activity-row tw-crm-activity-row-compact" key={item.id}><span className={`tw-crm-activity-icon is-${item.type}`}>{activityIcon(item.type)}</span><div className="tw-crm-activity-copy"><strong>{item.title}</strong><small>{item.contactId ? contactById.get(item.contactId)?.name ?? "Contact" : "Unlinked contact"} · {stageLabel(item.type)}</small></div><time>{dateLabel(item.occurredAt)}</time></div>) : <EmptyInline text="Log a call, email or meeting to build your activity history." />}
      </section>
      <section className="tw-panel"><PanelHeading title="Customer base" detail="Relationship coverage" action="Contacts" onAction={() => onGoTab("contacts")} />
        <div className="tw-crm-customer-stats"><div><b>{metrics.totalContacts}</b><span>Contacts</span></div><div><b>{metrics.totalCompanies}</b><span>Companies</span></div><div><b>{metrics.followUpsDue}</b><span>Follow-ups due</span></div></div>
        <div className="tw-crm-report-shortcuts"><button onClick={() => onOpenReport("pipeline")}>Pipeline report ↗</button><button onClick={() => onOpenReport("sales")}>Sales report ↗</button><button onClick={() => onOpenReport("activity")}>Activity report ↗</button></div>
      </section>
    </div>
  </div>;
}

function CrmReports({ report, data, companyById, contactById, onChange, onOpenDeal }: { report: CrmReport; data: CrmWorkspaceData; companyById: Map<string, CrmCompany>; contactById: Map<string, CrmContact>; onChange: (report: CrmReport) => void; onOpenDeal: (deal: CrmDeal) => void }) {
  const currencies = useMemo(() => [...new Set(data.deals.map((deal) => deal.currency))].sort(), [data.deals]);
  const [selectedCurrency, setSelectedCurrency] = useState("");
  const currency = currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0] ?? "USD";
  const reportData = useMemo(() => ({ ...data, deals: data.deals.filter((deal) => deal.currency === currency) }), [data, currency]);
  const pipeline = useMemo(() => buildPipelineReport(reportData), [reportData]);
  const sales = useMemo(() => buildSalesReport(reportData), [reportData]);
  const activity = useMemo(() => buildActivityReport(data), [data]);
  const maxMonth = Math.max(1, ...sales.months.map((item) => item.revenue), ...sales.months.map((item) => item.lostValue));
  const maxWeek = Math.max(1, ...activity.weeks.map((item) => item.count));
  return <div className="tw-crm-reports">
    <div className="tw-crm-report-toolbar"><div className="tw-crm-report-tabs">{([ ["pipeline", "Pipeline"], ["sales", "Sales"], ["activity", "Activity"] ] as Array<[CrmReport, string]>).map(([id, label]) => <button className={report === id ? "is-active" : ""} key={id} onClick={() => onChange(id)}>{label} Report</button>)}</div>{report !== "activity" && currencies.length > 1 && <label className="tw-crm-report-currency"><span>Currency</span><select className="tw-inline-select" value={currency} onChange={(event) => setSelectedCurrency(event.target.value)}>{currencies.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}</div>
    {report === "pipeline" && <>
      <div className="tw-crm-report-kpis"><Kpi label="Open pipeline" value={money(pipeline.openValue, currency)} detail="Total active value"/><Kpi label="Weighted forecast" value={money(pipeline.weightedForecast, currency)} detail="Based on stage probability"/><Kpi label="Won" value={money(pipeline.wonValue, currency)} detail="Closed successfully"/><Kpi label="Win rate" value={`${pipeline.winRate.toFixed(1)}%`} detail="Won / closed deals"/></div>
      <div className="tw-crm-report-grid"><section className="tw-panel"><PanelHeading title="Pipeline by stage" detail="Count, value and weighted forecast"/>{pipeline.stageRows.map((row) => <div className="tw-crm-report-stage" key={row.id}><div><span className="tw-crm-stage-dot" style={{ background: row.color }}/><strong>{row.label}</strong><small>{row.count} deals</small><b>{money(row.value, currency)}</b></div><div className="tw-crm-stage-bar-track"><i style={{ width: `${pipeline.openValue ? row.value / Math.max(1, pipeline.openValue + pipeline.wonValue + pipeline.lostValue) * 100 : 0}%`, background: row.color }}/></div><small>Weighted {money(row.weighted, currency)}</small></div>)}</section>
      <section className="tw-panel"><PanelHeading title="Deal ageing" detail="How long open opportunities have been in the pipeline"/>{pipeline.ageing.map((row) => <div className="tw-crm-age-row" key={row.id}><span>{row.label}</span><b>{row.count}</b><small>{money(row.value, currency)}</small></div>)}</section></div>
      <section className="tw-panel"><PanelHeading title="Stale opportunities" detail="Open deals with no changes in 30+ days"/>{pipeline.staleDeals.length ? pipeline.staleDeals.map((deal) => <button className="tw-crm-compact-row" key={deal.id} onClick={() => onOpenDeal(deal)}><span><strong>{deal.title}</strong><small>{stageLabel(deal.stage)} · Updated {dateLabel(deal.updatedAt)}</small></span><b>{money(deal.value, deal.currency)}</b></button>) : <EmptyInline text="No stale opportunities." />}</section>
    </>}
    {report === "sales" && <>
      <div className="tw-crm-report-kpis"><Kpi label="Won revenue" value={money(sales.wonRevenue, currency)} detail={`${sales.wonCount} closed-won deals`}/><Kpi label="Lost value" value={money(sales.lostValue, currency)} detail={`${sales.lostCount} closed-lost deals`}/><Kpi label="Capture rate" value={`${sales.captureRate.toFixed(1)}%`} detail="Won value / total closed value"/><Kpi label="Average deal" value={money(sales.averageDeal, currency)} detail="Average won opportunity"/></div>
      <section className="tw-panel"><PanelHeading title="Monthly sales" detail="Revenue and lost value by explicit close date"/><div className="tw-crm-month-chart">{sales.months.map((month) => <div className="tw-crm-month-column" key={month.key}><div className="tw-crm-month-bars"><i title={`Revenue ${money(month.revenue, currency)}`} style={{ height: `${month.revenue / maxMonth * 100}%` }}/><i title={`Lost ${money(month.lostValue, currency)}`} className="is-lost" style={{ height: `${month.lostValue / maxMonth * 100}%` }}/></div><small>{month.label}</small><b>{money(month.revenue, currency)}</b></div>)}</div><div className="tw-crm-chart-legend"><i/> Won revenue <i className="is-lost"/> Lost value</div></section>
      <div className="tw-panel"><PanelHeading title="Top wins" detail="Largest successfully closed opportunities"/>{sales.topWins.length ? sales.topWins.map((deal) => <button className="tw-crm-compact-row" key={deal.id} onClick={() => onOpenDeal(deal)}><span><strong>{deal.title}</strong><small>{deal.companyId ? companyById.get(deal.companyId)?.name ?? "Company" : "No company"} · Closed {dateLabel(deal.wonAt)}</small></span><b>{money(deal.value, deal.currency)}</b></button>) : <EmptyInline text="No won opportunities yet." />}</div>
      <section className="tw-panel"><PanelHeading title="Owner leaderboard" detail="Won revenue grouped by owner"/>{sales.ownerRows.map((row) => <div className="tw-crm-age-row" key={row.label}><span>{row.label}</span><b>{row.count} wins</b><small>{money(row.value, currency)}</small></div>)}</section>
    </>}
    {report === "activity" && <>
      <div className="tw-crm-report-kpis"><Kpi label="Total activities" value={String(activity.totalActivities)} detail="All logged interactions"/><Kpi label="Last 30 days" value={String(activity.last30Days)} detail="Recent engagement"/><Kpi label="Contacts engaged" value={String(activity.topContacts.length)} detail="Contacts with recorded activity"/><Kpi label="This week" value={String(activity.weeks.at(-1)?.count ?? 0)} detail="Interactions this week"/></div>
      <div className="tw-crm-report-grid"><section className="tw-panel"><PanelHeading title="Weekly activity" detail="Last eight weeks"/><div className="tw-crm-week-chart">{activity.weeks.map((week) => <div key={week.start}><i style={{ height: `${week.count / maxWeek * 100}%` }}/><small>{week.label}</small><b>{week.count}</b></div>)}</div></section><section className="tw-panel"><PanelHeading title="Activity by type" detail="Interaction mix"/>{activity.typeRows.map((row) => <div className="tw-crm-age-row" key={row.type}><span>{stageLabel(row.type)}</span><b>{row.count}</b><small>{activity.totalActivities ? `${Math.round(row.count / activity.totalActivities * 100)}%` : "0%"}</small></div>)}</section></div>
      <section className="tw-panel"><PanelHeading title="Most engaged contacts" detail="Ranked by logged interactions"/>{activity.topContacts.length ? activity.topContacts.map((row) => <div className="tw-crm-age-row" key={row.contactId}><span>{contactById.get(row.contactId)?.name ?? "Unknown contact"}</span><b>{row.count} activities</b><small>Last {dateLabel(row.lastAt)}</small></div>) : <EmptyInline text="No contact activity to rank yet." />}</section>
      <section className="tw-panel"><PanelHeading title="Recent activity" detail="Latest ten interactions"/>{activity.recentActivities.map((row) => <div className="tw-crm-activity-row tw-crm-activity-row-compact" key={row.id}><span className={`tw-crm-activity-icon is-${row.type}`}>{activityIcon(row.type)}</span><div className="tw-crm-activity-copy"><strong>{row.title}</strong><small>{row.contactId ? contactById.get(row.contactId)?.name ?? "Contact" : "Unlinked"}</small></div><time>{dateLabel(row.occurredAt)}</time></div>)}</section>
    </>}
  </div>;
}

function CrmEditor({ editor, data, projects, tasks, busy, onClose, onSubmit, onDelete }: { editor: Exclude<EditorState, null>; data: CrmWorkspaceData; projects: Project[]; tasks: Task[]; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onDelete?: () => void }) {
  const title = `${editor.record ? "Edit" : "New"} ${editor.type === "deal" ? "opportunity" : editor.type}`;
  const selectedProjects = new Set<string>(editor.type === "contact" || editor.type === "company" ? editor.record?.projectIds ?? [] : []);
  const selectedTasks = new Set<string>(editor.type === "contact" || editor.type === "deal" ? editor.record?.linkedTaskIds ?? [] : []);
  const [selectedDealStage, setSelectedDealStage] = useState<CrmDealStage>(editor.type === "deal" ? editor.record?.stage ?? "lead" : "lead");
  const [dealProbability, setDealProbability] = useState<number>(editor.type === "deal" ? editor.record?.probability ?? stageProbability(editor.record?.stage ?? "lead") : stageProbability("lead"));
  return <div className="tw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="tw-modal tw-crm-editor" onSubmit={onSubmit}>
    <div className="tw-modal-heading"><div><span className="tw-eyebrow">CRM / RECORD</span><h2>{title}</h2></div><button type="button" className="tw-icon-button" onClick={onClose}>×</button></div>
    {editor.type === "contact" && <>
      <CrmField label="Full name"><input name="name" required defaultValue={editor.record?.name ?? ""} autoFocus placeholder="Jane Smith"/></CrmField>
      <div className="tw-crm-form-grid"><CrmField label="Email"><input name="email" type="email" defaultValue={editor.record?.email ?? ""} placeholder="jane@company.com"/></CrmField><CrmField label="Phone"><input name="phone" defaultValue={editor.record?.phone ?? ""}/></CrmField></div>
      <div className="tw-crm-form-grid"><CrmField label="Role"><input name="role" defaultValue={editor.record?.role ?? ""} placeholder="Product lead"/></CrmField><CrmField label="Lifecycle"><select name="lifecycleStage" defaultValue={editor.record?.lifecycleStage ?? "lead"}>{["lead", "prospect", "customer", "partner", "inactive"].map((stage) => <option key={stage} value={stage}>{stageLabel(stage)}</option>)}</select></CrmField></div>
      <CrmField label="Company"><select name="companyId" defaultValue={editor.record?.companyId ?? ""}><option value="">No company</option>{data.companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></CrmField>
      <div className="tw-crm-form-grid"><CrmField label="Owner"><input name="owner" defaultValue={editor.record?.owner ?? ""}/></CrmField><CrmField label="Next follow-up"><input name="nextFollowUpAt" type="date" defaultValue={dateInput(editor.record?.nextFollowUpAt)}/></CrmField></div>
      <CrmField label="Tags (comma-separated)"><input name="tags" defaultValue={(editor.record?.tags ?? []).join(", ")}/></CrmField>
      <CrmField label="Related projects"><select name="projectIds" multiple defaultValue={[...selectedProjects]} size={Math.min(4, Math.max(2, projects.length))}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></CrmField>
      <CrmField label="Related tasks"><select name="linkedTaskIds" multiple defaultValue={[...selectedTasks]} size={Math.min(5, Math.max(2, tasks.length))}>{tasks.filter((task) => task.archivedAt === null).map((task) => <option key={task.id} value={task.id}>{task.issueKey} · {task.title}</option>)}</select></CrmField>
      <CrmField label="Notes"><textarea name="notes" rows={3} defaultValue={editor.record?.notes ?? ""}/></CrmField>
    </>}
    {editor.type === "company" && <>
      <CrmField label="Company name"><input name="name" required defaultValue={editor.record?.name ?? ""} autoFocus/></CrmField>
      <div className="tw-crm-form-grid"><CrmField label="Website"><input name="website" type="url" defaultValue={editor.record?.website ?? ""} placeholder="https://example.com"/></CrmField><CrmField label="Domain"><input name="domain" defaultValue={editor.record?.domain ?? ""} placeholder="example.com"/></CrmField></div>
      <div className="tw-crm-form-grid"><CrmField label="Industry"><input name="industry" defaultValue={editor.record?.industry ?? ""}/></CrmField><CrmField label="Company size"><select name="size" defaultValue={editor.record?.size ?? ""}><option value="">Not specified</option>{["1–10", "11–50", "51–200", "201–500", "501–1000", "1000+"].map((value) => <option key={value}>{value}</option>)}</select></CrmField></div>
      <CrmField label="Account owner"><input name="owner" defaultValue={editor.record?.owner ?? ""}/></CrmField><CrmField label="Tags (comma-separated)"><input name="tags" defaultValue={(editor.record?.tags ?? []).join(", ")}/></CrmField>
      <CrmField label="Related projects"><select name="projectIds" multiple defaultValue={[...selectedProjects]} size={Math.min(4, Math.max(2, projects.length))}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></CrmField><CrmField label="Notes"><textarea name="notes" rows={3} defaultValue={editor.record?.notes ?? ""}/></CrmField>
    </>}
    {editor.type === "deal" && <>
      <CrmField label="Opportunity title"><input name="title" required defaultValue={editor.record?.title ?? ""} autoFocus placeholder="Enterprise renewal"/></CrmField>
      <div className="tw-crm-form-grid"><CrmField label="Value"><input name="value" type="number" min="0" step="0.01" defaultValue={editor.record?.value ?? 0}/></CrmField><CrmField label="Currency"><select name="currency" defaultValue={editor.record?.currency ?? "USD"}>{["USD", "EUR", "GBP", "ARS", "ZAR", "CAD", "AUD", "BRL"].map((currency) => <option key={currency}>{currency}</option>)}</select></CrmField></div>
      <div className="tw-crm-form-grid"><CrmField label="Stage"><select name="stage" value={selectedDealStage} onChange={(event) => { const nextStage = event.target.value as CrmDealStage; setSelectedDealStage(nextStage); if (!editor.record) setDealProbability(stageProbability(nextStage)); }}>{CRM_STAGES.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}</select></CrmField><CrmField label="Probability (%)"><input name="probability" type="number" min="0" max="100" value={dealProbability} onChange={(event) => setDealProbability(Number(event.target.value))}/></CrmField></div>
      <div className="tw-crm-form-grid"><CrmField label="Company"><select name="companyId" defaultValue={editor.record?.companyId ?? ""}><option value="">No company</option>{data.companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></CrmField><CrmField label="Primary contact"><select name="contactId" defaultValue={editor.record?.contactId ?? ""}><option value="">No contact</option>{data.contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}</option>)}</select></CrmField></div>
      <div className="tw-crm-form-grid"><CrmField label="Linked project"><select name="projectId" defaultValue={editor.record?.projectId ?? ""}><option value="">No project</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></CrmField><CrmField label="Expected close"><input name="expectedCloseAt" type="date" defaultValue={dateInput(editor.record?.expectedCloseAt)}/></CrmField></div>
      <CrmField label="Owner"><input name="owner" defaultValue={editor.record?.owner ?? ""}/></CrmField><CrmField label="Linked tasks"><select name="linkedTaskIds" multiple defaultValue={[...selectedTasks]} size={Math.min(5, Math.max(2, tasks.length))}>{tasks.filter((task) => task.archivedAt === null).map((task) => <option key={task.id} value={task.id}>{task.issueKey} · {task.title}</option>)}</select></CrmField>
      <CrmField label="Next step"><input name="nextStep" defaultValue={editor.record?.nextStep ?? ""} placeholder="Schedule discovery call"/></CrmField><CrmField label="Description"><textarea name="description" rows={3} defaultValue={editor.record?.description ?? ""}/></CrmField>
    </>}
    {editor.type === "activity" && <>
      <div className="tw-crm-form-grid"><CrmField label="Type"><select name="type"><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="note">Note</option><option value="task">Task</option></select></CrmField><CrmField label="Date"><input name="occurredAt" type="date" defaultValue={dateInput(Date.now())}/></CrmField></div>
      <CrmField label="Subject"><input name="title" required autoFocus placeholder="Quarterly review with Acme"/></CrmField><CrmField label="Description"><textarea name="description" rows={3}/></CrmField>
      <div className="tw-crm-form-grid"><CrmField label="Contact"><select name="contactId"><option value="">No contact</option>{data.contacts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></CrmField><CrmField label="Company"><select name="companyId"><option value="">No company</option>{data.companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></CrmField></div>
      <CrmField label="Opportunity"><select name="dealId"><option value="">No opportunity</option>{data.deals.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></CrmField><div className="tw-crm-form-grid"><CrmField label="Project"><select name="projectId"><option value="">No project</option>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></CrmField><CrmField label="Task"><select name="taskId"><option value="">No task</option>{tasks.filter((task) => task.archivedAt === null).map((item) => <option key={item.id} value={item.id}>{item.issueKey} · {item.title}</option>)}</select></CrmField></div>
    </>}
    <div className="tw-modal-actions">{onDelete && <button type="button" className="tw-danger-button" onClick={onDelete}>Delete</button>}<button type="button" className="tw-small-button" onClick={onClose}>Cancel</button><button type="submit" className="tw-primary-button" disabled={busy}>{busy ? "Saving…" : editor.record ? "Save changes" : "Create record"}</button></div>
  </form></div>;
}

function CrmField({ label, children }: { label: string; children: React.ReactNode }) { return <label className="tw-field-label tw-crm-field">{label}{children}</label>; }
function Kpi({ label, value, detail, accent = "violet" }: { label: string; value: string; detail: string; accent?: string }) { return <div className={`tw-panel tw-crm-kpi is-${accent}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>; }
function PanelHeading({ title, detail, action, onAction }: { title: string; detail: string; action?: string; onAction?: () => void }) { return <div className="tw-panel-heading tw-crm-panel-heading"><div><h2>{title}</h2><p>{detail}</p></div>{action && <button className="tw-text-button" onClick={onAction}>{action} ↗</button>}</div>; }
function DealCard({ deal, company, contact, project, onOpen, onDragStart }: { deal: CrmDeal; company?: CrmCompany; contact?: CrmContact; project?: Project; onOpen: () => void; onDragStart: (event: React.DragEvent<HTMLButtonElement>) => void }) { return <button className="tw-crm-deal-card" draggable onDragStart={onDragStart} onClick={onOpen}><div className="tw-crm-deal-card-top"><span>{company?.name ?? "Unlinked company"}</span><b>{money(deal.value, deal.currency)}</b></div><strong>{deal.title}</strong><div className="tw-crm-deal-card-meta"><span>{contact?.name ?? "No contact"}</span>{project && <i>{project.name}</i>}</div><div className="tw-crm-probability"><span><i style={{ width: `${deal.probability}%` }}/></span><small>{deal.probability}% probability</small></div></button>; }
function EmptyState({ title, text }: { title: string; text: string }) { return <div className="tw-crm-empty-state"><span>◇</span><strong>{title}</strong><p>{text}</p></div>; }
function EmptyInline({ text }: { text: string }) { return <div className="tw-crm-empty-inline">{text}</div>; }
function stageLabel(value: string): string { return value.replace(/[-_]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function activityIcon(type: string): string { return ({ call: "☎", email: "✉", meeting: "▦", note: "▤", task: "✓" } as Record<string, string>)[type] ?? "•"; }
function moneyForDeals(deals: CrmDeal[], selector: (deal: CrmDeal) => number): string {
  const totals = new Map<string, number>();
  for (const deal of deals) totals.set(deal.currency, (totals.get(deal.currency) ?? 0) + (Number.isFinite(selector(deal)) ? selector(deal) : 0));
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, value]) => money(value, currency)).join(" · ") || money(0);
}
