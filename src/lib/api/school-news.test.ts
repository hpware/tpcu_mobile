/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getSchoolNews } from '@/lib/api/school-site';

test('getSchoolNews skips rows without links and returns the first eight headlines in order', async (t) => {
  const rows = Array.from({ length: 9 }, (_, i) => `<div class="mtitle"><a href="/${i}">消息${i}</a></div>`);
  rows.splice(2, 0, '<div class="mtitle">缺少連結</div>');
  const page = `<div id="pageptlist">${rows.join('')}</div>`;
  t.mock.method(globalThis, 'fetch', async () => new Response(page));

  const news = await getSchoolNews();
  assert.deepEqual(news.map((item) => item.title), ['消息0', '消息1', '消息2', '消息3', '消息4', '消息5', '消息6', '消息7']);
});
