import assert from 'node:assert/strict';
import Module from 'node:module';
import { before, test } from 'node:test';

// Exercise the real form encoding and redirects. Only native modules and the
// network are unavailable in node. Each test file runs in its own process.
let auth: typeof import('./auth');
before(async () => {
  for (const name of ['react-native', '@/lib/outage']) {
    const path = require.resolve(name);
    const stub = new Module(path);
    stub.exports = { systemAnswered: () => {} };
    stub.loaded = true;
    require.cache[path] = stub;
  }
  const { setApiUrl } = await import('../http');
  setApiUrl('https://school.invalid/portal');
  auth = await import('./auth');
});

const form = '<input type="hidden" value="test+token=" name="__RequestVerificationToken">';
const image = JSON.stringify([null, { ImgSrc: 'image' }]);
const redirect = () => new Response(null, { status: 302, headers: { location: '/home' } });

test('sign-in posts the prepared form immediately and follows the portal redirect', async (t) => {
  const replies = [new Response(form), new Response(image), redirect(), new Response('home')];
  const requests: string[] = [];
  let submitted = '';
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(init.method + ' ' + new URL(url).pathname);
    if (init.method === 'POST') submitted = String(init.body);
    return replies.shift();
  });
  const prepared = await auth.getCaptcha();
  assert.equal(prepared.image, 'image');
  assert.equal(requests.length, 2);
  await auth.login(' １０００１ ', 'demo', '１２３４５', prepared.token);
  assert.deepEqual(requests, [
    'GET /portal/B2KPortal/Login.aspx',
    'GET /portal/B2KPortal/Account/CreateValidateCode',
    'POST /portal/B2KPortal/Login.aspx',
    'GET /home',
  ]);
  const fields = new URLSearchParams(submitted);
  assert.equal(fields.get('__RequestVerificationToken'), 'test+token=');
  assert.equal(fields.get('LoginID'), '10001');
  assert.equal(fields.get('ValidateCode'), '12345');
});

test('a refresh replaces the token together with the image', async (t) => {
  const replies = [form, image, form.replace('test+token=', 'new'), '{"1":{"ImgSrc":"next"}}'];
  t.mock.method(globalThis, 'fetch', async () => new Response(replies.shift()));
  const first = await auth.getCaptcha();
  const second = await auth.getCaptcha();
  assert.equal(first.token, 'test+token=');
  assert.equal(second.token, 'new');
  assert.equal(second.image, 'next');
});

test('incomplete forms never submit', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(image));
  await assert.rejects(auth.getCaptcha(), /登入表單/);
  await assert.rejects(auth.login('10001', 'demo', '', 'token'), /登入表單/);
  await assert.rejects(auth.login('10001', 'demo', '12345', ''), /登入表單/);
  await assert.rejects(auth.login(' ', 'demo', '12345', 'token'), /學號/);
  await assert.rejects(auth.login('10001', '', '12345', 'token'), /密碼/);
  assert.equal(request.mock.callCount(), 2);
});

test('a rejection, a redirected login form and an error page all fail sign-in', async (t) => {
  const replies = [
    new Response('<input id="hdfMessage" value="資料錯誤">'),
    redirect(), new Response('<input id="LoginID">'),
    redirect(), new Response('error', { status: 500 }),
  ];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  const submit = () => auth.login('10001', 'demo', '12345', 'token');
  await assert.rejects(submit(), (e) => e instanceof auth.LoginRejectedError && e.message === '資料錯誤');
  await assert.rejects(submit(), auth.LoginRejectedError);
  await assert.rejects(submit(), (e) => e instanceof Error && !(e instanceof auth.LoginRejectedError) && /登入失敗/.test(e.message));
});
