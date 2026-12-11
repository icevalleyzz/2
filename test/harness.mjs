// 실사이트 점검용 공통 하네스: curl 기반 Client, linkedom 기반 Document, WebView는 headless Chrome(wv.py)로 흉내.
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire('/home/claude/testenv/');
const { parseHTML } = require('linkedom');

const wrap = el => new El(el);
class El {
    constructor(el) { this.el = el; }
    get text() { return this.el ? this.el.textContent : ''; }
    get innerHtml() { return this.el ? this.el.innerHTML : ''; }
    get outerHtml() { return this.el ? this.el.outerHTML : ''; }
    get className() { return this.el ? (this.el.className || '') : ''; }
    get nextElementSibling() { return wrap(this.el ? this.el.nextElementSibling : null); }
    attr(k) { return this.el && this.el.getAttribute ? (this.el.getAttribute(k) || '') : ''; }
    selectFirst(css) { return wrap(this.el ? this.el.querySelector(css) : null); }
    select(css) { return this.el ? [...this.el.querySelectorAll(css)].map(wrap) : []; }
}
class Document extends El {
    constructor(html) {
        const { document } = parseHTML(/<html/i.test(html) ? html : `<html><body>${html}</body></html>`);
        super(document.documentElement);
        this.body = wrap(document.body);
    }
}

export const calls = [];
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

async function evaluateJavascriptViaWebview(url, headers, scripts, timeout) {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'wv-'));
    const file = path.join(dir, 's.js');
    await writeFile(file, scripts.join('\n'));
    const r = spawnSync('python3', ['/home/claude/manakor/test/wv.py', url, file, '--raw'], { encoding: 'utf8', maxBuffer: 64 << 20, timeout: (timeout + 60) * 1000 });
    return r.stdout;
}

export async function load(file, baseUrl, prefs = {}) {
    const src = await readFile(file, 'utf8');
    const ctx = vm.createContext({
        Client, Document, console, setTimeout, evaluateJavascriptViaWebview,
        SharedPreferences: class { get(k) { return prefs[k] ?? ''; } },
        MProvider: class { get source() { return { baseUrl, apiUrl: '', name: 'test', id: 1 }; } },
    });
    vm.runInContext(src + '\nthis.ext = new DefaultExtension();', ctx);
    return ctx.ext;
}
