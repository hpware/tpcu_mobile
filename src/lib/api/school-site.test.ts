import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isDownStatus, parseUptime, schoolSystemsStatus, statusLabel } from './school-site';

const updatedAt = '2026-12-22T05:30:38Z';

function feed(rows: [number, string, string][], reports: [number, string, string][] = []) {
  return parseUptime({
    updatedAt,
    monitors: rows.map(([id, status]) => ({ id, status })),
    pageComponents: rows.map(([monitorId, , description], order) => ({
      monitorId, name: '服務' + monitorId, description, order, groupOrder: 1, groupId: 1,
    })),
    statusReports: reports.map(([id, status, reason]) => ({
      updatedAt, status, title: '服務' + id + ' · ' + reason, monitors: [id],
    })),
  });
}

test('diagnostics replace host names without hiding a portal outage or certificate warning', () => {
  const result = feed([[7, 'error', 'TLS 憑證已過期 · HTTP 503'], [4, 'degraded', 'TLS 憑證已過期']]);
  assert.deepEqual(schoolSystemsStatus(result), { sw: 'error', siw: 'degraded' });
  assert.equal(result.detail, '1 項連線異常');
  assert.equal(statusLabel('degraded', 'TLS 憑證已過期'), '憑證過期');
  assert.equal(isDownStatus('degraded'), false);
});

test('only the three hosts used for legacy sign-in determine its availability', () => {
  const siw = (status: string) => schoolSystemsStatus(feed([
    [2, 'success', 'proxy2.tpcu.edu.tw'], [4, 'error', 'HTTP 500'],
    [5, 'error', 'timeout'], [1, status, '71.tpcu.edu.tw'],
  ])).siw;
  assert.equal(siw('error'), 'error');
  assert.equal(siw('success'), 'success');
  assert.equal(siw('unknown'), 'unknown');
  assert.equal(schoolSystemsStatus(feed([[4, 'error', 'timeout']])).siw, 'unknown');
});

test('announced shutdowns and blocks are counted separately from outages', () => {
  const result = feed([
    [7, 'error', '暫停服務'], [6, 'error', '公告封鎖 · 維護'], [4, 'success', 'siw.tpcu.edu.tw'],
  ], [[7, 'investigating', '暫停服務'], [6, 'investigating', '公告封鎖 · 維護']]);
  assert.deepEqual(result.summary, [
    { status: 'blocked', count: 1 }, { status: 'shutdown', count: 1 }, { status: 'success', count: 1 },
  ]);
  assert.equal(result.detail, '監測正常');
  assert.equal(schoolSystemsStatus(result).sw, 'shutdown');
  assert.equal(isDownStatus('shutdown'), true);
  assert.equal(isDownStatus('blocked'), true);
});

test('resolved reports and school notices do not override observed failures', () => {
  const result = feed([[7, 'error', 'HTTP 503']], [
    [7, 'resolved', 'HTTP 503'], [7, 'investigating', '學校已通報 · HTTP 503'],
  ]);
  assert.equal(result.reports.length, 1);
  assert.equal(schoolSystemsStatus(result).sw, 'error');
});

test('empty, missing, and unrecognized checks never show as healthy', () => {
  assert.equal(feed([]).detail, '尚無監測資料');
  const result = parseUptime({
    updatedAt, monitors: [{ id: 4, status: 'new-state' }],
    pageComponents: [7, 4, null].map((monitorId, order) => ({
      monitorId, name: '服務', description: '', order, groupOrder: 0, groupId: null,
    })),
  });
  assert.equal(result.detail, '3 項狀態未知');
  assert.deepEqual(schoolSystemsStatus(result), { sw: 'unknown', siw: 'unknown' });
  assert.equal(isDownStatus('unknown'), false);
});

test('settings reports maintenance both alone and alongside healthy checks', () => {
  const maintenance: [number, string, string] = [7, 'maintenance', '例行維護'];
  assert.equal(feed([maintenance]).detail, '1 項維護中');
  assert.equal(feed([maintenance, [4, 'success', 'siw.tpcu.edu.tw']]).detail, '1 項維護中');
  assert.equal(feed([maintenance, [4, 'error', 'HTTP 503']]).detail, '1 項連線異常');
});

test('announcement-only feeds report blocks and shutdowns instead of missing data', () => {
  const shutdown: [number, string, string] = [7, 'error', '暫停服務'];
  const block: [number, string, string] = [6, 'error', '公告封鎖 · 維護'];
  const reports: [number, string, string][] = [[7, 'investigating', shutdown[2]], [6, 'investigating', block[2]]];
  assert.equal(feed([shutdown], reports).detail, '1 項公告停機');
  assert.equal(feed([block], reports).detail, '1 項公告封鎖');
  assert.equal(feed([block, shutdown], reports).detail, '1 項公告封鎖、1 項公告停機');
  assert.equal(feed([block, shutdown, [4, 'error', 'HTTP 503']], reports).detail, '1 項連線異常');
});
