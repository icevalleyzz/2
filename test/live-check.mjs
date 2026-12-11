// 실제 사이트에 대해 확장을 실행해 보는 점검 스크립트 (curl로 Client를 흉내냄).
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src = await readFile(process.argv[2], 'utf8');
let calls = [];
class Client {
    async get(url, headers = {}) {
        calls.push({ url, headers });
        const args = ['-sS', '-m', '30', '-o', '-', '-w', '\n__STATUS__%{http_code}'];
        for (const [k, v] of Object.entries(headers)) args.push('-H', `${k}: ${v}`);
        args.push(url);
        const r = spawnSync('curl', args, { encoding: 'utf8', maxBuffer: 64 << 20 });
        const i = r.stdout.lastIndexOf('\n__STATUS__');
        return { statusCode: Number(r.stdout.slice(i + 11)), body: r.stdout.slice(0, i), headers: {} };
    }
}
const ctx = vm.createContext({
    Client, console, setTimeout,
    SharedPreferences: class { get() { return ''; } },
    MProvider: class { get source() { return { baseUrl: 'https://007.manakor.com', apiUrl: '', name: '마나코', id: 543479803 }; } },
});
vm.runInContext(src + '\nthis.ext = new DefaultExtension();', ctx);
const ext = ctx.ext;

const h = ext.getHeaders('https://007.manakor.com');
assert.ok(h['User-Agent'] && h.Referer === 'https://007.manakor.com/');

const pop = await ext.getPopular(1);
assert.equal(typeof pop.hasNextPage, 'boolean'); assert.ok(pop.list.length > 0);
console.log('인기 1쪽', pop.list.length, pop.list[0]);
const pop2 = await ext.getPopular(2);
assert.notEqual(pop2.list[0].link, pop.list[0].link);
console.log('인기 2쪽 첫 작품', pop2.list[0].name);
const lat = await ext.getLatestUpdates(1);
console.log('최신', lat.list[0].name, lat.hasNextPage);

const s = await ext.search('오크', 1, []);
console.log('검색 오크', s.list.length, s.hasNextPage);
assert.ok(s.list.some(x => x.name.includes('오크')));

const filters = ext.getFilterList();
filters.find(f => f.type === 'status').state = 2;
filters.find(f => f.type === 'sort').state = 1;
filters.find(f => f.type === 'genre').state = 1; // 이세계
const f = await ext.search('', 1, filters);
console.log('필터(완결/조회/이세계)', f.list.length, f.list[0]?.name, calls.at(-1).url);
filters.find(f => f.type === 'section').state = 1;
const bl = await ext.search('', 1, filters);
console.log('BL 필터', bl.list.length, calls.at(-1).url);

const d = await ext.getDetail(pop.list[0].link);
assert.ok(d.chapters.length > 0 && d.imageUrl.startsWith('https://'));
console.log('상세', d.name, d.status, d.genre, d.chapters.length, d.chapters[0]);

const pages = await ext.getPageList(d.chapters.at(-1).url);
assert.ok(pages.length > 0 && pages[0].url.startsWith('https://'));
console.log('페이지', pages.length, pages[0].url);
const img = spawnSync('curl', ['-sS', '-o', '/dev/null', '-w', '%{http_code} %{content_type}', '-H', `Referer: ${pages[0].headers.Referer}`, pages[0].url], { encoding: 'utf8' });
console.log('이미지 응답', img.stdout);

// 버전이 바뀐 경우(409) 자동 복구
ext._ver = 'stale-version';
const again = await ext.getLatestUpdates(1);
assert.ok(again.list.length > 0);
console.log('409 복구 OK, 새 버전', ext._ver);

await assert.rejects(ext.getDetail('/존재하지-않는-작품-xyz'), /찾을 수 없습니다/);
console.log('모든 점검 통과');
