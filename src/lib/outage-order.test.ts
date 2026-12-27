import assert from 'node:assert/strict';
import Module from 'node:module';
import test from 'node:test';

test('a later successful request supersedes slow diagnostics only for its own system', async () => {
  const network = Promise.withResolvers<{ isConnected: boolean }>();
  for (const [name, exports] of Object.entries({
    'react-native': { AppState: { currentState: 'active', addEventListener: () => {} } },
    'expo-network': { getNetworkStateAsync: () => network.promise },
    '@/lib/campus-network': {},
  })) {
    const path = require.resolve(name);
    const stub = new Module(path);
    stub.exports = exports;
    stub.loaded = true;
    require.cache[path] = stub;
  }
  const { onOutage, reportUnreachable, systemAnswered } = await import('./outage');
  const alerts: string[] = [];
  const unsubscribe = onOutage((outage) => alerts.push(outage.system));
  const pending = [reportUnreachable('sw'), reportUnreachable('siw')];
  systemAnswered('sw');
  network.resolve({ isConnected: false });
  await Promise.all(pending);
  unsubscribe();
  assert.deepEqual(alerts, ['siw']);
});
