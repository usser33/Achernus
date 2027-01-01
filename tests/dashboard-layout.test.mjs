import test from 'node:test';
import assert from 'node:assert/strict';
import { insertDashboardWidgetRow, normalizeDashboardWidgetConfiguration, normalizeWorkspaceColumns, reorderDashboardWidgetRows } from '../src/domain/dashboards/dashboard-layout.mjs';

test('widget configuration uses safe defaults for invalid layout values', () => {
  const result = normalizeDashboardWidgetConfiguration('focus-list', { span: 99, height: 'giant', limit: 1000, title: '   ' });
  assert.deepEqual(result, { span: 8, height: 'regular', limit: 20, title: 'Focus list' });
});

test('widget configuration preserves supported settings and clamps bounds', () => {
  const result = normalizeDashboardWidgetConfiguration('upcoming', { span: 12, height: 'tall', limit: 0, title: 'Next actions', days: 14 });
  assert.deepEqual(result, { span: 12, height: 'tall', limit: 1, title: 'Next actions', days: 14 });
});

test('widget configuration rejects empty or excessively long titles', () => {
  const empty = normalizeDashboardWidgetConfiguration('time-summary', { title: '' });
  const long = normalizeDashboardWidgetConfiguration('time-summary', { title: 'x'.repeat(100) });
  assert.equal(empty.title, 'Time summary');
  assert.equal(long.title.length, 80);
});

test('custom page blocks receive content defaults and preserve edited text safely', () => {
  const heading = normalizeDashboardWidgetConfiguration('heading-block', {});
  const text = normalizeDashboardWidgetConfiguration('text-block', { body: 'A workspace introduction' });
  const callout = normalizeDashboardWidgetConfiguration('callout-block', {});
  const divider = normalizeDashboardWidgetConfiguration('divider-block', {});
  const longText = normalizeDashboardWidgetConfiguration('text-block', { body: 'x'.repeat(13000) });

  assert.equal(heading.body, 'Add a short introduction for this section.');
  assert.equal(text.body, 'A workspace introduction');
  assert.equal(callout.body, 'Add an important note, reminder or idea.');
  assert.equal(Object.hasOwn(divider, 'body'), false);
  assert.equal(longText.body.length, 12000);
  assert.equal(heading.span, 12);
  assert.equal(divider.span, 12);
});

test('widget reordering applies requested order and preserves unspecified widgets', () => {
  const rows = [{ id: 'a', order: 0 }, { id: 'b', order: 1 }, { id: 'c', order: 2 }];
  assert.deepEqual(reorderDashboardWidgetRows(rows, ['c', 'a']), [
    { id: 'c', order: 0 }, { id: 'a', order: 1 }, { id: 'b', order: 2 }
  ]);
});

test('widget reordering ignores unknown and duplicate identifiers', () => {
  const rows = [{ id: 'a', order: 0 }, { id: 'b', order: 1 }];
  assert.deepEqual(reorderDashboardWidgetRows(rows, ['unknown', 'b', 'b', 'a']), [
    { id: 'b', order: 0 }, { id: 'a', order: 1 }
  ]);
});

test('columns widget configuration normalizes nested editorial blocks and keeps at least two columns', () => {
  const normalized = normalizeDashboardWidgetConfiguration('columns-block', {
    columnGap: 50,
    columns: [{ id: 'left', blocks: [{ id: 'title', type: 'heading-block', title: 'Overview' }, { id: 'bad', type: 'person-overview' }] }]
  });
  assert.equal(normalized.columns.length, 2);
  assert.equal(normalized.columns[0].blocks.length, 1);
  assert.equal(normalized.columnGap, 32);
  assert.equal(normalizeWorkspaceColumns([]).length, 2);
});

test('nested columns retain supported live widget configuration but reject recursive column sections', () => {
  const columns = normalizeWorkspaceColumns([
    { id: 'left', blocks: [
      { id: 'contacts', type: 'company-contacts', title: 'Priority contacts', configuration: { title: 'Priority contacts', limit: 10, span: 6, height: 'regular' } },
      { id: 'recursive', type: 'columns-block', title: 'Do not nest this' }
    ] },
    { id: 'right', blocks: [] }
  ]);
  assert.equal(columns[0].blocks.length, 1);
  assert.equal(columns[0].blocks[0].type, 'company-contacts');
  assert.equal(columns[0].blocks[0].configuration.title, 'Priority contacts');
  assert.equal(columns[0].blocks[0].configuration.limit, 10);
});

test('insertDashboardWidgetRow places a new block exactly after the selected section', () => {
  const existing = [{ id: 'a', order: 0 }, { id: 'b', order: 1 }, { id: 'c', order: 2 }];
  const result = insertDashboardWidgetRow(existing, { id: 'x', order: 3 }, 'a');
  assert.deepEqual(result, [
    { id: 'a', order: 0 }, { id: 'x', order: 1 }, { id: 'b', order: 2 }, { id: 'c', order: 3 }
  ]);
});
