import assert from 'node:assert/strict';
import { load, calls } from './harness.mjs';

const ext = await load(new URL('../novel/bookkor.js', import.meta.url).pathname, 'https://022.bookkor.com');
const pop = await ext.getPopular(1);
assert.ok(pop.list.length > 0 && pop.hasNextPage === true);
console.log('인기', pop.list.length, pop.list[0]);
const pop2 = await ext.getPopular(2);
assert.notEqual(pop2.list[0].link, pop.list[0].link);
const lat = await ext.getLatestUpdates(1);
console.log('최신', lat.list[0].name);
const s = await ext.search('화산귀환', 1, []);
assert.ok(s.list.some(x => x.name === '화산귀환'));
console.log('검색', s.list.length, s.list[0]);

const filters = ext.getFilterList();
const set = (t, v) => { const f = filters.find(x => x.type === t); f.state = f.values.findIndex(o => o.value === v); };
set('menu', '완결소설'); set('genre', 'murim'); set('sort', 'views');
const f = await ext.search('', 2, filters);
console.log('필터', f.list.length, f.hasNextPage, f.list[0]?.name, calls.at(-1).url);

const d = await ext.getDetail('/환생엘프는-음악천재');
assert.equal(d.chapters.length, 200);
console.log('상세', { ...d, chapters: d.chapters.length }, d.chapters[0], d.chapters.at(-1));
const http = await ext.cleanHtmlContent('<p>a &lt;b&gt; <span class="nv-q">‘</span>x<span>’</span></p><script>bad()</script>');
console.log('정리 예', http);
assert.ok(!http.includes('script'));

const body = await ext.getHtmlContent(d.name, d.chapters.at(-1).url);
assert.ok(body.length > 1000 && body.startsWith('<p>'));
console.log('본문', body.length, body.slice(0, 300));
console.log('북코 점검 통과');
