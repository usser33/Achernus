import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CRM_STAGES,
  buildActivityReport,
  buildCrmDashboardMetrics,
  buildPipelineReport,
  buildSalesReport,
  normalizeCrmData,
  stageProbability
} from '../src/domain/crm/crm-analytics.mjs';

const day = 86_400_000;
const now = new Date(2026, 5, 15, 12).getTime();
const stamp = (year, month, date = 15) => new Date(year, month - 1, date, 12).getTime();
const data = {
  contacts: [
    { id: 'c1', name: 'Ada Lovelace', lifecycleStage: 'customer', nextFollowUpAt: now - day, createdAt: now - 20 * day, updatedAt: now },
    { id: 'c2', name: 'Grace Hopper', lifecycleStage: 'lead', createdAt: now - 9 * day, updatedAt: now }
  ],
  companies: [{ id: 'co1', name: 'Analytical Engines', createdAt: now, updatedAt: now }],
  deals: [
    { id: 'd1', title: 'Platform license', value: 10000, currency: 'USD', stage: 'proposal', probability: 50, owner: 'Alex', createdAt: now - 4 * day, updatedAt: now - 2 * day },
    { id: 'd2', title: 'Annual renewal', value: 5000, currency: 'USD', stage: 'won', probability: 100, owner: 'Alex', createdAt: now - 60 * day, updatedAt: now, wonAt: stamp(2026, 6, 5) },
    { id: 'd3', title: 'Consulting', value: 2000, currency: 'USD', stage: 'lost', probability: 0, owner: 'Sam', createdAt: now - 95 * day, updatedAt: now, lostAt: stamp(2026, 6, 9) },
    { id: 'd4', title: 'Discovery', value: 3000, currency: 'USD', stage: 'lead', probability: 10, owner: 'Sam', createdAt: now - 35 * day, updatedAt: now - 40 * day }
  ],
  activities: [
    { id: 'a1', type: 'call', title: 'Discovery call', contactId: 'c1', occurredAt: now - 2 * day, createdAt: now - 2 * day },
    { id: 'a2', type: 'email', title: 'Proposal sent', contactId: 'c1', occurredAt: now - day, createdAt: now - day },
    { id: 'a3', type: 'meeting', title: 'Intro meeting', contactId: 'c2', occurredAt: now - 20 * day, createdAt: now - 20 * day }
  ]
};

test('normalizes CRM collections and drops malformed or nameless records', () => {
  const normalized = normalizeCrmData({ contacts: [{ id: 'c1', name: ' Ada ' }, { id: 'bad' }], deals: [{ id: 'd1', title: ' Deal ', value: -10, probability: 140 }] });
  assert.equal(normalized.contacts.length, 1);
  assert.equal(normalized.contacts[0].name, 'Ada');
  assert.equal(normalized.deals[0].value, 0);
  assert.equal(normalized.deals[0].probability, 100);
  assert.equal(normalized.deals[0].currency, 'USD');
});

test('CRM dashboard computes open pipeline, weighted forecast, win rate and follow-ups', () => {
  const result = buildCrmDashboardMetrics(data, now);
  assert.equal(result.totalContacts, 2);
  assert.equal(result.totalCompanies, 1);
  assert.equal(result.openDeals, 2);
  assert.equal(result.pipelineValue, 13000);
  assert.equal(result.weightedForecast, 5300);
  assert.equal(result.wonValue, 5000);
  assert.equal(result.winRate, 50);
  assert.equal(result.averageDeal, 5000);
  assert.equal(result.followUpsDue, 1);
  assert.equal(result.hotDeals[0].id, 'd1');
});

test('dashboard groups stage counts and identifies stale deals after fourteen days', () => {
  const result = buildCrmDashboardMetrics(data, now);
  assert.equal(result.stageBreakdown.find((row) => row.id === 'proposal').count, 1);
  assert.deepEqual(result.staleDeals.map((deal) => deal.id), ['d4']);
});

test('pipeline report applies stage probabilities, ageing buckets and stale threshold', () => {
  const result = buildPipelineReport(data, now);
  assert.equal(result.openValue, 13000);
  assert.equal(result.weightedForecast, 5300);
  assert.equal(result.wonValue, 5000);
  assert.equal(result.lostValue, 2000);
  assert.equal(result.winRate, 50);
  assert.equal(result.stageRows.find((row) => row.id === 'proposal').weighted, 5000);
  assert.equal(result.ageing.find((row) => row.id === '0-7').count, 1);
  assert.equal(result.ageing.find((row) => row.id === '31-90').count, 1);
  assert.deepEqual(result.staleDeals.map((deal) => deal.id), ['d4']);
});

test('sales report uses explicit wonAt and lostAt instead of updatedAt', () => {
  const result = buildSalesReport(data, now, 6);
  assert.equal(result.wonRevenue, 5000);
  assert.equal(result.lostValue, 2000);
  assert.equal(result.captureRate, 5000 / 7000 * 100);
  assert.equal(result.averageDeal, 5000);
  assert.equal(result.wonCount, 1);
  assert.equal(result.lostCount, 1);
  const currentMonth = result.months.at(-1);
  assert.equal(currentMonth.revenue, 5000);
  assert.equal(currentMonth.lostValue, 2000);
  assert.equal(currentMonth.wonCount, 1);
  assert.equal(currentMonth.lostCount, 1);
});

test('sales report does not attribute closed deals to a month without an explicit close date', () => {
  const result = buildSalesReport({ deals: [{ id: 'd1', title: 'Won with no close date', value: 200, stage: 'won', updatedAt: now }] }, now, 3);
  assert.equal(result.wonRevenue, 200);
  assert.equal(result.months.reduce((sum, month) => sum + month.revenue, 0), 0);
});

test('activity report breaks down interactions by type, week and contact', () => {
  const result = buildActivityReport(data, now, 8);
  assert.equal(result.totalActivities, 3);
  assert.equal(result.last30Days, 3);
  assert.equal(result.typeRows.find((row) => row.type === 'call').count, 1);
  assert.equal(result.typeRows.find((row) => row.type === 'email').count, 1);
  assert.equal(result.topContacts[0].contactId, 'c1');
  assert.equal(result.topContacts[0].count, 2);
  assert.equal(result.recentActivities[0].id, 'a2');
  assert.equal(result.weeks.length, 8);
});

test('empty CRM workspace returns finite zero metrics and complete report structures', () => {
  const dashboard = buildCrmDashboardMetrics({}, now);
  const pipeline = buildPipelineReport({}, now);
  const sales = buildSalesReport({}, now, 6);
  const activity = buildActivityReport({}, now, 8);
  assert.equal(dashboard.openDeals, 0);
  assert.equal(dashboard.winRate, 0);
  assert.ok(CRM_STAGES.length >= 6);
  assert.equal(pipeline.stageRows.length, CRM_STAGES.length);
  assert.equal(sales.months.length, 6);
  assert.equal(activity.weeks.length, 8);
  assert.equal(stageProbability('proposal'), 50);
});

test('invalid and missing CRM fields normalize to safe defaults', () => {
  const result = normalizeCrmData({ deals: [{ id: 'd1', title: 'Deal', stage: 'unknown', value: 'bad', probability: NaN, currency: '' }] });
  assert.equal(result.deals[0].stage, 'lead');
  assert.equal(result.deals[0].value, 0);
  assert.equal(result.deals[0].probability, 10);
  assert.equal(result.deals[0].currency, 'USD');
});
