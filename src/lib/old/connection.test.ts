import assert from 'node:assert/strict';
import Module from 'node:module';
import { before, test } from 'node:test';

let client: typeof import('./client');
let origin: typeof import('./origin');
let readAccount: () => Promise<string | null> = async () => null;
const primary = 'https://siw.tpcu.edu.tw';
const backup = 'https://tnd.tpcu.edu.tw';

before(async () => {
  for (const [name, exports] of Object.entries({
    'react-native': {},
    'expo-secure-store': {
      getItemAsync: () => readAccount(),
      deleteItemAsync: async () => {},
      setItemAsync: async () => {},
    },
    '@/lib/outage': {
      systemAnswered: () => {},
      reportUnreachable: async () => ({ short: 'offline', confirmed: true }),
    },
  })) {
    const path = require.resolve(name);
    const stub = new Module(path);
    stub.exports = exports;
    stub.loaded = true;
    require.cache[path] = stub;
  }
  origin = await import('./origin');
  client = await import('./client');
});

test('concurrent screens share one primary check and skip all backups on fast success', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('ok'));
  const requests = Array.from({ length: 5 }, () => origin.legacyOrigin());
  assert.deepEqual(await Promise.all(requests), Array(5).fill(primary));
  assert.equal(await origin.legacyOrigin(), primary);
  assert.equal(fetch.mock.callCount(), 1);
  origin.legacyOriginFailed(primary);
});

test('a slow primary starts parallel backups and keeps priority over faster replies', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish!: (response: Response) => void;
  let cancelled = 0;
  const fetch = t.mock.method(globalThis, 'fetch', (url: string, options: RequestInit) => {
    if (url.startsWith(primary)) return new Promise<Response>((resolve) => { finish = resolve; });
    if (url.startsWith(backup)) return Promise.resolve(new Response('ok'));
    return new Promise<Response>((_, reject) => options.signal?.addEventListener('abort', () => {
      cancelled++;
      reject(new Error('cancelled'));
    }));
  });
  const choice = origin.legacyOrigin();
  assert.equal(fetch.mock.callCount(), 1);
  t.mock.timers.tick(150);
  assert.equal(fetch.mock.callCount(), 7);
  finish(new Response('ok'));
  assert.equal(await choice, primary);
  assert.equal(cancelled, 5);
  origin.legacyOriginFailed(primary);
});

test('a failed primary starts fallback immediately without waiting for the timer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) =>
    new Response('', { status: url.startsWith(primary) ? 503 : 200 }));
  assert.equal(await origin.legacyOrigin(), backup);
  t.mock.timers.tick(5000);
  assert.equal(fetch.mock.callCount(), 7);
  origin.legacyOriginFailed(backup);
});

test('a delayed keychain result cannot log the previous user back in after sign-out', async (t) => {
  let release!: (value: string) => void;
  readAccount = () => new Promise<string>((resolve) => { release = resolve; });
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('ok'));
  const login = client.connectLegacyAccount('10001', 'demo');
  client.clearLegacyAccount();
  release(JSON.stringify({ uid: '10001', pwd: 'demo' }));
  await login;
  assert.equal(client.legacyUid(), '');
  assert.equal(client.hasLegacyAccount(), false);
  assert.equal(fetch.mock.callCount(), 0);
});

test('unreachable hosts share a single five-second deadline', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', (_url: string, options: RequestInit) =>
    new Promise<Response>((_, reject) => options.signal?.addEventListener('abort', () => reject(new Error('timeout')))));
  const result = assert.rejects(origin.legacyOrigin(), origin.LegacyDownError);
  t.mock.timers.tick(5000);
  await result;
  t.mock.timers.tick(15000);
});

test('a failed read retries on another host even when the first root still answers', async (t) => {
  const reads: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!url.endsWith('/read')) return new Response('ok');
    reads.push(url);
    return url.startsWith(primary) ? new Response('', { status: 500 }) : new Response('schedule');
  });
  await client.signInLegacy({ uid: '10001', pwd: 'demo' });
  assert.equal(await client.legacyPost('/read', []), 'schedule');
  assert.deepEqual(reads, [primary + '/read', backup + '/read']);
  origin.legacyOriginFailed(backup);
});

test('a failed request cannot continue under a different student', async (t) => {
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!url.endsWith('/read')) return new Response('ok');
    reads++;
    if (reads === 1) {
      await client.signInLegacy({ uid: '10002', pwd: 'demo' });
      throw new Error('connection lost');
    }
    return new Response('another account');
  });
  await client.signInLegacy({ uid: '10001', pwd: 'demo' });
  await assert.rejects(client.legacyPost('/read', []), /帳號已變更/);
  assert.equal(reads, 1);
});

test('a lost delete response and a multipart server error never replay the submission', async (t) => {
  const { deleteLeave } = await import('./api');
  const writes: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const path = new URL(url).pathname;
    if (!path.endsWith('_del.jsp') && !path.endsWith('_ins.jsp')) return new Response('ok');
    writes.push(path);
    if (path.endsWith('_del.jsp')) throw new Error('response lost');
    return new Response('', { status: 500 });
  });
  await client.signInLegacy({ uid: '10001', pwd: 'demo' });
  await assert.rejects(deleteLeave({ stdkey: '1', barcode: '2', sdate: '', edate: '' }), /無法確認/);
  await assert.rejects(client.legacyPostMultipart('/tsint/ck_pro/ck001_ins.jsp', []), /無法確認/);
  assert.deepEqual(writes, ['/tsint/ck_pro/ck001_del.jsp', '/tsint/ck_pro/ck001_ins.jsp']);
});

test('legacy actions require an affirmative reply', async (t) => {
  const { deleteLeave, submitTutorSurvey } = await import('./api');
  let message = '';
  t.mock.method(globalThis, 'fetch', async () => new Response(`alert('${message}')`));
  await client.signInLegacy({ uid: '10001', pwd: 'demo' });
  const remove = () => deleteLeave({ stdkey: '1', barcode: '2', sdate: '', edate: '' });
  message = '刪除失敗';
  assert.equal((await remove()).success, false);
  message = '已刪除';
  assert.equal((await remove()).success, true);
  message = '請確認存檔';
  assert.equal((await submitTutorSurvey([], {})).success, null);
  message = '問卷已送出';
  assert.equal((await submitTutorSurvey([], {})).success, true);
});
