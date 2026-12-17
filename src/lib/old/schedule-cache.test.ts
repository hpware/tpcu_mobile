import assert from 'node:assert/strict';
import test from 'node:test';

import { scheduleEntries } from '@/lib/old/schedule';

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
