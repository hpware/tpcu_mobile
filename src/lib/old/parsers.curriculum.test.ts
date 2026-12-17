/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCurriculum } from '@/lib/old/parsers';

// ag305.jsp, trimmed: a title table, the 學制 / 系所 lines, then the course table whose 開課學年度
// cells hold the slash in a <font>. The real header row has a stray </td>.
const HEADERS = ['序號', '開課學年度', '科目', '學分數', '授課時數', '必選修', '開課別', '課程領域', '課程類別', '需過科數', '需修學分數', '開課科系'];

function curriculumPage(rows: string[][]) {
  const row = (r: string[]) =>
    `<tr align=center bgcolor=#eeeff0 style="color:blue;"><td>${r[0]}</td><td>${r[1].replace('/', '<font color=black><b>/</b></font>')}</td>${r
      .slice(2)
      .map((c) => `<td>${c}</td>`)
      .join('')}</tr>`;
  return `<form name=thisform><table><tr><td><font><b>課程列表</b></font></td></tr></table>
    <table><tr><td align=left>學制：日間部二技</td></tr><tr><td align=left>系所：測試科</td></tr></table><br>
    <table><tr align=center>${HEADERS.map((h) => `<td nowrap>${h}</td>`).join('')}</td></tr>${rows.map(row).join('')}</table></form>`;
}

test('parseCurriculum: reads 學制, 系所 and every course row', () => {
  const page = curriculumPage([
    ['1', '113/1', '服務學習(I)', '0', '1.0', '必修', '學期', '通識科目', '通識必修', '1', '0', '測試科'],
    ['2', '113/1', '程式設計入門', '3.0', '3.0', '必修', '學期', '專業科目', '專業必修', '1', '0', '測試科'],
    ['3', '113/2', '資料結構概論', '2.0', '2.0', '選修', '學期', '專業科目', '專業選修', '1', '0', '測試科'],
    ['4', '114/1', '通識選修課程', '2.0', '2.0', '選修', '學期', '通識科目', '通識選修', '1', '0', '測試科'],
  ]);
  const { program, department, courses } = parseCurriculum(page);
  assert.equal(program, '日間部二技');
  assert.equal(department, '測試科');
  assert.equal(courses.length, 4);
  assert.deepEqual(courses[0], {
    semester: '113-1',
    name: '服務學習(I)',
    credits: 0,
    hours: 1,
    required: true,
    category: '通識必修',
    placeholder: false,
  });
  assert.equal(courses[1].credits, 3);
  assert.equal(courses[2].required, false);
  assert.equal(courses[2].semester, '113-2');
  assert.equal(courses[3].placeholder, true);
  assert.equal(courses[3].category, '通識選修');
});

test('parseCurriculum: a page without the table has no courses', () => {
  assert.deepEqual(parseCurriculum('<html></html>'), { program: '', department: '', courses: [] });
});
