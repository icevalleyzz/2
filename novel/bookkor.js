const mangayomiSources = [{
    "id": 318265047,
    "name": "북코",
    "lang": "ko",
    "baseUrl": "https://022.bookkor.com",
    "apiUrl": "",
    "iconUrl": "https://022.bookkor.com/favicon-v4.png",
    "typeSource": "single",
    "version": "1.0.0",
    "sourceCodeLanguage": 1,
    "itemType": 2,
    "isManga": false,
    "isNsfw": true,
    "hasCloudflare": true,
    "notes": "Laravel + Inertia 웹소설 사이트. 본문은 앱의 WebView로 화면을 열어 읽어 옵니다."
}];

const USER_AGENT = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36";

const MENUS = [["", "전체"], ["일반소설", "일반소설"], ["성인소설", "성인소설"], ["BLGL", "BL·GL"], ["완결소설", "완결소설"], ["번역소설", "번역소설"]];
const SORTS = [["", "최신"], ["views", "조회순"]];
const GENRES = [["", "전체"], ["modern", "현대"], ["fantasy", "판타지"], ["murim", "무협"], ["romance", "로맨스"],
    ["bl", "BL"], ["gl", "GL"], ["lightnovel", "라노벨"], ["etc", "기타"]];
const MAX_EPISODE_PAGES = 60; // 회차 100개씩, 최대 6000화

// WebView에서 본문(article.novel-reader)이 채워질 때까지 기다렸다가 돌려줍니다.
const READER_SCRIPT = `(function () {
  var started = Date.now();
  function done(v) { window.flutter_inappwebview.callHandler("setResponse", v); }
  function tick() {
    var el = document.querySelector("article.novel-reader");
    var html = el ? el.innerHTML : "";
    if (html && (el.textContent || "").trim().length > 50) return done(html);
    if (Date.now() - started > 25000) return done("");
    setTimeout(tick, 300);
  }
  tick();
})();`;

function encodePath(path) {
    return path.split("/").map(part => {
        let raw = part;
        try { raw = decodeURIComponent(part); } catch { }
        return encodeURIComponent(raw);
    }).join("/");
}

function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function decodeEntities(s) {
    return String(s)
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
}

class DefaultExtension extends MProvider {
    get supportsLatest() { return true; }

    get client() { return this._client || (this._client = new Client()); }

    pref(key) { try { return String(new SharedPreferences().get(key) || "").trim(); } catch { return ""; } }

    get baseUrl() {
        const url = (this.pref("base_url") || this.source.baseUrl).replace(/\/+$/, "");
        if (!/^https?:\/\/[^\/\s?#@]+$/i.test(url))
            throw new Error("사이트 주소는 경로 없이 https://도메인 형태로 입력해 주세요.");
        return url;
    }

    getHeaders(url) {
        return { "User-Agent": USER_AGENT, Referer: this.baseUrl + "/" };
    }

    getSourcePreferences() {
        return [{
            key: "base_url",
            editTextPreference: {
                title: "사이트 주소",
                summary: "도메인이 바뀌었을 때만 입력 (비워 두면 기본값)",
                value: "", dialogTitle: "사이트 주소",
                dialogMessage: "예: https://023.bookkor.com"
            }
        }];
    }

    cover(file) {
        const f = String(file || "").trim();
        if (!f) return "";
        if (/^https?:\/\//i.test(f)) return f;
        return this.baseUrl + "/storage/" + f.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
    }

    async inertiaVersion(refresh) {
        if (this._ver && !refresh) return this._ver;
        const res = await this.client.get(this.baseUrl + "/", this.getHeaders());
        if (res.statusCode !== 200) throw new Error(`사이트에 접속할 수 없습니다 (HTTP ${res.statusCode}).`);
        const m = /version(?:&quot;|")\s*:\s*(?:&quot;|")([^&"]*)/.exec(res.body);
        if (!m) throw new Error("사이트 구조가 바뀌었습니다 (Inertia 버전을 찾지 못함).");
        this._ver = m[1];
        return this._ver;
    }

    async page(path) {
        const url = this.baseUrl + path;
        let stale = false;
        for (let attempt = 0; attempt < 3; attempt++) {
            const ver = await this.inertiaVersion(stale);
            stale = false;
            const res = await this.client.get(url, {
                ...this.getHeaders(),
                Accept: "text/html, application/xhtml+xml",
                "X-Inertia": "true",
                "X-Inertia-Version": ver,
                "X-Requested-With": "XMLHttpRequest"
            });
            if (res.statusCode === 409) { stale = true; continue; }
            if (res.statusCode === 404) throw new Error("작품 또는 화를 찾을 수 없습니다 (삭제되었거나 주소가 바뀜).");
            if ([500, 502, 503, 504].includes(res.statusCode) && attempt < 2) {
                await new Promise(r => setTimeout(r, 1000));
                continue;
            }
            if (res.statusCode !== 200) throw new Error(`요청 실패 (HTTP ${res.statusCode}).`);
            let data;
            try { data = JSON.parse(res.body); } catch { throw new Error("사이트 응답을 해석할 수 없습니다. WebView로 사이트를 한 번 열어 보세요."); }
            if (!data || !data.props) throw new Error("사이트 응답 형식이 바뀌었습니다.");
            return data;
        }
        throw new Error("사이트 버전 확인에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    }

    result(paged) {
        const list = (paged?.data || []).filter(c => c && c.slug && c.title).map(c => ({
            name: String(c.title), link: "/" + c.slug, imageUrl: this.cover(c.thumbnail)
        }));
        const cur = Number(paged?.current_page) || 1, last = Number(paged?.last_page) || 1;
        return { list, hasNextPage: list.length > 0 && cur < last };
    }

    async listing({ menu = "", sort = "", genre = "", keyword = "" }, page) {
        if (!Number.isInteger(page) || page < 1) page = 1;
        const q = [];
        if (keyword) q.push("keyword=" + encodeURIComponent(keyword));
        if (sort) q.push("sort=" + encodeURIComponent(sort));
        if (genre) q.push("genre=" + encodeURIComponent(genre));
        if (page > 1) q.push("page=" + page);
        const path = "/" + (menu ? encodeURIComponent(menu) : "") + (q.length ? "?" + q.join("&") : "");
        const data = await this.page(path);
        return this.result(data.props.comics);
    }

    getPopular(page) { return this.listing({ sort: "views" }, page); }
    getLatestUpdates(page) { return this.listing({}, page); }

    search(query, page, filters) {
        const q = String(query || "").trim();
        if (q) return this.listing({ keyword: q }, page);
        const pick = type => {
            const f = (filters || []).find(x => x.type === type);
            return f?.values?.[f.state]?.value ?? "";
        };
        return this.listing({ menu: pick("menu"), sort: pick("sort"), genre: pick("genre") }, page);
    }

    getFilterList() {
        const opt = ([v, l]) => ({ type_name: "SelectOption", name: l, value: v });
        return [
            { type_name: "HeaderFilter", name: "검색어가 있으면 필터는 무시됩니다." },
            { type_name: "SelectFilter", type: "menu", name: "분류", state: 0, values: MENUS.map(opt) },
            { type_name: "SelectFilter", type: "sort", name: "정렬", state: 0, values: SORTS.map(opt) },
            { type_name: "SelectFilter", type: "genre", name: "장르", state: 0, values: GENRES.map(opt) }
        ];
    }

    async getDetail(url) {
        const link = String(url || "").replace(/^https?:\/\/[^\/]+/i, "");
        if (!/^\/[^\/?#\s]+$/.test(link)) throw new Error("작품 주소 형식이 올바르지 않습니다.");
        const base = encodePath(link);
        const first = await this.page(base);
        const c = first.props.comic;
        if (!c || !c.title) throw new Error("작품 정보를 찾지 못했습니다.");

        // 첫 화면은 최근 회차 몇 개만 주므로, 회차 쪽(?page=N, 100개씩)을 1쪽부터 모두 읽습니다.
        const last = Math.min(Number(first.props.epPages?.last) || 1, MAX_EPISODE_PAGES);
        const rows = [];
        if (first.props.epPages?.current == null && last <= 1 && Number(first.props.episodesTotal) <= (first.props.episodes || []).length)
            rows.push(...(first.props.episodes || []));
        for (let p = rows.length ? 2 : 1; p <= last; p++) {
            const more = await this.page(`${base}?page=${p}`);
            rows.push(...(more.props.episodes || []));
        }
        const seen = new Set();
        const chapters = [];
        for (const e of rows) {
            // [id, 제목, 회차 slug, "YYYY-MM-DD", ...]
            if (!Array.isArray(e) || !e[2] || seen.has(e[2])) continue;
            seen.add(e[2]);
            const t = Date.parse(String(e[3] || "") + "T00:00:00+09:00");
            chapters.push({
                name: String(e[1] || e[2]),
                url: "/" + c.slug + "/" + e[2],
                dateUpload: Number.isFinite(t) ? String(t) : null,
                scanlator: null
            });
        }
        const tags = (c.tags_string ? String(c.tags_string).split(",") : (c.tags || []).map(t => t?.name?.ko || ""))
            .map(s => String(s).trim()).filter(Boolean);
        return {
            name: String(c.title),
            link: "/" + c.slug,
            imageUrl: this.cover(c.thumbnail),
            description: String(c.description || ""),
            author: String(c.author || ""),
            artist: "",
            genre: [...new Set(tags)],
            status: /완결/.test(c.title) || /\(完\)|\(완\)|완결/.test(chapters[0]?.name || "") ? 1 : 5,
            chapters
        };
    }

    async getHtmlContent(name, url) {
        const link = String(url || "").replace(/^https?:\/\/[^\/]+/i, "");
        if (!/^\/[^\/?#\s]+\/[^\/?#\s]+$/.test(link)) throw new Error("화 주소 형식이 올바르지 않습니다.");
        let html = "";
        try {
            html = await evaluateJavascriptViaWebview(this.baseUrl + encodePath(link), this.getHeaders(), [READER_SCRIPT], 40);
        } catch {
            throw new Error("앱의 WebView를 사용할 수 없어 본문을 불러오지 못했습니다.");
        }
        const out = await this.cleanHtmlContent(html);
        if (!out) throw new Error("본문을 불러오지 못했습니다. WebView로 해당 화를 한 번 열어 본 뒤 다시 시도해 주세요.");
        return out;
    }

    // 문단만 남기고 글자는 이스케이프한 텍스트 HTML로 정리합니다.
    async cleanHtmlContent(html) {
        const src = String(html || "").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
        const paras = [];
        const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
        let m;
        while ((m = re.exec(src))) {
            const t = decodeEntities(m[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
            paras.push(t ? "<p>" + escapeHtml(t).replace(/\n/g, "<br>") + "</p>" : "<p><br></p>");
        }
        if (!paras.length) {
            const t = decodeEntities(src.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
            return t ? t.split(/\n+/).map(x => "<p>" + escapeHtml(x.trim()) + "</p>").join("") : "";
        }
        return paras.join("");
    }
}
