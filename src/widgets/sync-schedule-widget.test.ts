import assert from 'node:assert/strict';
import Module from 'node:module';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';

import { scheduleKey, scheduleSemestersKey } from '@/lib/old/schedule-cache';

test('sign-out cancels pending widget writes and a new session can publish its own classes', async () => {
  const writes: string[] = [];
  const platform = { OS: 'ios' };
  const widget = {
    updateTimeline(timeline: { props: { week: { course: string }[] } }[]) {
      writes.push(timeline[0].props.week[0].course);
    },
    updateSnapshot(props: { message: string }) {
      writes.push(props.message);
    },
  };
  for (const [name, exports] of Object.entries({
    'react-native': { Platform: platform },
    expo: { requireOptionalNativeModule: () => ({}) },
    './schedule-widget': { scheduleWidget: widget },
  })) {
    const path = require.resolve(name);
    const stub = new Module(path);
    stub.exports = exports;
    stub.loaded = true;
    require.cache[path] = stub;
  }
  const { watchScheduleWidget, clearScheduleWidget } = await import('./sync-schedule-widget');
  const client = new QueryClient();
  const key = scheduleKey('115,1');
  const lesson = { weekday: 1, period: '第一節', time: '0820-0910', teacher: '', classroom: '' };
  client.setQueryData(scheduleSemestersKey, [{ value: '115,1', selected: true }]);
  client.setQueryData(key, [{ ...lesson, course: '數學' }]);
  const stop = watchScheduleWidget(client);
  assert.ok(stop);
  // Stop before the dynamic widget import resolves.
  stop();
  await clearScheduleWidget();
  assert.deepEqual(writes, ['登入管城市以顯示課表']);

  client.setQueryData(key, [{ ...lesson, course: '歷史' }]);
  const stopNext = watchScheduleWidget(client);
  assert.ok(stopNext);
  stop(); // A late cleanup from the first session cannot disable its successor.
  await import('./schedule-widget');
  assert.deepEqual(writes, ['登入管城市以顯示課表', '歷史']);
  stopNext();

  platform.OS = 'android';
  assert.equal(watchScheduleWidget(client), undefined);
  await clearScheduleWidget();
  assert.equal(writes.length, 2);
});
