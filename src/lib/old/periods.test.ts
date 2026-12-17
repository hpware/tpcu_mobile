/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { daysBetween, periodText, semesterOf } from '@/lib/old/periods';

test('periodText groups runs', () => {
  assert.equal(periodText(['3', '2', '4', '6']), '第 2–4、6 節');
  assert.equal(periodText(['朝會', '1']), '朝會、第 1 節');
});

test('daysBetween lists each day with its weekday', () => {
  const days = daysBetween('1151231', '1160102');
  assert.deepEqual(days.map((d) => d.date), ['1151231', '1160101', '1160102']);
  assert.equal(days[0].title, '12月31日 週四');
  assert.equal(days[2].weekend, true);
  assert.equal(daysBetween('1151201', '').length, 1);
});

test('semesterOf follows the Aug–Jan / Feb–Jul split', () => {
  assert.equal(semesterOf('1150901'), '115,1');
  assert.equal(semesterOf('1160115'), '115,1');
  assert.equal(semesterOf('1160301'), '115,2');
});
