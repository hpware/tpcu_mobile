import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';

import type { ScheduleEntry } from './parsers';
import { watchCurrentSchedule } from './schedule-cache';

const terms = ['legacy', 'schedule-semesters'];
const current = ['legacy', 'schedule', '115, 1'];
const previous = ['legacy', 'schedule', '114,2'];
const math = { course: '數學', period: '第一節', weekday: 1, time: '0820-0910', teacher: '王老師', classroom: '成306' };
const history = { ...math, course: '歷史' };

test('a successful empty semester list clears the widget, while an unresolved list leaves it alone', () => {
  const client = new QueryClient();
  const updates: ScheduleEntry[][] = [];
  const stop = watchCurrentSchedule(client, (entries) => updates.push(entries));
  assert.deepEqual(updates, []);
  client.setQueryData(terms, []);
  client.setQueryData(terms, [{ value: current[2] }]);
  client.setQueryData(current, [math]);
  client.setQueryData(terms, []);
  client.setQueryData(current, [history]);
  stop();
  assert.deepEqual(updates, [[], [math], []]);
});

test('a refresh updates the widget without a mounted screen, including an empty timetable', async () => {
  const client = new QueryClient();
  client.setQueryData(terms, [{ value: previous[2] }, { value: current[2], selected: true }]);
  client.setQueryData(current, { entries: [math] });
  const updates: ScheduleEntry[][] = [];
  const stop = watchCurrentSchedule(client, (entries) => updates.push(entries));
  assert.deepEqual(updates, [[math]]);
  assert.equal(client.getQueryCache().find({ queryKey: current })?.getObserversCount(), 0);
  client.setQueryData(previous, [math]);
  await client.invalidateQueries({ queryKey: current });
  await client.fetchQuery({ queryKey: current, queryFn: async () => [history] });
  client.setQueryData(current, []);
  stop();
  client.setQueryData(current, [math]);
  assert.deepEqual(updates, [[math], [history], []]);
});

test('a semester change picks up cached classes regardless of which result arrived first', () => {
  const client = new QueryClient();
  const updates: ScheduleEntry[][] = [];
  const stop = watchCurrentSchedule(client, (entries) => updates.push(entries));
  client.setQueryData(previous, [history]);
  assert.deepEqual(updates, []);
  client.setQueryData(terms, [{ value: previous[2] }]);
  client.setQueryData(current, [math]);
  client.setQueryData(terms, [{ value: current[2], selected: true }]);
  client.setQueryData(terms, [{ value: current[2], selected: true }]);
  client.setQueryData(previous, []);
  stop();
  assert.deepEqual(updates, [[history], [math]]);
});
