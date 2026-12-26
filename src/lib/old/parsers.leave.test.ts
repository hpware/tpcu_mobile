/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classifyAlert, parseLeaveForm, parseLeaves } from '@/lib/old/parsers';

// ck001_02.jsp, trimmed to what the parser reads: a 朝會… header, then one row per day with its
// ls_dateN input and one hidden input per period (n_ = no class, h_ = pick by hand, g_ = taken).
function leaveForm(days: { date: string; weekday: string; cells: string[] }[]) {
  const row = (d: (typeof days)[number], i: number) =>
    `<tr><td><input type="hidden" id="ls_date${i + 1}" value="${d.date}">${d.date}</td><td>${d.weekday}</td>${d.cells
      .map((k, p) => `<td><input type="hidden" id="${k}_${i}_${p}" value="0"></td>`)
      .join('')}</tr>`;
  return `<input type="radio" name="rdo1" value="21#事">事假
    <table><tr><td>日期</td><td>星期</td><td>朝會</td><td>1</td><td>2</td><td>3</td></tr>${days.map(row).join('')}</table>`;
}

test('parseLeaveForm: one day is picked by hand', () => {
  const form = parseLeaveForm(leaveForm([{ date: '1151130', weekday: '一', cells: ['n', 'h', 'h', 'n'] }]));
  assert.deepEqual(form.periodOrder, ['朝會', '1', '2', '3']);
  assert.deepEqual(form.days, [{ date: '1151130', weekday: '一', scheduled: ['1', '2'], editable: true }]);
  assert.deepEqual(form.leaveTypes, [{ id: '21', short: '事', name: '事假' }]);
});

test('parseLeaveForm: only the first and last day are editable, even across a class-less weekend', () => {
  const form = parseLeaveForm(
    leaveForm([
      { date: '1151204', weekday: '五', cells: ['n', 'h', 'n', 'n'] },
      { date: '1151205', weekday: '六', cells: ['n', 'n', 'n', 'n'] },
      { date: '1151206', weekday: '日', cells: ['n', 'n', 'n', 'n'] },
      { date: '1151207', weekday: '一', cells: ['n', 'g', 'g', 'n'] },
      { date: '1151208', weekday: '二', cells: ['n', 'h', 'h', 'h'] },
    ]),
  );
  assert.deepEqual(
    form.days.map((d) => d.editable),
    [true, false, false, false, true],
  );
  assert.deepEqual(form.days[3].scheduled, ['1', '2']);
  assert.deepEqual(form.days[1].scheduled, []);
});

test('parseLeaveForm: no table means no days', () => {
  assert.deepEqual(parseLeaveForm('<html></html>').days, []);
});

// ck001_view.jsp: 12 columns, the last holding go_del(...) while a leave can still be deleted.
function leaveList(rows: string[][]) {
  const header = `<tr>${['序', '假單編號', '假別', '申請日', '起', '迄', '節數', '導師', '導師備註', '教官', '教官備註', '動作']
    .map((h) => `<td>${h}</td>`)
    .join('')}</tr>`;
  return `<table>${header}${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
}

test('parseLeaves: "/" and its full-width forms read as blank', () => {
  const [a, b] = parseLeaves(
    leaveList([
      ['1', 'B1', '系科公假', '1151203', '1151204', '1151207', '8', '/', '/', '／', '－', `<input onclick="go_del('9','B1','1151204','1151207')">`],
      ['2', 'B2', '事假', '1151101', '1151102', '1151102', '2', '已核准', '', '/', '/', '無法異動(已核准)'],
    ]),
  );
  assert.equal(a.teacherStatus, '');
  assert.equal(a.officerStatus, '');
  assert.equal(a.officerNote, '');
  assert.deepEqual(a.deleteArgs, { stdkey: '9', barcode: 'B1', sdate: '1151204', edate: '1151207' });
  assert.equal(a.periods, '8');
  assert.equal(b.teacherStatus, '已核准');
  assert.equal(b.officerStatus, '');
  assert.equal(b.deleteArgs, null);
});

test('an explicit rejection wins over an action or success word, and silence confirms nothing', () => {
  const result = (html: string) => classifyAlert(html, ['刪除', '成功'], ['失敗', '不得']);
  assert.deepEqual(result("alert('刪除失敗')"), { success: false, message: '刪除失敗' });
  assert.equal(result("alert('不得刪除')").success, false);
  assert.equal(result("alert('刪除成功')").success, true);
  assert.equal(result('<html>維護中</html>').success, null);
});
