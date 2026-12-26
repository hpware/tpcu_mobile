import assert from 'node:assert/strict';
import Module from 'node:module';
import { before, test } from 'node:test';

let getTuition: typeof import('./tuition').getTuition;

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
  ({ getTuition } = await import('./tuition'));
});

const row = (label: string, amount: string) => `<span class="colTitle">${label}：</span><span>${amount}</span>`;
const record = row('減項', '0') + row('應收', 'NT$ 12,345') + row('已收', '0') + row('應補/退', '-50');

test('an upstream failure or unrecognized tuition response never becomes a zero balance', async (t) => {
  const responses = [
    new Response(record, { status: 500 }),
    new Response('<html>maintenance</html>'),
    new Response(record.replace('NT$ 12,345', '')),
    new Response(record.replace('NT$ 12,345', '未定')),
  ];
  t.mock.method(globalThis, 'fetch', async () => responses.shift());
  await assert.rejects(getTuition(115, 1), /500/);
  await assert.rejects(getTuition(115, 1), /減項/);
  await assert.rejects(getTuition(115, 1), /應收/);
  await assert.rejects(getTuition(115, 1), /應收/);
});

test('explicit zeros, signed amounts and no-record notices remain distinct', async (t) => {
  const responses = [new Response(record), new Response('查無學雜費資訊!')];
  t.mock.method(globalThis, 'fetch', async () => responses.shift());
  assert.deepEqual((await getTuition(115, 1))?.details, { discounts: 0, due: 12345, paid: 0, refund: -50 });
  assert.equal(await getTuition(114, 2), null);
});
