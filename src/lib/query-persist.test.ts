import assert from 'node:assert/strict';
import Module from 'node:module';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';

test('failed file deletion allows logout and another student cannot restore the leftover cache', async () => {
  let snapshot = '';
  class File {
    get exists() { return !!snapshot; }
    create() {}
    async write(value: string) { snapshot = value; }
    async text() { return snapshot; }
    delete() { throw new Error('cannot delete'); }
  }
  for (const [name, exports] of Object.entries({
    'react-native': { Platform: { OS: 'ios' } },
    'expo-constants': {},
    'expo-file-system': { File, Paths: {} },
  })) {
    const path = require.resolve(name);
    const stub = new Module(path);
    stub.exports = exports;
    stub.loaded = true;
    require.cache[path] = stub;
  }
  const { persistOptions, queryPersister } = await import('./query-persist');
  const client = new QueryClient();
  const key = ['legacy', 'grades'];
  client.setQueryData(key, 'private');
  await persistQueryClientSave({ queryClient: client, ...persistOptions('10001') });
  client.clear();
  await persistQueryClientRestore({ queryClient: client, ...persistOptions('10001') });
  assert.equal(client.getQueryData(key), 'private');
  client.clear();
  await queryPersister.removeClient();
  assert.ok(snapshot);
  await persistQueryClientRestore({ queryClient: client, ...persistOptions('10002') });
  assert.equal(client.getQueryData(key), undefined);
});
