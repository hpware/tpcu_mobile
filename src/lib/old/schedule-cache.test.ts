import assert from 'node:assert/strict';
import test from 'node:test';

import { classStatus, scheduleEntries, upcomingDay, weekBlocks } from '@/lib/old/schedule';

const entry = { weekday: 1, period: '第二節', time: '0920-1010', course: '虛擬實境', teacher: '', classroom: '' };

test('scheduleEntries: the plain list the schedule key stores', () => {
  assert.deepEqual(scheduleEntries([entry]), [entry]);
});

test('scheduleEntries: the { entries } shape older builds could leave in the cache', () => {
  assert.deepEqual(scheduleEntries({ entries: [entry], courses: [] }), [entry]);
});

test('scheduleEntries: anything else is an empty schedule, not a crash', () => {
  assert.deepEqual(scheduleEntries(undefined), []);
  assert.deepEqual(scheduleEntries({}), []);
});

test('home transitions from countdown to live and then to the next school day', () => {
  const blocks = weekBlocks([entry, { ...entry, weekday: 3 }]);
  const first = blocks[0];
  assert.deepEqual(classStatus(first, 540, true), { status: '20 分鐘後' });
  assert.deepEqual(classStatus(first, 540, false), {});
  assert.deepEqual(classStatus(first, 560, false), { live: true, status: '上課中' });
  assert.deepEqual(classStatus(first, 610, false), { dimmed: true, status: '已結束' });
  const next = upcomingDay(blocks, 1, 610);
  assert.equal(next?.weekday, 3);
  assert.deepEqual(classStatus(blocks[1], null, true), {});
});
