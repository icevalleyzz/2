import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { load, calls } from './harness.mjs';

const ext = await load(new URL('../manga/toonkor.js', import.meta.url).pathname, 'https://015.toonkor.net');
const pop = await ext.getPopular(1);
assert.ok(pop.list.length > 50 && pop.hasNextPage === false);
console.log('인기', pop.list.length, pop.list[0]);
assert.equal((await ext.getPopular(2)).list.length, 0);
const lat = await ext.getLatestUpdates(1);
console.log('최신', lat.list.length, lat.list[0].name);
const s = await ext.search('귀환', 1, []);
assert.ok(s.list.some(x => x.name.includes('귀환')));
console.log('검색', s.list.length, s.list[0]);

const filters = ext.getFilterList();
const set = (t, v) => { const f = filters.find(x => x.type === t); f.state = f.values.findIndex(o => o.value === v); assert.ok(f.state >= 0, t + v); };
set('genre', '판타지');
let r = await ext.search('', 1, filters); console.log('장르 판타지', r.list.length, calls.at(-1).url);
set('cho', 'ga'); set('section', '웹툰/완결');
r = await ext.search('', 1, filters); console.log('완결 ㄱ', r.list.length, r.list[0]?.name, calls.at(-1).url);
set('cho', ''); set('genre', ''); set('section', '망가');
r = await ext.search('', 1, filters); console.log('망가', r.list.length, r.list[0]?.name);
set('section', '웹툰'); set('sort', 'bmk');
r = await ext.search('', 1, filters); console.log('북마크순', r.list.length, calls.at(-1).url);

const d = await ext.getDetail(s.list[0].link);
assert.ok(d.chapters.length > 0 && d.imageUrl.startsWith('https://'));
console.log('상세', { ...d, chapters: d.chapters.length, description: d.description.slice(0, 40) }, d.chapters[0], d.chapters.at(-1));
const pages = await ext.getPageList(d.chapters.at(-1).url);
assert.ok(pages.length > 0);
console.log('페이지', pages.length, pages[0].url);
const img = spawnSync('curl', ['-sS', '-o', '/dev/null', '-w', '%{http_code} %{content_type}', '-H', `Referer: ${pages[0].headers.Referer}`, pages[0].url], { encoding: 'utf8' });
console.log('이미지 응답', img.stdout);
console.log('툰코 점검 통과');
