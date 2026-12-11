const mangayomiSources = [{
    "id": 543479803,
    "name": "마나코",
    "lang": "ko",
    "baseUrl": "https://007.manakor.com",
    "apiUrl": "",
    "iconUrl": "https://007.manakor.com/icon-192.png",
    "typeSource": "single",
    "version": "1.0.0",
    "sourceCodeLanguage": 1,
    "itemType": 0,
    "isManga": true,
    "isNsfw": true,
    "hasCloudflare": true,
    "notes": "Laravel + Inertia 사이트. 목록/상세/뷰어 모두 X-Inertia JSON 응답을 사용합니다."
}];

const USER_AGENT = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36";

const SORTS = [["updated", "업데이트"], ["views", "조회"], ["bookmarks", "북마크"]];
const SECTIONS = [["/", "일본만화"], ["/bl", "BL만화"]];
const STATUSES = [["all", "전체"], ["ongoing", "연재중"], ["completed", "완결"]];
// 사이트 장르 목록(300개 이상) 중 자주 쓰이는 대표 장르만 추렸습니다. 값은 사이트 장르 id.
const GENRES = [
    [13, "이세계"], [2, "판타지"], [16, "전생"], [7, "라노벨"], [3, "러브코미디"], [25, "로맨스"],
    [65, "연애"], [1, "순정"], [4, "드라마"], [11, "일상"], [8, "개그"], [36, "코미디"],
    [9, "액션"], [33, "배틀"], [6, "학원"], [60, "청춘"], [17, "스포츠"], [30, "축구"],
    [41, "치유"], [45, "요리"], [20, "먹방"], [55, "미스터리"], [26, "추리"], [14, "스릴러"],
    [23, "호러"], [40, "공포"], [67, "생존"], [59, "복수"], [42, "악역 영애"], [37, "하렘"],
    [10, "백합"], [29, "BL"], [43, "TL"], [18, "TS"], [22, "게임"], [44, "VRMMO"],
    [12, "SF"], [32, "로봇"], [31, "전쟁"], [62, "역사"], [24, "시대"], [28, "무협"],
    [27, "음악"], [38, "오피스"], [19, "소년"], [15, "애니화"], [5, "성인"]
];

const SLUG_LINK = /^\/[^\/?#\s]+$/;
const EPISODE_LINK = /^\/[^\/?#\s]+\/[A-Za-z0-9]+$/;

// "/슬러그" 또는 "/슬러그/코드"의 각 경로 조각을 한 번만 인코딩합니다(이미 인코딩된 값도 허용).
function encodePath(path) {
    return path.split("/").map(part => {
        let raw = part;
        try { raw = decodeURIComponent(part); } catch { }
        return encodeURIComponent(raw);
    }).join("/");
}

function toMillis(iso) {
    const t = Date.parse(String(iso || ""));
    return Number.isFinite(t) ? String(t) : null;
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
                dialogMessage: "예: https://008.manakor.com"
            }
        }];
    }

    abs(path) {
        const p = String(path || "").trim();
        if (!p) return "";
        if (/^https?:\/\//i.test(p)) return p;
        if (p.startsWith("//")) return "https:" + p;
        if (!p.startsWith("/")) return "";
        return this.baseUrl + p;
    }

    // Inertia 버전은 홈 HTML의 data-page 속성에서 읽습니다. 사이트 배포 시 바뀌므로 409를 받으면 다시 읽습니다.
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
        for (let attempt = 0; attempt < 3; attempt++) {
            const ver = await this.inertiaVersion(attempt > 0 && this._stale);
            this._stale = false;
            const res = await this.client.get(url, {
                ...this.getHeaders(),
                Accept: "text/html, application/xhtml+xml",
                "X-Inertia": "true",
                "X-Inertia-Version": ver,
                "X-Requested-With": "XMLHttpRequest"
            });
            if (res.statusCode === 409) { this._stale = true; continue; }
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

    card(s) {
        if (!s || !s.slug || !s.title || s.isDeleted) return null;
        return { name: String(s.title), link: "/" + s.slug, imageUrl: this.abs(s.coverUrl) };
    }

    result(paged) {
        const list = (paged?.data || []).map(s => this.card(s)).filter(Boolean);
        const cur = Number(paged?.currentPage) || 1, last = Number(paged?.lastPage) || 1;
        return { list, hasNextPage: list.length > 0 && cur < last };
    }

    listPath(section, { sort, status, genre }, page) {
        const q = [];
        if (section === "/" && status && status !== "all") q.push("status=" + encodeURIComponent(status));
        if (sort && sort !== "updated") q.push("sort=" + encodeURIComponent(sort));
        if (genre) q.push("genre=" + encodeURIComponent(String(genre)));
        if (page > 1) q.push("page=" + page);
        return section + (q.length ? "?" + q.join("&") : "");
    }

    async listing(section, opts, page) {
        if (!Number.isInteger(page) || page < 1) page = 1;
        const data = await this.page(this.listPath(section, opts, page));
        return this.result(data.props.series);
    }

    getPopular(page) { return this.listing("/", { sort: "views" }, page); }
    getLatestUpdates(page) { return this.listing("/", { sort: "updated" }, page); }

    async search(query, page, filters) {
        if (!Number.isInteger(page) || page < 1) page = 1;
        const q = String(query || "").trim();
        if (q) {
            const data = await this.page(`/search?q=${encodeURIComponent(q)}${page > 1 ? "&page=" + page : ""}`);
            return this.result(data.props.results);
        }
        const pick = type => {
            const f = (filters || []).find(x => x.type === type);
            return f?.values?.[f.state]?.value ?? "";
        };
        const section = pick("section") || "/";
        return this.listing(section === "/bl" ? "/bl" : "/", {
            sort: pick("sort") || "updated",
            status: pick("status") || "all",
            genre: pick("genre")
        }, page);
    }

    getFilterList() {
        const opt = ([v, l]) => ({ type_name: "SelectOption", name: l, value: String(v) });
        return [
            { type_name: "HeaderFilter", name: "검색어가 있으면 필터는 무시됩니다." },
            { type_name: "SelectFilter", type: "section", name: "분류", state: 0, values: SECTIONS.map(opt) },
            { type_name: "SelectFilter", type: "sort", name: "정렬", state: 0, values: SORTS.map(opt) },
            { type_name: "SelectFilter", type: "status", name: "상태 (일본만화만)", state: 0, values: STATUSES.map(opt) },
            { type_name: "SelectFilter", type: "genre", name: "장르", state: 0, values: [["", "전체"], ...GENRES].map(opt) }
        ];
    }

    async getDetail(url) {
        const link = String(url || "").replace(/^https?:\/\/[^\/]+/i, "");
        if (!SLUG_LINK.test(link)) throw new Error("작품 주소 형식이 올바르지 않습니다.");
        const data = await this.page(encodePath(link));
        const s = data.props.series;
        if (!s || !s.title) throw new Error("작품 정보를 찾지 못했습니다.");
        const chapters = (data.props.episodes || []).filter(e => e && e.code).map(e => ({
            name: String(e.title || e.code),
            url: "/" + s.slug + "/" + e.code,
            dateUpload: toMillis(e.publishedAt),
            scanlator: null
        }));
        return {
            name: String(s.title),
            link: "/" + s.slug,
            imageUrl: this.abs(s.coverUrl),
            description: String(s.description || ""),
            author: "",
            artist: "",
            genre: Array.isArray(s.genres) ? s.genres.map(String) : [],
            status: s.isCompleted ? 1 : 0,
            chapters
        };
    }

    async getPageList(url) {
        const link = String(url || "").replace(/^https?:\/\/[^\/]+/i, "");
        if (!EPISODE_LINK.test(link)) throw new Error("화 주소 형식이 올바르지 않습니다.");
        const data = await this.page(encodePath(link));
        const headers = this.getHeaders();
        const pages = (data.props.images || []).map(img => {
            const u = this.abs(img?.url);
            return u ? { url: u, headers } : null;
        }).filter(Boolean);
        if (!pages.length) throw new Error("이미지가 없습니다. 로그인이 필요하거나 아직 업로드되지 않은 화일 수 있습니다.");
        return pages;
    }
}
