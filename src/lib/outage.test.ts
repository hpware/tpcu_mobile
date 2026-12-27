/// <reference types="node" />
import assert from 'node:assert/strict';
import Module from 'node:module';
import { before, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

let reportUnreachable: typeof import('./outage').reportUnreachable;
let changeState: (state: string) => void;

before(async () => {
  const AppState = {
    currentState: 'active',
    addEventListener(_event: string, listener: typeof changeState) {
      changeState = listener;
    },
  };
  for (const [name, exports] of Object.entries({
    'react-native': { AppState },
    'expo-network': { getNetworkStateAsync: async () => ({ isConnected: true }) },
    '@/lib/campus-network': { getCampusNetwork: async () => null },
    '@/lib/api/school-site': { getUptime: async () => null },
  })) {
    const path = require.resolve(name);
    const stub = new Module(path);
    stub.exports = exports;
    stub.loaded = true;
    require.cache[path] = stub;
  }
  ({ reportUnreachable } = await import('./outage'));
});

test('both systems share a pending internet probe and retry after success or failure', async (t) => {
  const probe = Promise.withResolvers<Response>();
  const request = t.mock.method(globalThis, 'fetch', () => probe.promise);
  const reports = [reportUnreachable('sw'), reportUnreachable('siw')];
  await setImmediate();
  assert.equal(request.mock.callCount(), 1);
  probe.resolve(new Response('ok'));
  assert.deepEqual((await Promise.all(reports)).map((o) => o.short), ['新校務系統沒有回應', '舊校務系統沒有回應']);

  request.mock.mockImplementation(async () => { throw new Error('offline'); });
  assert.equal((await reportUnreachable('sw')).kind, 'offline');
  request.mock.mockImplementation(async () => new Response('ok'));
  assert.equal((await reportUnreachable('sw')).kind, 'unreachable');
  assert.equal(request.mock.callCount(), 3);
});

for (const boundary of ['one second', 'app state change']) {
  test(`after ${boundary} a late probe cannot clear its replacement`, async (t) => {
    let now = 0;
    t.mock.method(performance, 'now', () => now);
    const old = Promise.withResolvers<Response>();
    const fresh = Promise.withResolvers<Response>();
    const request = t.mock.method(globalThis, 'fetch', () => old.promise);
    const first = reportUnreachable('sw');
    await setImmediate();
    now = 999;
    const joined = reportUnreachable('siw');
    await setImmediate();
    assert.equal(request.mock.callCount(), 1);

    if (boundary === 'one second') now = 1000;
    else {
      changeState('background');
      changeState('active');
    }
    request.mock.mockImplementation(() => fresh.promise);
    const replacement = reportUnreachable('sw');
    await setImmediate();
    assert.equal(request.mock.callCount(), 2);
    old.reject(new Error('offline'));
    assert.deepEqual((await Promise.all([first, joined])).map((o) => o.kind), ['offline', 'offline']);

    const another = reportUnreachable('siw');
    await setImmediate();
    assert.equal(request.mock.callCount(), 2);
    fresh.resolve(new Response('ok'));
    assert.deepEqual((await Promise.all([replacement, another])).map((o) => o.kind), ['unreachable', 'unreachable']);
  });
}
