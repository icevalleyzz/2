const mangayomiSources = [{
    "id": 761942538,
    "name": "툰코",
    "lang": "ko",
    "baseUrl": "https://015.toonkor.net",
    "apiUrl": "",
    "iconUrl": "https://015.toonkor.net/img/favicon.png",
    "typeSource": "single",
    "version": "1.0.0",
    "sourceCodeLanguage": 1,
    "itemType": 0,
    "isManga": true,
    "isNsfw": true,
    "hasCloudflare": false,
    "notes": "그누보드 기반 웹툰 사이트. 목록은 사이트가 처음 보여주는 분량만 가져옵니다(분류·장르·초성 필터로 좁혀 보세요)."
}];

// 휴대폰 UA는 목록을 30개만 주므로 PC용 UA를 씁니다.
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

const SECTIONS = [["웹툰", "웹툰 (연재)"], ["웹툰/완결", "웹툰 (완결)"], ["망가", "망가"], ["포토툰", "포토툰"]];
const SORTS = [["최신", "업데이트순"], ["인기", "추천순"], ["bmk", "북마크순"], ["view", "조회순"]];
const GENRES = ["성인", "드라마", "판타지", "액션", "로맨스", "일상", "개그", "미스터리", "순정", "스포츠", "BL", "스릴러", "무협", "학원", "공포", "스토리"];
const CHOS = [["ga", "ㄱ"], ["na", "ㄴ"], ["da", "ㄷ"], ["la", "ㄹ"], ["ma", "ㅁ"], ["ba", "ㅂ"], ["sa", "ㅅ"], ["aa", "ㅇ"],
    ["ja", "ㅈ"], ["ca", "ㅊ"], ["ka", "ㅋ"], ["ta", "ㅌ"], ["pa", "ㅍ"], ["ha", "ㅎ"], ["en", "a-z"], ["nu", "0-9"]];

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// QuickJS에는 atob/TextDecoder가 없으므로 base64 → UTF-8 문자열을 직접 풉니다.
function base64Utf8(input) {
    const s = String(input || "").replace(/[^A-Za-z0-9+/]/g, "");
    const bytes = [];
    let buf = 0, bits = 0;
    for (const ch of s) {
        buf = (buf << 6) | B64.indexOf(ch);
        bits += 6;
        if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 0xff); }
    }
    let out = "";
    for (let i = 0; i < bytes.length;) {
        const b = bytes[i];
        let cp, n;
        if (b < 0x80) { cp = b; n = 1; }
        else if (b >> 5 === 6) { cp = b & 0x1f; n = 2; }
        else if (b >> 4 === 14) { cp = b & 0x0f; n = 3; }
        else { cp = b & 0x07; n = 4; }
        for (let k = 1; k < n; k++) cp = (cp << 6) | ((bytes[i + k] || 0) & 0x3f);
        out += String.fromCodePoint(cp);
        i += n;
    }
    return out;
}

// "/한글-제목" 형태의 각 경로 조각을 한 번만 인코딩합니다(이미 인코딩된 값도 허용).
function encodePath(path) {
    return path.split("/").map(part => {
        let raw = part;
        try { raw = decodeURIComponent(part); } catch { }
        return encodeURIComponent(raw);
    }).join("/");
}

const text = (n, sel) => String((sel ? n?.selectFirst(sel) : n)?.text || "").replace(/\s+/g, " ").trim();
const attr = (n, k) => String(n?.attr(k) || "").trim();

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
                dialogMessage: "예: https://016.toonkor.net"
            }
        }];
    }

    abs(value) {
        const v = String(value || "").trim();
        if (!v || /^(data|blob|javascript):/i.test(v)) return "";
        if (/^https?:\/\//i.test(v)) return v;
        if (v.startsWith("//")) return "https:" + v;
        if (v.startsWith("/")) return this.baseUrl + v;
        return "";
    }

    async fetchHtml(path) {
        const url = /^https?:\/\//i.test(path) ? path : this.baseUrl + path;
        for (let attempt = 0; attempt < 2; attempt++) {
            const res = await this.client.get(url, this.getHeaders());
            if (res.statusCode === 200) return res.body;
            if (res.statusCode === 404) throw new Error("페이지를 찾을 수 없습니다 (삭제되었거나 주소가 바뀜).");
            if (![500, 502, 503, 504].includes(res.statusCode) || attempt === 1)
                throw new Error(`요청 실패 (HTTP ${res.statusCode}). 사이트 주소가 바뀌었다면 소스 설정에서 고쳐 주세요.`);
            await new Promise(r => setTimeout(r, 1000));
        }
    }

    async doc(path) {
        const html = await this.fetchHtml(path);
        return new Document(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ""));
    }

    // 목록 카드(.section-item)를 모읍니다. 사이트는 한 번에 첫 묶음만 서버에서 그리므로 다음 쪽은 없습니다.
    cards(doc) {
        const list = [], seen = new Set();
        for (const item of doc.select(".section-item")) {
            const a = item.selectFirst("a#title");
            let link = attr(a, "href").replace(/^https?:\/\/[^\/]+/i, "");
            if (!/^\/[^\/?#]+$/.test(link)) continue;
            try { link = decodeURIComponent(link); } catch { }
            if (seen.has(link)) continue;
            const name = text(item, "h3");
            if (!name) continue;
            seen.add(link);
            const img = item.selectFirst("img");
            list.push({ name, link, imageUrl: this.abs(attr(img, "data-src")) || this.abs(attr(img, "src")) });
        }
        return list;
    }

    async listing(path, page) {
        if (Number.isInteger(page) && page > 1) return { list: [], hasNextPage: false };
        return { list: this.cards(await this.doc(path)), hasNextPage: false };
    }

    getPopular(page) { return this.listing("/" + encodePath("웹툰") + "?fil=view", page); }
    getLatestUpdates(page) { return this.listing("/" + encodePath("웹툰"), page); }

    search(query, page, filters) {
        const q = String(query || "").trim();
        if (q) return this.listing(`/bbs/search.php?sfl=${encodeURIComponent("wr_subject||wr_content")}&stx=${encodeURIComponent(q)}`, page);
        const pick = type => {
            const f = (filters || []).find(x => x.type === type);
            return f?.values?.[f.state]?.value ?? "";
        };
        const section = pick("section") || "웹툰";
        const cho = pick("cho"), genre = pick("genre"), sort = pick("sort") || "최신";
        if (cho && (section === "웹툰" || section === "웹툰/완결"))
            return this.listing("/" + encodePath(section === "웹툰" ? "웹툰/연재/" + cho : "웹툰/완결/" + cho), page);
        if (genre && section === "웹툰")
            return this.listing("/" + encodePath("웹툰") + "?fil=" + encodeURIComponent(genre), page);
        const query2 = section === "웹툰" && sort !== "최신" ? "?fil=" + encodeURIComponent(sort) : "";
        return this.listing("/" + encodePath(section) + query2, page);
    }

    getFilterList() {
        const opt = ([v, l]) => ({ type_name: "SelectOption", name: l, value: v });
        return [
            { type_name: "HeaderFilter", name: "검색어가 있으면 필터는 무시됩니다. 초성 > 장르 > 정렬 순으로 하나만 적용됩니다." },
            { type_name: "SelectFilter", type: "section", name: "분류", state: 0, values: SECTIONS.map(opt) },
            { type_name: "SelectFilter", type: "sort", name: "정렬 (웹툰 연재)", state: 0, values: SORTS.map(opt) },
            { type_name: "SelectFilter", type: "genre", name: "장르 (웹툰 연재)", state: 0, values: [["", "전체"], ...GENRES.map(g => [g, g])].map(opt) },
            { type_name: "SelectFilter", type: "cho", name: "초성 (웹툰 연재/완결)", state: 0, values: [["", "전체"], ...CHOS].map(opt) }
        ];
    }

    labelValue(doc, label) {
        for (const span of doc.select("span.bt_label")) {
            if (text(span) !== label) continue;
            const next = span.nextElementSibling;
            if (next && String(next.className || "").includes("bt_data")) return text(next);
        }
        return "";
    }

    async getDetail(url) {
        let link = String(url || "").replace(/^https?:\/\/[^\/]+/i, "");
        if (!/^\/[^\/?#]+$/.test(link)) throw new Error("작품 주소 형식이 올바르지 않습니다.");
        try { link = decodeURIComponent(link); } catch { }
        const doc = await this.doc(encodePath(link));
        const name = text(doc, "td.bt_title");
        if (!name) throw new Error("작품 정보를 찾지 못했습니다.");
        const chapters = [], seen = new Set();
        for (const row of doc.select("tr.tborder")) {
            const a = row.selectFirst("a.tk-eplnk");
            let href = attr(a, "href").replace(/^https?:\/\/[^\/]+/i, "");
            if (!/^\/[^\/?#]+\.html$/.test(href)) continue;
            try { href = decodeURIComponent(href); } catch { }
            if (seen.has(href)) continue;
            seen.add(href);
            const n = text(row, "span.ep-n");
            const date = Date.parse(text(row, "span.ep-dt") + "T00:00:00+09:00");
            chapters.push({
                name: (n ? (/^\d+$/.test(n) ? n + "화" : n) : attr(a, "aria-label")) || href.slice(1, -5),
                url: href,
                dateUpload: Number.isFinite(date) ? String(date) : null,
                scanlator: null
            });
        }
        const genre = this.labelValue(doc, "장르");
        return {
            name,
            link,
            imageUrl: this.abs(attr(doc.selectFirst("td.bt_thumb img"), "src")),
            description: text(doc, "td.bt_over"),
            author: this.labelValue(doc, "작가"),
            artist: "",
            genre: genre ? genre.split(/[\/,·]/).map(s => s.trim()).filter(Boolean) : [],
            status: /완결/.test(name + " " + this.labelValue(doc, "총편수")) ? 1 : 5,
            chapters
        };
    }

    async getPageList(url) {
        let link = String(url || "").replace(/^https?:\/\/[^\/]+/i, "");
        if (!/^\/[^\/?#]+\.html$/.test(link)) throw new Error("화 주소 형식이 올바르지 않습니다.");
        try { link = decodeURIComponent(link); } catch { }
        const html = await this.fetchHtml(encodePath(link));
        const m = /var\s+toon_img\s*=\s*['"]([A-Za-z0-9+\/=\s]+)['"]/.exec(html);
        if (!m) throw new Error("이미지 목록을 찾지 못했습니다. WebView로 해당 화를 열어 확인해 주세요.");
        const imgs = new Document(base64Utf8(m[1])).select("img");
        const headers = this.getHeaders();
        const pages = imgs.map(img => {
            const u = this.abs(attr(img, "src")) || this.abs(attr(img, "data-src"));
            return u ? { url: u, headers } : null;
        }).filter(Boolean);
        if (!pages.length) throw new Error("이미지가 없습니다.");
        return pages;
    }
}
