import assert from 'node:assert/strict';
import test from 'node:test';

import { getSchoolNews } from './api/school-site';
import { parseSelect } from './old/parsers';

test('preparing login and schedule options leaves the DOM parser unloaded until the first HTML page', async (t) => {
  const path = require.resolve('node-html-parser');
  assert.equal(parseSelect('<select id="yms"><option selected value="115,1">學期</select>', 'yms')[0].value, '115,1');
  assert.equal(require.cache[path], undefined);
  const page = '<div id="pageptlist"><div class="mtitle"><a href="/news">活動</a></div></div>';
  t.mock.method(globalThis, 'fetch', async () => new Response(page));
  const news = await getSchoolNews();
  assert.equal(news[0].title, '活動');
  assert.ok(require.cache[path]);
});
