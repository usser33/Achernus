export const CRM_STAGES = [
  { id: 'lead', label: 'Lead', probability: 10, color: '#8290a8' },
  { id: 'qualified', label: 'Qualified', probability: 25, color: '#70a9e8' },
  { id: 'proposal', label: 'Proposal', probability: 50, color: '#9a8cff' },
  { id: 'negotiation', label: 'Negotiation', probability: 75, color: '#e3b46a' },
  { id: 'won', label: 'Won', probability: 100, color: '#60c7a0' },
  { id: 'lost', label: 'Lost', probability: 0, color: '#e47782' }
];
export const CRM_DEFAULT_CURRENCY = 'USD';
export const CRM_OPEN_STAGES = ['lead', 'qualified', 'proposal', 'negotiation'];

export function normalizeCrmData(value = {}) {
  const contacts = Array.isArray(value.contacts) ? value.contacts.filter(isRecord).map((item) => ({
    id: clean(item.id), name: clean(item.name), email: clean(item.email), phone: clean(item.phone), role: clean(item.role), companyId: nullable(item.companyId),
    lifecycleStage: ['lead', 'prospect', 'customer', 'partner', 'inactive'].includes(item.lifecycleStage) ? item.lifecycleStage : 'lead',
    owner: clean(item.owner), nextFollowUpAt: finiteOrNull(item.nextFollowUpAt), tags: cleanArray(item.tags), projectIds: cleanArray(item.projectIds),
    linkedTaskIds: cleanArray(item.linkedTaskIds), notes: clean(item.notes), createdAt: finiteOr(item.createdAt, Date.now()), updatedAt: finiteOr(item.updatedAt, Date.now())
  })).filter((item) => item.id && item.name) : [];
  const companies = Array.isArray(value.companies) ? value.companies.filter(isRecord).map((item) => ({
    id: clean(item.id), name: clean(item.name), website: clean(item.website), domain: clean(item.domain), industry: clean(item.industry), size: clean(item.size),
    owner: clean(item.owner), tags: cleanArray(item.tags), projectIds: cleanArray(item.projectIds), notes: clean(item.notes),
    createdAt: finiteOr(item.createdAt, Date.now()), updatedAt: finiteOr(item.updatedAt, Date.now())
  })).filter((item) => item.id && item.name) : [];
  const deals = Array.isArray(value.deals) ? value.deals.filter(isRecord).map((item) => {
    const stage = CRM_STAGES.some((entry) => entry.id === item.stage) ? item.stage : 'lead';
    const stageProbability = CRM_STAGES.find((entry) => entry.id === stage)?.probability ?? 10;
    return {
      id: clean(item.id), title: clean(item.title), value: Math.max(0, finiteOr(item.value, 0)), currency: (clean(item.currency) || CRM_DEFAULT_CURRENCY).toUpperCase(),
      stage, probability: clamp(finiteOr(item.probability, stageProbability), 0, 100), companyId: nullable(item.companyId), contactId: nullable(item.contactId),
      projectId: nullable(item.projectId), linkedTaskIds: cleanArray(item.linkedTaskIds), owner: clean(item.owner), expectedCloseAt: finiteOrNull(item.expectedCloseAt),
      nextStep: clean(item.nextStep), description: clean(item.description), createdAt: finiteOr(item.createdAt, Date.now()), updatedAt: finiteOr(item.updatedAt, Date.now()),
      wonAt: finiteOrNull(item.wonAt), lostAt: finiteOrNull(item.lostAt)
    };
  }).filter((item) => item.id && item.title) : [];
  const activities = Array.isArray(value.activities) ? value.activities.filter(isRecord).map((item) => ({
    id: clean(item.id), type: ['call', 'email', 'meeting', 'note', 'task'].includes(item.type) ? item.type : 'note', title: clean(item.title), description: clean(item.description),
    contactId: nullable(item.contactId), companyId: nullable(item.companyId), dealId: nullable(item.dealId), projectId: nullable(item.projectId), taskId: nullable(item.taskId),
    occurredAt: finiteOr(item.occurredAt, Date.now()), createdAt: finiteOr(item.createdAt, Date.now())
  })).filter((item) => item.id && item.title) : [];
  return { contacts, companies, deals, activities };
}

export function buildCrmDashboardMetrics(data = {}, now = Date.now()) {
  const normalized = normalizeCrmData(data);
  const openDeals = normalized.deals.filter((deal) => CRM_OPEN_STAGES.includes(deal.stage));
  const won = normalized.deals.filter((deal) => deal.stage === 'won');
  const lost = normalized.deals.filter((deal) => deal.stage === 'lost');
  const closed = won.length + lost.length;
  const pipelineValue = sum(openDeals, (deal) => deal.value);
  const weightedForecast = sum(openDeals, (deal) => deal.value * deal.probability / 100);
  const wonValue = sum(won, (deal) => deal.value);
  const staleDeals = openDeals.filter((deal) => now - deal.updatedAt >= 14 * DAY).sort((a, b) => a.updatedAt - b.updatedAt);
  const stageBreakdown = CRM_STAGES.map((stage) => {
    const deals = normalized.deals.filter((deal) => deal.stage === stage.id);
    return { ...stage, count: deals.length, value: sum(deals, (deal) => deal.value) };
  });
  return {
    totalContacts: normalized.contacts.length, totalCompanies: normalized.companies.length, openDeals: openDeals.length,
    pipelineValue, weightedForecast, wonCount: won.length, lostCount: lost.length, wonValue,
    winRate: closed ? won.length / closed * 100 : 0, averageDeal: won.length ? wonValue / won.length : 0,
    staleDeals: staleDeals.slice(0, 5), stageBreakdown,
    hotDeals: openDeals.slice().sort((a, b) => b.value - a.value).slice(0, 5),
    recentActivities: normalized.activities.slice().sort((a, b) => b.occurredAt - a.occurredAt).slice(0, 6),
    followUpsDue: normalized.contacts.filter((contact) => contact.nextFollowUpAt != null && contact.nextFollowUpAt <= now).length
  };
}

export function buildPipelineReport(data = {}, now = Date.now()) {
  const normalized = normalizeCrmData(data);
  const deals = normalized.deals;
  const open = deals.filter((deal) => CRM_OPEN_STAGES.includes(deal.stage));
  const won = deals.filter((deal) => deal.stage === 'won');
  const lost = deals.filter((deal) => deal.stage === 'lost');
  const stageRows = CRM_STAGES.map((stage) => {
    const rows = deals.filter((deal) => deal.stage === stage.id);
    return { ...stage, count: rows.length, value: sum(rows, (deal) => deal.value), weighted: sum(rows, (deal) => deal.value * deal.probability / 100) };
  });
  const ageing = [
    { id: '0-7', label: '0–7 days', min: 0, max: 7 }, { id: '8-30', label: '8–30 days', min: 8, max: 30 },
    { id: '31-90', label: '31–90 days', min: 31, max: 90 }, { id: '90+', label: '90+ days', min: 91, max: Infinity }
  ].map((bucket) => {
    const rows = open.filter((deal) => { const age = Math.floor(Math.max(0, now - deal.createdAt) / DAY); return age >= bucket.min && age <= bucket.max; });
    return { ...bucket, count: rows.length, value: sum(rows, (deal) => deal.value), deals: rows };
  });
  return {
    openValue: sum(open, (deal) => deal.value), weightedForecast: sum(open, (deal) => deal.value * deal.probability / 100),
    wonValue: sum(won, (deal) => deal.value), lostValue: sum(lost, (deal) => deal.value),
    winRate: won.length + lost.length ? won.length / (won.length + lost.length) * 100 : 0,
    stageRows, ageing, staleDeals: open.filter((deal) => now - deal.updatedAt >= 30 * DAY).sort((a, b) => a.updatedAt - b.updatedAt), ownerRows: groupDeals(open, 'owner')
  };
}

export function buildSalesReport(data = {}, now = Date.now(), monthCount = 6) {
  const normalized = normalizeCrmData(data);
  const won = normalized.deals.filter((deal) => deal.stage === 'won');
  const lost = normalized.deals.filter((deal) => deal.stage === 'lost');
  const wonRevenue = sum(won, (deal) => deal.value);
  const lostValue = sum(lost, (deal) => deal.value);
  const closedValue = wonRevenue + lostValue;
  const months = [];
  const today = new Date(now);
  const count = Math.max(1, Math.floor(monthCount));
  const first = new Date(today.getFullYear(), today.getMonth() - count + 1, 1);
  for (let index = 0; index < count; index += 1) {
    const date = new Date(first.getFullYear(), first.getMonth() + index, 1);
    const start = date.getTime();
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
    const revenue = won.filter((deal) => deal.wonAt != null && deal.wonAt >= start && deal.wonAt < end);
    const losses = lost.filter((deal) => deal.lostAt != null && deal.lostAt >= start && deal.lostAt < end);
    months.push({ key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`, label: date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }), revenue: sum(revenue, (deal) => deal.value), lostValue: sum(losses, (deal) => deal.value), wonCount: revenue.length, lostCount: losses.length });
  }
  return {
    wonRevenue, lostValue, captureRate: closedValue > 0 ? wonRevenue / closedValue * 100 : 0, averageDeal: won.length ? wonRevenue / won.length : 0,
    wonCount: won.length, lostCount: lost.length, months, topWins: won.slice().sort((a, b) => b.value - a.value).slice(0, 6), ownerRows: groupDeals(won, 'owner')
  };
}

export function buildActivityReport(data = {}, now = Date.now(), weekCount = 8) {
  const activities = normalizeCrmData(data).activities;
  const currentWeek = startOfWeek(now);
  const count = Math.max(1, Math.floor(weekCount));
  const weeks = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const start = currentWeek - index * WEEK;
    const end = start + WEEK;
    weeks.push({ start, end, label: new Date(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), count: activities.filter((item) => item.occurredAt >= start && item.occurredAt < end).length });
  }
  const typeRows = ['call', 'email', 'meeting', 'note', 'task'].map((type) => ({ type, count: activities.filter((item) => item.type === type).length }));
  const byContact = new Map();
  for (const activity of activities) {
    if (!activity.contactId) continue;
    const row = byContact.get(activity.contactId) ?? { contactId: activity.contactId, count: 0, lastAt: 0 };
    row.count += 1; row.lastAt = Math.max(row.lastAt, activity.occurredAt); byContact.set(activity.contactId, row);
  }
  return { totalActivities: activities.length, typeRows, weeks, topContacts: [...byContact.values()].sort((a, b) => b.count - a.count).slice(0, 8), recentActivities: activities.slice().sort((a, b) => b.occurredAt - a.occurredAt).slice(0, 10), last30Days: activities.filter((item) => item.occurredAt >= now - 30 * DAY).length };
}
export function stageProbability(stage) { return CRM_STAGES.find((item) => item.id === stage)?.probability ?? 10; }
function groupDeals(deals, key) { const groups = new Map(); for (const deal of deals) { const label = String(deal[key] ?? '').trim() || 'Unassigned'; const row = groups.get(label) ?? { label, count: 0, value: 0 }; row.count += 1; row.value += deal.value; groups.set(label, row); } return [...groups.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)); }
function startOfWeek(value) { const date = new Date(value); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - ((date.getDay() + 6) % 7)); return date.getTime(); }
function sum(rows, selector) { return rows.reduce((total, item) => total + (Number.isFinite(selector(item)) ? selector(item) : 0), 0); }
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
function clean(value) { return typeof value === 'string' ? value.trim() : ''; }
function nullable(value) { return typeof value === 'string' && value.trim() ? value.trim() : null; }
function finiteOr(value, fallback) { const number = Number(value); return Number.isFinite(number) ? number : fallback; }
function finiteOrNull(value) { if (value === null || value === undefined || value === '') return null; const number = Number(value); return Number.isFinite(number) ? number : null; }
function cleanArray(value) { return Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean))] : []; }
function isRecord(value) { return typeof value === 'object' && value !== null && !Array.isArray(value); }
const DAY = 86_400_000;
const WEEK = 7 * DAY;
