import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { persistQueryClientRestore, type PersistedClient, type Persister } from '@tanstack/react-query-persist-client';

import { PERSIST_MAX_AGE, resetForSignIn, watchQueryCache } from './query-cache';

function setup() {
  const client = new QueryClient();
  const writes: PersistedClient[] = [];
  const persister: Persister = {
    persistClient: (snapshot) => { writes.push(snapshot); },
    restoreClient: () => writes.at(-1),
    removeClient: () => { writes.length = 0; },
  };
  const cache = watchQueryCache(client, persister, 'test');
  return { client, writes, cache, persister };
}

test('polls, keep-alives and forms do not serialize the offline cache', async () => {
  const { client, writes, cache } = setup();
  for (const key of [['session', 'renew'], ['legacy', 'leave-form'], ['uptime'], ['captcha'], ['bill']]) {
    client.setQueryData(key, 'temporary');
    cache.flush();
  }
  await cache.stop();
  assert.equal(writes.length, 0);
});

test('one flush captures the latest results and invalidations, excluding temporary data', async () => {
  const { client, writes, cache, persister } = setup();
  const key = ['legacy', 'schedule', '115,1'];
  client.setQueryData(key, ['old']);
  client.setQueryData(['uptime'], 'temporary');
  client.setQueryData(key, ['new']);
  client.setQueryData(['legacy', 'grades'], []);
  await client.invalidateQueries({ queryKey: key });
  cache.flush();
  cache.flush();
  await cache.stop();
  assert.equal(writes.length, 1);
  const next = new QueryClient();
  await persistQueryClientRestore({ queryClient: next, persister, buster: 'test' });
  assert.deepEqual(next.getQueryData(key), ['new']);
  assert.equal(next.getQueryState(key)?.isInvalidated, true);
  assert.deepEqual(next.getQueryData(['legacy', 'grades']), []);
  assert.equal(next.getQueryData(['uptime']), undefined);
});

test('stopping on logout discards pending work and waits for an in-flight write before deletion', async () => {
  const { client, writes, cache, persister } = setup();
  let finish = () => {};
  const write = new Promise<void>((resolve) => { finish = resolve; });
  persister.persistClient = async (snapshot) => {
    await write;
    writes.push(snapshot);
  };
  client.setQueryData(['legacy', 'grades'], ['first']);
  cache.flush();
  await Promise.resolve();
  client.setQueryData(['legacy', 'grades'], ['second']);
  let stopped = false;
  const stopping = cache.stop().then(() => {
    stopped = true;
    return persister.removeClient();
  });
  await Promise.resolve();
  assert.equal(stopped, false);
  finish();
  await stopping;
  client.clear();
  cache.flush();
  await cache.stop();
  assert.equal(writes.length, 0);
});

test('login shares the public status request while clearing all private data and mutations', async () => {
  const client = new QueryClient();
  let calls = 0;
  const options = { queryKey: ['uptime'], queryFn: async () => ++calls, staleTime: 30_000 };
  const pending = client.fetchQuery(options);
  client.setQueryData(['uptime', 'private'], 'private');
  client.setQueryData(['legacy', 'grades'], 'private');
  client.setQueryData(['captcha'], 'private');
  client.getMutationCache().build(client, { mutationKey: ['form'] });
  resetForSignIn(client);
  await Promise.all([pending, client.fetchQuery(options)]);
  resetForSignIn(client);
  assert.equal(await client.fetchQuery(options), 1);
  assert.equal(calls, 1);
  assert.equal(client.getMutationCache().getAll().length, 0);
  assert.deepEqual(client.getQueryCache().getAll().map((q) => q.queryKey), [['uptime']]);
  await client.invalidateQueries({ queryKey: options.queryKey });
  assert.equal(await client.fetchQuery(options), 2);
  client.clear();
});

test('a fresh save does not keep renewing week-old queries', async () => {
  const { client, writes, cache } = setup();
  const oldKey = ['legacy', 'schedule', '110,1'];
  client.setQueryData(oldKey, ['stale'], { updatedAt: Date.now() - PERSIST_MAX_AGE - 1 });
  client.setQueryData(['legacy', 'grades'], ['fresh']);
  cache.flush();
  await cache.stop();
  assert.deepEqual(writes[0].clientState.queries.map((q) => q.queryKey), [['legacy', 'grades']]);
  assert.deepEqual(client.getQueryData(oldKey), ['stale']);
});
