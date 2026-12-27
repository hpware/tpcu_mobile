import assert from 'node:assert/strict';
import test from 'node:test';

import { parseAbsencePage, parseCourseSearch, parseMidterm, parseSchedule, parseSelect } from './parsers';

function row(...cells: string[]) {
  return '<tr>' + cells.map((c) => '<td>' + c + '</td>').join('') + '</tr>';
}

test('semester options preserve quoted whitespace and match the requested id exactly', () => {
  const html = '<select name="yms" id="yms_other"><option value="wrong">其他</select>' +
    '<select id = "yms"><option selected value = "115, 1">本學期<option value=114,2>上學期</select>';
  assert.deepEqual(parseSelect(html, 'yms'), [
    { value: '115, 1', label: '本學期', selected: true },
    { value: '114,2', label: '上學期', selected: false },
  ]);
});

test('missing teachers leave the room in its own slot', () => {
  const html = '<table>' + row('節', '一', '二', '三', '四', '五', '節', '六', '節', '日') +
    row('第一節<br>0820-0910', '英文<br>&nbsp;<br>成306', '國文<br><br>成307',
      '歷史<br>\n  林老師<br>\n  成308', '', '', '', '', '', '') + '</table>';
  assert.deepEqual(parseSchedule(html).map((e) => [e.teacher, e.classroom]), [
    ['', '成306'], ['', '成307'], ['林老師', '成308'],
  ]);
});

test('timetable cells keep nested formatting, entities, blank lines and weekend times', () => {
  const html = '<table>' + row('節', '一', '二', '三', '四', '五', '節', '六', '節', '日') +
    row('第一節<br>0820-0910', '<b>程式&amp;設計【必】</b><BR>林老師<br/>成306', '&nbsp;', '', '', '',
      '第二節<br />0920-1010', '英文<br />&nbsp;<br>三真.', '第三節<br>1020-1110', '國文\n李老師') + '</table>';
  assert.deepEqual(parseSchedule(html), [
    { weekday: 1, period: '第一節', time: '0820-0910', course: '程式&設計', teacher: '林老師', classroom: '成306' },
    { weekday: 6, period: '第二節', time: '0920-1010', course: '英文', teacher: '', classroom: '' },
    { weekday: 7, period: '第三節', time: '1020-1110', course: '國文', teacher: '李老師', classroom: '' },
  ]);
});

test('attendance maps the original headers and retains the empty-page notice', () => {
  const html = '<table>' + row('項次', '日期', '朝會', '自', '1') + row('1', '115/09/17（四）', '', '遲到', '事假') + '</table>';
  assert.deepEqual(parseAbsencePage(html), {
    entries: [
      { date: '115/09/17', weekday: '四', period: '早自習', type: '遲到' },
      { date: '115/09/17', weekday: '四', period: '1', type: '事假' },
    ],
    emptyMessage: '',
  });
  assert.deepEqual(parseAbsencePage('<p>查無缺曠請假資料！</p>'), { entries: [], emptyMessage: '查無缺曠請假資料！' });
});

test('midterms use the inner score table even with nested summaries', () => {
  const inner = '<table>' + row('科　目', '期中成績', '備註') + row('國文', '75', '') +
    row('總修學分', '<table>' + row('3') + '</table>') + '</table>';
  const result = parseMidterm('<table>' + row(inner) + '</table>');
  assert.deepEqual(result.entries.map((e) => e.course), ['國文']);
  assert.equal(parseMidterm('查無成績！\n其他').notice, '查無成績！');
});

test('course lists ignore outer layout rows and preserve column order', () => {
  const inner = '<table>' + row('科目', '選課代號') + row('資料結構', '123') + '</table>';
  const courses = parseCourseSearch('<table>' + row(inner) + row('layout', '456') + '</table>');
  assert.deepEqual(courses.map((c) => c.code), ['123']);
});
