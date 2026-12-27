import assert from 'node:assert/strict';
import test from 'node:test';

import { getUptime, UPTIME_SITE } from './school-site';

function feed(updatedAt: string) {
  return Response.json({ status: 'success', updatedAt, monitors: [], pageComponents: [] });
}

test('overlapping uptime callers share one request and a settled result is never reused', async (t) => {
  const pending = Promise.withResolvers<Response>();
  const request = t.mock.method(globalThis, 'fetch', () => pending.promise);
  const calls = [getUptime(), getUptime(), getUptime()];
  assert.equal(request.mock.callCount(), 1);
  assert.equal(request.mock.calls[0].arguments[0], `${UPTIME_SITE}/feed/json`);
  pending.resolve(feed('first'));
  assert.deepEqual((await Promise.all(calls)).map((result) => result.updatedAt), ['first', 'first', 'first']);

  request.mock.mockImplementation(async () => feed('next'));
  assert.equal((await getUptime()).updatedAt, 'next');
  assert.equal(request.mock.callCount(), 2);
});

test('failed uptime requests reject every caller and allow an immediate retry', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await Promise.all([getUptime(), getUptime()].map((call) => assert.rejects(call, /狀態頁回應 503/)));
  assert.equal(request.mock.callCount(), 1);

  request.mock.mockImplementation(async () => feed('recovered'));
  assert.equal((await getUptime()).updatedAt, 'recovered');
  assert.equal(request.mock.callCount(), 2);
});

test('a late uptime response cannot clear the request that replaced it', async (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const old = Promise.withResolvers<Response>();
  const fresh = Promise.withResolvers<Response>();
  const request = t.mock.method(globalThis, 'fetch', () => old.promise);
  const first = getUptime();
  now = 999;
  const overlapping = getUptime();
  assert.equal(request.mock.callCount(), 1);

  now = 1000;
  request.mock.mockImplementation(() => fresh.promise);
  const replacement = getUptime();
  assert.equal(request.mock.callCount(), 2);
  old.resolve(feed('old'));
  assert.equal((await first).updatedAt, 'old');
  assert.equal((await overlapping).updatedAt, 'old');

  const another = getUptime();
  assert.equal(request.mock.callCount(), 2);
  fresh.resolve(feed('fresh'));
  assert.equal((await replacement).updatedAt, 'fresh');
  assert.equal((await another).updatedAt, 'fresh');
});
