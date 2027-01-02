/*
CookieFresh 更新凭证（Egern 版）
Egern 原生 ctx 接口垫片：把 ctx 映射成 Env.js 的 $ 全局后跑同一套抓取逻辑。
由 gen_egern.py 从 capture.js 合成，不要手改本文件。
*/
export default async function (ectx) {
    const headersToObj = (h) => {
        const out = {};
        if (!h) return out;
        try { h.forEach((v, k) => { out[k] = v; }); } catch (e) {}
        return out;
    };
    const readBody = async (part) => {
        if (!part) return undefined;
        try { if (typeof part.text === "function") return await part.text(); } catch (e) {}
        return undefined;
    };
    const reqBody = ectx.request ? await readBody(ectx.request) : undefined;
    const resBody = ectx.response ? await readBody(ectx.response) : undefined;
    let doneResolve;
    const donePromise = new Promise((r) => { doneResolve = r; });
    globalThis.Egern = true;
    globalThis.$request = ectx.request ? {
        url: ectx.request.url, method: ectx.request.method,
        headers: headersToObj(ectx.request.headers), body: reqBody
    } : {};
    if (ectx.response) {
        globalThis.$response = {
            status: ectx.response.status,
            headers: headersToObj(ectx.response.headers), body: resBody
        };
    }
    globalThis.$argument = ectx.env || {};
    globalThis.$persistentStore = {
        read: (key) => { const v = ectx.storage.get(key); return v === undefined ? null : v; },
        write: (value, key) => { ectx.storage.set(key, value); return true; }
    };
    globalThis.$notification = {
        post: (title, subtitle, body, opts) => {
            //Egern 点击动作单选：openUrl 与 clipboard 二选一（capture.js 已按此分发）
            const action = !opts ? undefined
                : (opts.openUrl || (opts.action === "open-url" && opts.url))
                    ? { type: "openUrl", url: opts.openUrl || opts.url }
                : (opts.clipboard || (opts.action === "clipboard" && opts.text))
                    ? { type: "clipboard", text: opts.clipboard || opts.text } : undefined;
            ectx.notify({ title, subtitle, body, action });
        }
    };
    const httpCall = (method) => (opts, cb) => ectx.http[method](opts).then(async (r) => {
        const body = await readBody(r) || "";
        cb(null, { status: r.status, statusCode: r.status, headers: headersToObj(r.headers), body }, body);
    }, (e) => cb(String(e && e.message || e)));
    globalThis.$httpClient = { get: httpCall("get"), post: httpCall("post") };
    globalThis.$done = () => doneResolve();
/*
CookieFresh 更新凭证（公开版）V1.5.0
作者：@WalterYang
更新时间：2027-01-03
更新内容：京东已有长效 cookie 时抓到短效 cookie 不覆盖、保留现有的并提示建议继续使用现有的

插件参数 haobuting_link 填自己的薅不停专属链接（https://…/?r=令牌）后，抓到凭证自动上传到薅不停续期，通知只报状态；上传失败才提示点击通知复制、手动粘贴兜底。
不填链接：抓到凭证发通知，点击通知复制，再粘贴到薅不停对应脚本详情里续期。
凭证只发往你自己填的专属链接域名，不发任何第三方服务器。
支持 Loon / Surge / Quantumult X / Shadowrocket / Stash / Egern，同一套抓取逻辑。
服务：京东、吉利汽车、夸克网盘、锅圈食汇、灰太狼、莱充、名创优品、T3打车、WeTalk、飞鹤星妈会、晓晓优选、西亚和美、歪麦、移动云盘、B站、途虎养车、海底捞、阿里云盘、哈啰出行、豆包、欧普照明、波点音乐、酷狗概念版、龙湖天街、拼多多、味多美、朴朴超市（27 个）。
参考：移动云盘抓取点 @TomCatXue MyCookieCenter；阿里云盘 @zqzess rule_for_quantumultX；
波点/酷狗/哈啰/欧普 @yang7758258 ohhh_QL-Script；途虎/海底捞 @MaYIHEI paperclip；京东字段清单 @zhurui360-dot jd-ck-module（README 层面）；京东字段兜底思路参考 Young 提供的 jd_ck_to_daidai_webhook.js（作者未知）。
*/

const $ = new Env("CookieFresh");

/* --- 通知图标 start --- */
//状态类图标，全仓库统一
const ICON = {
    summary: "📊",
    account: "👤",
    success: "👍",
    fail: "🙁",
    error: "⛔️",
    warn: "⚠️",
    info: "ℹ️",
    pending: "⏳",
    done: "🎉",
    doneMark: "✅",
    sad: "😵",
    tip: "💡",
    key: "🔑",
    result: "🎯"
};

//取图标：icon("success")；没登记的状态回落 info
function icon(name) {
    return ICON[`${name}`] || ICON.info;
}
/* --- 通知图标 end --- */

/* --- 公共函数 --- */
//返回送达结果，发送抛错记日志后继续抛给调用方外层 catch 发失败通知，不静默丢
function createNotifier($) {
    return async function sendMsg(body, title) {
        if (!body) return false;
        $.msg($.name, title === undefined ? ($.title || "") : title, body);
        return true;
    };
}

function parseJson(text) {
    try { return JSON.parse(text); } catch (e) { return null; }
}

//响应头统一成小写键
function lowerKeys(obj) {
    if (!obj) return {};
    return Object.keys(obj).reduce((acc, k) => (acc[k.toLowerCase()] = obj[k], acc), {});
}

function maskPhone(phone) {
    let s = String(phone || "").trim().replace(/^\+?86(?=\d{11}$)/, "");
    if (/^\d{3}\*{4}\d{4}$/.test(s)) return s;
    if (/^\d{11}$/.test(s)) return `${s.slice(0, 3)}****${s.slice(7)}`;
    return "";
}

//历史残留的「账号N」占位名视为空，避免被当成真实昵称
function cleanName(name) {
    const s = `${name || ""}`.trim();
    return /^账号\d+$/.test(s) ? "" : s;
}



//凭证指纹：只用于判断变化，完整凭证永不进日志
function valueFingerprint(text) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    const s = String(text || "");
    for (let i = 0; i < s.length; i++) {
        h1 = Math.imul(h1 ^ s.charCodeAt(i), 0x01000193) >>> 0;
        h2 = Math.imul(h2 + s.charCodeAt(i), 0x85ebca6b) >>> 0;
    }
    return `${s.length}-${h1.toString(16)}${h2.toString(16)}`;
}



//账号集合归一：数组原样、{accounts:{键:条目}} 取值、对象表取值、单条目包成数组；isEntry 判断对象本身是不是一个账号条目
function normalizeAccounts(parsed, isEntry) {
    if (Array.isArray(parsed)) return parsed.filter((e) => e && (typeof e === "object" || typeof e === "string"));
    if (!parsed || typeof parsed !== "object") return [];
    if (parsed.accounts && typeof parsed.accounts === "object" && !Array.isArray(parsed.accounts)) {
        return Object.keys(parsed.accounts).sort().map((k) => parsed.accounts[k]).filter((e) => e && (typeof e === "object" || typeof e === "string"));
    }
    if (typeof isEntry === "function" && isEntry(parsed)) return [parsed];
    return Object.keys(parsed).map((k) => parsed[k]).filter((e) => e && typeof e === "object");
}

//按字段顺序取账号身份键（支持点分路径），都为空返回空串
function accountIdentity(entry, fields) {
    for (const field of fields || []) {
        let v = entry;
        for (const part of String(field).split(".")) v = v && typeof v === "object" ? v[part] : undefined;
        const text = v === undefined || v === null ? "" : String(v).trim();
        if (text) return text;
    }
    return "";
}

//条目合并：新值覆盖旧值，但空值不冲掉旧值（多阶段抓取攒字段靠这个）；
//params 是账号自己的设置对象，按键合并：新条目没带的键保留旧值，避免抓凭证把账号设置冲掉
function mergeAccountEntry(oldEntry, entry) {
    if (!oldEntry || typeof oldEntry !== "object" || !entry || typeof entry !== "object") return entry;
    const out = { ...oldEntry };
    for (const k of Object.keys(entry)) {
        const v = entry[k];
        if ((v === "" || v === null || v === undefined) && out[k] !== "" && out[k] !== null && out[k] !== undefined) continue;
        if (k === "params" && v && typeof v === "object" && !Array.isArray(v)
            && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) {
            const merged = { ...out[k] };
            for (const pk of Object.keys(v)) {
                if ((v[pk] === "" || v[pk] === null || v[pk] === undefined)
                    && merged[pk] !== "" && merged[pk] !== null && merged[pk] !== undefined) continue;
                merged[pk] = v[pk];
            }
            out[k] = merged;
            continue;
        }
        out[k] = v;
    }
    return out;
}

//按身份键 upsert：同身份合并更新、新身份追加、其他账号不动；身份为空的条目只占一个无身份槽位
function upsertAccount(list, entry, identityOf) {
    const next = (Array.isArray(list) ? list : []).slice();
    const identity = typeof identityOf === "function" ? String(identityOf(entry) || "") : "";
    let index = -1;
    for (let i = 0; i < next.length; i++) {
        const id = typeof identityOf === "function" ? String(identityOf(next[i]) || "") : "";
        if (id === identity) { index = i; break; }
    }
    if (index >= 0) next[index] = mergeAccountEntry(next[index], entry);
    else { next.push(entry); index = next.length - 1; }
    return { list: next, index, added: index === next.length - 1 && next.length > (Array.isArray(list) ? list.length : 0), identity };
}

function mergeAccountLists(existing, incoming, identityOf) {
    let out = (Array.isArray(existing) ? existing : []).slice();
    for (const entry of Array.isArray(incoming) ? incoming : []) {
        out = upsertAccount(out, entry, identityOf).list;
    }
    return out;
}

function parseJsonAccounts(value, isEntry) {
    const text = String(value || "").trim();
    if (!text) return [];
    const parsed = parseJson(text);
    if (parsed === null || typeof parsed !== "object") return null;
    return normalizeAccounts(parsed, isEntry);
}

function serializeJsonAccounts(entries) {
    return JSON.stringify(Array.isArray(entries) ? entries : []);
}

//抓取结果通知只合并 60 秒内同一次打开触发的重复请求，不做长时间静默

/* --- 公共函数 end --- */

const ctx = { lines: [] };
const sendMsg = createNotifier($);

/* ------------------------------ 参数 ------------------------------ */

//插件参数对象；各服务开关默认开，关掉只跳过对应服务
function pluginArg() {
    const raw = typeof $argument !== "undefined" ? $argument : null;
    if (raw && typeof raw === "object") return raw;
    if (typeof raw === "string" && raw.trim()) {
        const parsed = parseJson(raw);
        if (parsed && typeof parsed === "object") return parsed;
        const out = {};
        //专属链接排在参数串最后且自身带 ?r=…&…，先整段摘出防被 & 切碎
        let rest = raw;
        const m = raw.match(/(?:^|[&;])haobuting_link=([^]*)$/);
        if (m) {
            out.haobuting_link = m[1].trim();
            rest = raw.slice(0, m.index);
        }
        for (const pair of rest.split(/[&;]/)) {
            const i = pair.indexOf("=");
            if (i > 0) out[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
        }
        return out;
    }
    return {};
}

function switchOn(name) {
    const v = pluginArg()[name];
    return v !== false && String(v) !== "false";
}

/* 薅不停专属链接（参数 haobuting_link）：填自己的专属链接 https://…/?r=令牌，
   抓到凭证自动上传到薅不停；不填点击通知复制、手动粘贴续期。
   QX 无参数界面：读脚本 URL #haobuting_link=… 变量或持久化键 haobuting_link。 */
function haobutingLinkRaw() {
    let v = pluginArg().haobuting_link;
    if (!v && typeof $environment !== "undefined" && $environment.variables) v = $environment.variables.haobuting_link;
    if (!v) { try { v = $.getdata("haobuting_link"); } catch (e) {} }
    return String(v || "").trim();
}

//校验形态：只收 https + 带 r 令牌的专属链接，防填错跳去别处；返回 {url} 或 {invalid:true} 或 {}
function haobutingLink(serviceId) {
    let raw = haobutingLinkRaw();
    if (!raw) return {};
    if (/^https%3a/i.test(raw)) raw = safeDecode(raw);
    if (!/^https:\/\/[^\s"'<>]+$/i.test(raw)) return { invalid: true };
    const q = raw.split("#")[0].split("?")[1] || "";
    const r = (q.split("&").find((p) => p.startsWith("r=")) || "").slice(2);
    if (!/^[A-Za-z0-9._~-]{4,}$/.test(safeDecode(r))) return { invalid: true };
    const origin = (raw.match(/^https:\/\/[^/?#]+/i) || [""])[0];
    const token = safeDecode(r);
    //直达对应脚本页：s=脚本 id（阿里云盘在薅不停的 id 是 aliyunpan），已有 s 替换掉
    const svc = serviceId === "aliyun" ? "aliyunpan" : serviceId;
    if (!svc) return { url: raw, origin, token };
    const hashAt = raw.indexOf("#");
    const base = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
    const frag = hashAt >= 0 ? raw.slice(hashAt) : "";
    const parts = base.split("?");
    const pairs = (parts[1] || "").split("&").filter((p) => p && !p.startsWith("s="));
    pairs.push(`s=${svc}`);
    return { url: `${parts[0]}?${pairs.join("&")}${frag}`, origin, token };
}

/* ------------------------------ 自动上传薅不停 ------------------------------
   填了专属链接：抓到凭证直接 POST 到链接域名下的粘贴接口（与网页粘贴保存同一入口），
   用户不用再去网页粘贴；没填/填错不发请求，走点击通知复制手动粘贴。
   京东 POST /api/paste，其他服务 POST /api/svc/<服务id>/paste（阿里云盘 id 映射 aliyunpan），
   body {"segment": 粘贴值}，令牌走 ?r=。凭证只发往用户自己填的链接域名。 */
function httpPostJson(url, bodyText, direct) {
    const env = $.getEnv();
    const headers = { "Content-Type": "application/json" };
    if (env === "Quantumult X") {
        return $task.fetch({ url, method: "POST", headers, body: bodyText }).then(
            (r) => ({ status: Number(r.statusCode || r.status || 0), body: String(r.body || "") }),
            (e) => { throw new Error(String((e && e.message) || e || "网络错误")); });
    }
    return new Promise((resolve, reject) => {
        const opts = { url, headers, body: bodyText, timeout: env === "Loon" ? 10000 : 10 };
        if (direct) opts.node = "DIRECT";
        $httpClient.post(opts, (error, response, data) => {
            if (error) reject(new Error(String(error.message || error)));
            else resolve({ status: Number((response && (response.status || response.statusCode)) || 0),
                body: String(data || (response && response.body) || "") });
        });
    });
}

//失败原因脱敏：去掉链接与令牌，只留短句进日志/通知
function uploadReason(text, token) {
    let t = String(text || "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
    if (token) t = t.split(token).join("");
    return t.slice(0, 60) || "网络连不上薅不停";
}

//上传一段凭证；返回 {state: uploaded|unchanged|kept_long|failed|nolink|invalid, reason}
//去重：同服务同值指纹+令牌指纹上次成功过不重复传；失败同值 60 秒内不重试；
//服务端 kept_long（已有长效、未用本次短效覆盖）单独记状态，同值再抓仍报 kept_long，
//不被普通成功去重吞成「无变化」（通知 60 秒合并照旧防刷屏）
async function uploadSegment(service, segment) {
    const link = haobutingLink(service.id);
    if (link.invalid) return { state: "invalid" };
    if (!link.origin || !link.token) return { state: "nolink" };
    const svc = service.id === "aliyun" ? "aliyunpan" : service.id;
    const path = service.id === "jd" ? "/api/paste" : `/api/svc/${svc}/paste`;
    const url = `${link.origin}${path}?r=${encodeURIComponent(link.token)}`;
    const print = valueFingerprint(segment);
    const tokenPrint = valueFingerprint(link.token);
    const key = `${service.envName}_ck_upload`;
    const saved = parseJson($.getdata(key)) || {};
    if (saved.print === print && saved.tokenPrint === tokenPrint) {
        if (saved.state === "kept_long") return { state: "kept_long" };
        if (saved.ok) return { state: "unchanged" };
        if (Date.now() - Number(saved.at || 0) < 60 * 1000)
            return { state: "failed", reason: saved.reason || "刚刚上传失败，稍后再试", throttled: true };
    }
    const bodyText = JSON.stringify({ segment });
    let res;
    try {
        res = await httpPostJson(url, bodyText, false);
    } catch (e) {
        //Loon 默认路由连不上（节点问题）时直连再试一次，凭证仍只发链接域名
        if ($.getEnv() !== "Loon") {
            const reason = uploadReason(e && e.message, link.token);
            $.setdata(JSON.stringify({ print, tokenPrint, at: Date.now(), ok: false, reason }), key);
            return { state: "failed", reason };
        }
        try {
            res = await httpPostJson(url, bodyText, true);
        } catch (e2) {
            const reason = uploadReason(e2 && e2.message, link.token);
            $.setdata(JSON.stringify({ print, tokenPrint, at: Date.now(), ok: false, reason }), key);
            return { state: "failed", reason };
        }
    }
    const json = parseJson(res.body) || {};
    //服务端已有长效 cookie、没用本次短效覆盖：不是失败，也不算上传完成
    if (res.status >= 200 && res.status < 300 && json.result === "kept_long") {
        $.setdata(JSON.stringify({ print, tokenPrint, at: Date.now(), ok: false, state: "kept_long" }), key);
        return { state: "kept_long", reason: uploadReason(json.message, link.token) };
    }
    const rejected = json.error || json.result === "invalid" || json.result === "not_allowed";
    if (res.status >= 200 && res.status < 300 && !rejected) {
        $.setdata(JSON.stringify({ print, tokenPrint, at: Date.now(), ok: true }), key);
        return { state: "uploaded" };
    }
    const reason = uploadReason(json.message || json.error || (res.status ? `薅不停返回 ${res.status}` : "薅不停没有响应"), link.token);
    $.setdata(JSON.stringify({ print, tokenPrint, at: Date.now(), ok: false, reason }), key);
    return { state: "failed", reason };
}

//未攒齐的片段暂存插件私有 pending 缓存，攒齐合并后清除

function pendingCacheKey(service) {
    return `${service.storeKey}_ck_pending`;
}

function readPendingList(service) {
    const raw = parseJson($.getdata(pendingCacheKey(service)));
    return service.normalizeLocal ? service.normalizeLocal(raw) : normalizeAccounts(raw, service.isEntry);
}

function writePendingList(service, list) {
    $.setdata(list && list.length ? JSON.stringify(list) : "", pendingCacheKey(service));
}

/* ------------------------------ 通用工具 ------------------------------ */

function safeDecode(value) {
    try { return decodeURIComponent(String(value || "")); } catch (e) { return String(value || ""); }
}

//查询串解析（值保留原样编码，个别服务靠原样回放）
function parseQueryRaw(url) {
    const out = {};
    const q = String(url || "").split("?")[1] || "";
    for (const pair of q.split("#")[0].split("&")) {
        const i = pair.indexOf("=");
        if (i > 0) out[pair.slice(0, i)] = pair.slice(i + 1);
    }
    return out;
}

function parseQueryDecoded(text) {
    const out = {};
    for (const pair of String(text || "").split("&")) {
        if (!pair) continue;
        const i = pair.indexOf("=");
        if (i > 0) out[pair.slice(0, i)] = safeDecode(pair.slice(i + 1));
    }
    return out;
}

//去掉每次抓取都会变的字段再比对，避免无意义的重复通知
const VOLATILE_KEYS = new Set(["updatedAt", "capturedAt", "points", "cash", "gradeName"]);
function stripVolatile(value) {
    if (Array.isArray(value)) return value.map(stripVolatile);
    if (value && typeof value === "object") {
        const out = {};
        for (const k of Object.keys(value)) {
            if (!VOLATILE_KEYS.has(k)) out[k] = stripVolatile(value[k]);
        }
        return out;
    }
    return value;
}

function sameValue(a, b) {
    return JSON.stringify(stripVolatile(a)) === JSON.stringify(stripVolatile(b));
}

//响应体可能是明文 JSON，也可能是编码包裹的 JSON，两种都兼容（灰太狼）
function decodeBody(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== "string") return raw;
    const text = raw.trim();
    const direct = parseJson(text);
    if (direct) return direct;
    try {
        const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return parseJson(new TextDecoder().decode(bytes));
    } catch (e) { return null; }
}

function asArray(value) {
    return Array.isArray(value) ? value : [];
}

function asObject(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

//Cookie 头解析成键值表（同名后到覆盖先到）
function parseCookieJar(header) {
    const jar = {};
    for (const pair of String(header || "").split(";")) {
        const i = pair.indexOf("=");
        if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
    }
    return jar;
}

function cookieString(jar) {
    return Object.keys(jar).filter((k) => jar[k] !== "").map((k) => `${k}=${jar[k]}`).join("; ");
}

//响应 Set-Cookie 解析（数组或逗号合并串都认），只取 name=value，属性段丢弃
function parseSetCookies(header) {
    const jar = {};
    const lines = Array.isArray(header) ? header : String(header || "").split(/,\s*(?=[^=;,\s]+=)/);
    for (const line of lines) {
        const first = String(line || "").split(";")[0];
        const i = first.indexOf("=");
        if (i > 0) jar[first.slice(0, i).trim()] = first.slice(i + 1).trim();
    }
    return jar;
}

//base64 解码成 UTF-8 文本，失败返回空串
function base64DecodeUtf8(text) {
    try {
        const bin = atob(String(text || "").replace(/-/g, "+").replace(/_/g, "/"));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder().decode(bytes);
    } catch (e) { return ""; }
}

/* ------------------------------ 账号集合格式 ------------------------------ */
//extract 返回 { entry, label, pending?, pendingSilent?, hint?, incomplete?, extraExtras?, dropNoIdentity? }，

//自有服务通用三件套：身份按字段顺序取，旧单对象/对象表由 normalizeAccounts 兼容迁移
function jsonAccounts(identityFields, entryFields) {
    const isEntry = (o) => !!o && typeof o === "object" && entryFields.some((f) => o[f] !== undefined && o[f] !== "");
    return {
        isEntry,
        identityOf: (e) => accountIdentity(e, identityFields),
        parsePaste: (v) => parseJsonAccounts(v, isEntry),
        serializePaste: (entries) => JSON.stringify(stripVolatile(entries))
    };
}

function splitPasteSegments(value, separator) {
    const text = String(value || "").trim();
    if (!text) return [];
    return text.split(separator).map((s) => s.trim()).filter(Boolean);
}

function identityMapOf(service) {
    return parseJson($.getdata(`${service.storeKey}_identity_map`)) || {};
}
function annotateIdentity(service, entry) {
    if (!entry.identity && entry.token) {
        const known = identityMapOf(service)[valueFingerprint(entry.token)];
        if (known) entry.identity = known;
    }
    if (!entry.identity && entry.token) {
        //旧版本抓的账号还没身份映射：从本机集合里按凭证找已识别身份，避免合并时重复一份
        const local = parseJson($.getdata(service.storeKey));
        const list = Array.isArray(local) ? local : [];
        const hit = list.find((e) => e && typeof e === "object" && e.token === entry.token);
        if (hit) {
            entry.identity = hit.identity || hit.mobile || hit.memberId || "";
            for (const f of ["mobile", "memberId", "openId", "unionId"]) if (!entry[f] && hit[f]) entry[f] = hit[f];
        }
    }
    return entry;
}




/* ------------------------------ 京东全参数 ------------------------------ */
//User-Agent 值本身含分号，解析必须按「字段名=」边界切，不能按 ; 切。
const JD_FIELDS = ["pt_key", "pt_pin", "User-Agent", "uuid", "x-api-eid-token", "wg-sdk-token", "d_brand", "d_model", "osVersion", "build", "clientVersion", "area", "lng", "lat"];
const JD_REQUIRED = ["User-Agent", "uuid", "x-api-eid-token", "d_brand", "d_model", "osVersion", "build", "clientVersion"];
const JD_FIELD_RE = /(?:^|;)\s*(pt_key|pt_pin|User-Agent|uuid|x-api-eid-token|wg-sdk-token|d_brand|d_model|osVersion|build|clientVersion|area|lng|lat)=/g;

function parseJdFields(value) {
    const text = String(value || "");
    const fields = {};
    const hits = [];
    JD_FIELD_RE.lastIndex = 0;
    let m;
    while ((m = JD_FIELD_RE.exec(text))) hits.push({ name: m[1], valueStart: JD_FIELD_RE.lastIndex, matchStart: m.index });
    hits.forEach((hit, i) => {
        const end = i + 1 < hits.length ? hits[i + 1].matchStart : text.length;
        let v = text.slice(hit.valueStart, end).trim();
        if (v.endsWith(";")) v = v.slice(0, -1).trim();
        if (v) fields[hit.name] = v;
    });
    return fields;
}

//参数挨个校验：缺哪个参数日志里就写哪个（必填/可选分开），清单存起来在本次运行
//最后打印，避免被后面的日志和通知内容盖住看不见
let jdChecklistState = null; //{pin, fields, wsPin}，wskey 状态渲染放最后
let jdWskeyTailState = null; //{pin, attribNote} 长效凭证请求清单，最后才渲染
let jdWskeyKnown = false; //本机名单里有该账号长效凭证（只是存在，未验证是否有效）
let jdWskeyUnknown = false;
let jdWskeyCaptureAction = ""; //保留兼容字段
//wskey 状态说人话分三态（Young 2026-12-30：别笼统写「已经有 wskey」，像验证过有效一样）：
//本次抓到已通知复制 / 本次未抓到、本机以前抓到过（未验证是否有效）
function jdWskeyStatusLine(pin, wsPin) {
    if (wsPin === pin) {
        if (jdWskeyCaptureAction === "created" || jdWskeyCaptureAction === "updated") {
            return { line: "✓ wskey 本次抓到，已单独通知复制（长效凭证）", text: "wskey 本次抓到，已单独通知复制" };
        }
        if (jdWskeyCaptureAction === "unchanged") {
            return { line: "✓ wskey 本次抓到，已单独通知复制（长效凭证）", text: "wskey 本次抓到，已单独通知复制" };
        }
        if (jdWskeyCaptureAction) {
            return { line: "○ wskey 本次抓到，已单独通知复制", text: "wskey 本次抓到，已单独通知复制" };
        }
        return { line: "○ wskey 本次抓到，已单独通知复制（长效凭证）", text: "wskey 本次抓到，已单独通知复制" };
    }
    if (jdWskeyKnown) {
        return { line: "○ wskey 本次未抓到，本机以前抓到过（未验证是否有效；不影响 cookie 粘贴，进「我的」页下拉可刷新）", text: "wskey 本次未抓到，本机以前抓到过（未验证是否有效）" };
    }
    if (wsPin) {
        return { line: `○ wskey 本账号未抓到（不影响 cookie 粘贴；本次请求带的是另一账号 ${wsPin} 的，本账号进「我的」页补抓长效凭证）`, text: "wskey 本账号未抓到（不影响 cookie 粘贴，进「我的」页补抓长效凭证）" };
    }
    if (jdWskeyUnknown) {
        return { line: "○ wskey 本次未抓到（不影响 cookie 粘贴，进「我的」页补抓长效凭证）", text: "wskey 本次未抓到（不影响 cookie 粘贴，进「我的」页补抓长效凭证）" };
    }
    return { line: "○ wskey 未抓到（不影响 cookie 粘贴，进「我的」页补抓长效凭证）", text: "wskey 未抓到（不影响 cookie 粘贴，进「我的」页补抓长效凭证）" };
}
//同一份清单（同账号同状态）60 秒内只打一次，沿用通知的 60 秒合并口径，不新增长抑制；
//状态变了清单内容就变，照常打。本地只记指纹与时间
function jdChecklistLogDue(text) {
    const print = valueFingerprint(text);
    const saved = parseJson($.getdata("jd_checklist_log_at")) || {};
    if (saved.print === print && Date.now() - Number(saved.at || 0) < 60 * 1000) return "";
    $.setdata(JSON.stringify({ print, at: Date.now() }), "jd_checklist_log_at");
    return text;
}
function jdParamChecklist(pin, fields, ws) {
    jdChecklistState = { pin, fields, wsPin: ws ? ws.pin : "" };
}
function jdRenderChecklist() {
    if (!jdChecklistState) {
        if (!jdWskeyTailState) return "";
        const { pin, attribNote } = jdWskeyTailState;
        return jdChecklistLogDue([
            `京东参数校验（账号 ${pin}，长效凭证请求）：`,
            attribNote ? "○ pin 本次请求不带（按最近一次京东凭证抓取的账号归属）" : "✓ pin 已抓到",
            jdWskeyStatusLine(pin, pin).line,
            "○ pt_key、pt_pin 本次请求不带（「我的」页请求正常，不影响长效凭证）"
        ].join("\n"));
    }
    const { pin, fields, wsPin } = jdChecklistState;
    const lines = [`京东参数校验（账号 ${pin}，挨个核对）：`];
    for (const k of JD_FIELDS) {
        if (fields[k]) lines.push(`✓ ${k} 已抓到`);
        else if (JD_REQUIRED.includes(k) || k === "pt_key" || k === "pt_pin") lines.push(`✗ ${k} 缺少（必填，进种豆得豆页补齐）`);
        else lines.push(`○ ${k} 缺少（可选，不影响粘贴）`);
    }
    //wskey 不是必传项（Young 2026-12-29 改定）：没抓到 cookie 照常粘贴，抓到再单独复制；
    //结论把 cookie 必填与 wskey 状态分开写，没抓到绝不报参数已全，以前抓到过也不说已齐
    const wsStatus = jdWskeyStatusLine(pin, wsPin);
    lines.push(wsStatus.line);
    const missing = JD_REQUIRED.filter((k) => !fields[k]);
    lines.push(missing.length
        ? `结论：cookie 必填参数还差 ${missing.length} 个：${missing.join("、")}；${wsStatus.text}`
        : `结论：cookie 必填参数已齐；${wsStatus.text}`);
    return jdChecklistLogDue(lines.join("\n"));
}

function serializeJdFields(fields) {
    return JD_FIELDS.filter((k) => fields[k]).map((k) => `${k}=${fields[k]};`).join("");
}

//字段值含 &/换行会破坏多账号切段，一律丢弃该字段（保留旧值）
function jdClean(value) {
    const v = String(value || "").trim();
    return v && !/[&\r\n]/.test(v) ? v : "";
}

//原生请求 query/表单参数表（值解码）；JSON 请求体只取顶层同名字段
function jdParams(c) {
    const out = {};
    const put = (k, v) => { if (k && v !== undefined && v !== null && out[k] === undefined) out[k] = safeDecode(String(v)); };
    const query = String(c.url || "").split("?")[1] || "";
    for (const pair of query.split("&")) {
        const i = pair.indexOf("=");
        if (i > 0) put(pair.slice(0, i), pair.slice(i + 1));
    }
    const body = typeof c.reqBody === "string" ? c.reqBody : "";
    if (body) {
        if (body.trim().startsWith("{")) {
            const json = parseJson(body);
            if (json && typeof json === "object") for (const k of Object.keys(json)) {
                if (typeof json[k] === "string" || typeof json[k] === "number") put(k, json[k]);
            }
        } else {
            for (const pair of body.split("&")) {
                const i = pair.indexOf("=");
                if (i > 0) put(pair.slice(0, i), pair.slice(i + 1));
            }
        }
    }
    return out;
}

//jdapp UA 兜底解析：jdapp;iPhone;<clientVersion>;<osVersion>;…;model/<d_model>;appBuild/<build>;osVersion/<osVersion>;…
function jdUaFields(ua) {
    const out = {};
    const seg = String(ua || "").split(";");
    if (seg[1]) out.d_brand = seg[1].trim();
    if (/^[\d.]+$/.test(seg[2] || "")) out.clientVersion = seg[2].trim();
    if (/^[\d.]+$/.test(seg[3] || "")) out.osVersion = seg[3].trim();
    for (const part of seg) {
        const t = part.trim();
        if (t.startsWith("model/")) out.d_model = t.slice(6).trim();
        else if (t.startsWith("appBuild/")) out.build = t.slice(9).trim();
        else if (t.startsWith("osVersion/")) out.osVersion = t.slice(10).trim();
    }
    return out;
}

//机型/品牌只认明文：密文串（R4iS 前缀、长十六进制、长 base64 无空格）丢弃落 UA 兜底；
//iPhone、iPhone17,2、Xiaomi 14 这类明文不能误杀（逗号、空格、连字符都放行）
function jdPlainDevice(value) {
    const v = String(value || "").trim();
    if (!v || v.length > 64 || v.startsWith("R4iS")) return false;
    if (!/^[A-Za-z0-9][A-Za-z0-9 .,_+()-]*$/.test(v) || !/[A-Za-z]/.test(v)) return false;
    if (/^[A-Fa-f0-9]{24,}$/.test(v)) return false;
    if (/^[A-Za-z0-9+/=_-]{24,}$/.test(v) && !v.includes(" ")) return false;
    return true;
}

//tttparams 兜底：area/lng/lat 参数直传没抓到时，从请求体/URL 的 tttparams
//（base64 JSON，可能 urlsafe）里解 gps_area/un_area/lbsArea/area 与 lng/lat
function jdTttParams(c, params) {
    let raw = jdClean(params && params.tttparams);
    if (!raw) {
        const hay = `${c.url || ""}&${typeof c.reqBody === "string" ? c.reqBody : ""}`;
        raw = (hay.match(/tttparams[="':\s]+([A-Za-z0-9+/=_-]{20,})/) || [])[1] || "";
    }
    if (!raw || typeof atob !== "function") return {};
    //值可能带前缀段：整串解不出时再试最后一段 base64
    for (const cand of [raw, raw.split(/[^A-Za-z0-9+/=_-]/).pop()]) {
        try {
            let b64 = String(cand || "").replace(/-/g, "+").replace(/_/g, "/");
            while (b64.length % 4) b64 += "=";
            const obj = parseJson(decodeURIComponent(escape(atob(b64))));
            if (obj && typeof obj === "object") return obj;
        } catch (e) { /*换下一候选*/ }
    }
    return {};
}

//快递小哥 unionId 附带凭证项：微信两步对号与原生请求顺带抓共用同一 merge 结构
function jdUnionIdExtra(pin, unionId) {
    return {
        envName: "KDXG_UNIONID", group: "京东",
        value: `${pin}=${unionId}`,
        merge: {
            entries: [{ pin, value: `${pin}=${unionId}` }],
            identityOf: (e) => e.pin,
            parse: (v) => splitPasteSegments(v, "&").map((part) => {
                const i = part.indexOf("=");
                return i > 0 ? { pin: part.slice(0, i).trim(), value: part.trim() } : null;
            }).filter(Boolean),
            serialize: (entries) => entries.slice()
                .sort((a, b) => String(a.pin).localeCompare(String(b.pin)))
                .map((e) => e.value).join("&")
        }
    };
}

//原生请求顺带抓 unionId：参数直传优先，其次请求体/URL 按字段名找（shareUnionId 不算）
function jdNativeUnionId(c, params) {
    let unionId = jdClean(params && params.unionId);
    if (!unionId) {
        const hay = `${typeof c.reqBody === "string" ? c.reqBody : ""}&${c.url || ""}`;
        unionId = jdClean((hay.match(/(?:^|[^A-Za-z])unionId\\?"?\s*[:=]\s*\\?"?([A-Za-z0-9_-]{8,128})/) || [])[1] || "");
    }
    return /^[A-Za-z0-9_-]{8,128}$/.test(unionId) ? unionId : "";
}

//身份用解码后的 pin，与 JD_COOKIE 段内 pt_pin 对齐（pt_pin 常为 URL 编码形态）。
function parseJdWsck(value) {
    return splitPasteSegments(value, "&").map((part) => {
        const m = part.match(/^pin=([^:;]+):wskey=([^;]+);?$/);
        return m ? { pin: safeDecode(m[1]), value: part.endsWith(";") ? part : `${part};` } : null;
    }).filter(Boolean);
}

function jdWskeyExtra(pin, wskey) {
    const value = `pin=${encodeURIComponent(pin)}:wskey=${wskey};`;
    return {
        envName: "JD_WSCK", group: "京东", value, secret: false,
        merge: {
            entries: [{ pin, value }],
            identityOf: (e) => e.pin,
            parse: parseJdWsck,
            serialize: (entries) => entries.slice()
                .sort((a, b) => String(a.pin).localeCompare(String(b.pin)))
                .map((e) => e.value).join("&")
        }
    };
}

//京东 wskey 不是必传项（Young 2026-12-29 改定）：cookie 抓到就通知复制，没抓到 wskey
//不拦；进「我的」页抓到 wskey 后再单独通知复制一次。本地只记 pin 名单、不存 wskey 原文：
//jd_cookie_held_pins 是旧版门槛留下的暂存标记，兼容清理用（见 flushHeldJdCookie）。
function jdPinList(key) {
    const list = parseJson($.getdata(key));
    return Array.isArray(list) ? list.filter((p) => typeof p === "string" && p) : [];
}

function jdSetPinListed(key, pin, listed) {
    if (!pin) return;
    const list = jdPinList(key).filter((p) => p !== pin);
    if (listed) list.push(pin);
    $.setdata(list.length ? JSON.stringify(list) : "", key);
}

//查到的 pin 记回本地名单；查不了返回 null，只影响校验清单口径，cookie 照常通知复制

//从 Cookie 里认长效凭证：pin+wskey 齐全且格式干净才算，wskey 值本身不打日志
function jdWskeyValue(jar) {
    const wskey = jdClean(jar.wskey || "");
    return /^[A-Za-z0-9._~%+/=-]{32,256}$/.test(wskey) ? wskey : "";
}

//京东通知账号标识只留尾号，短、好认（Young 2026-12-30：通知太长太丑）
function jdLabel(pin) {
    const p = String(pin || "");
    return p.length > 4 ? `…${p.slice(-4)}` : p;
}

function jdWskeyFromJar(jar) {
    const pin = safeDecode(jar.pin || "");
    const wskey = jdWskeyValue(jar);
    if (!pin || /[&;\r\n]/.test(pin) || !wskey) return null;
    return { pin, wskey };
}

//新版京东「我的」页的长效凭证请求只带 wskey、不带 pin（2026-12-30 实证，
//readCustomSurfaceList），认不出账号就没法对号。归属办法：每次抓到 pt_pin 就记
//账号+时间（只记 pin 与时间，不存凭证原文），wskey 无 pin 时只认 60 秒内最近
//一次 pt 抓取的账号——同一次打开/下拉里 pt 请求在 wskey 前几秒发出，窗口短
//防切号串号；窗口外或没记录不归属，只打一条日志说明。
const JD_WSKEY_ATTRIB_WINDOW_MS = 60 * 1000;

function jdRememberPtPin(pin) {
    if (pin) $.setdata(JSON.stringify({ pin, at: Date.now() }), "jd_last_pt_pin");
}

function jdRecentPtPin() {
    const rec = parseJson($.getdata("jd_last_pt_pin")) || {};
    const pin = typeof rec.pin === "string" ? rec.pin : "";
    const age = Date.now() - Number(rec.at || 0);
    if (!pin || /[&;\r\n]/.test(pin) || !(age >= 0 && age <= JD_WSKEY_ATTRIB_WINDOW_MS)) return null;
    return { pin, ageSec: Math.round(age / 1000) };
}

//抓到 wskey 的日志：同一份 60 秒内重复抓到只说一次
//（沿用 60 秒合并口径，本地只记账号+哈希+时间，不存 wskey 原文）
function jdLogWskeyCaptured(pin, wskey, note) {
    let hash = 0;
    for (let i = 0; i < wskey.length; i++) hash = ((hash << 5) - hash + wskey.charCodeAt(i)) | 0;
    const key = `${pin}:${hash}`;
    const seen = parseJson($.getdata("jd_wskey_capture_log_at")) || {};
    if (seen.key === key && Date.now() - Number(seen.at || 0) < 60 * 1000) return;
    $.setdata(JSON.stringify({ key, at: Date.now() }), "jd_wskey_capture_log_at");
    $.log(`${icon("info")} 京东长效凭证本次抓到（账号 ${pin}${note}），单独通知复制 JD_WSCK`);
}

//无 pin 的 wskey 归属不了时只打日志（哈希去重，同一份 10 分钟只说一次，不刷屏；
//本地只记哈希与时间，不存 wskey 原文）
function jdLogUnattributedWskey(wskey) {
    let hash = 0;
    for (let i = 0; i < wskey.length; i++) hash = ((hash << 5) - hash + wskey.charCodeAt(i)) | 0;
    const key = String(hash);
    const seen = parseJson($.getdata("jd_wskey_unattributed")) || {};
    if (seen.hash === key && Date.now() - Number(seen.at || 0) < 10 * 60 * 1000) return;
    $.setdata(JSON.stringify({ hash: key, at: Date.now() }), "jd_wskey_unattributed");
    $.log(`${icon("warn")} 京东长效凭证已抓到但本次请求不带账号，且 60 秒内没有京东凭证抓取记录可归属，还没对上账号；打开京东进「我的」页下拉刷新一次，抓到 cookie 后再粘贴 wskey`);
}


//B站 cookie 白名单：登录三件套 + 配套校验/风控指纹，其余跟踪字段复制时丢弃
const BILIBILI_FIELDS = ["DedeUserID", "DedeUserID__ckMd5", "SESSDATA", "bili_jct", "buvid3", "sid"];
function bilibiliCleanCookie(jar) {
    return BILIBILI_FIELDS.filter((k) => jar[k]).map((k) => `${k}=${jar[k]}`).join("; ");
}

//飞鹤 headers 白名单：业务只认 authorization（YYB 探活实证 memberInfo 只认它），
//cuk/appversion 保守保留；user-agent/referer 脚本有默认值，accept-language 等传输头复制时丢弃。
const XMH_HEADER_FIELDS = ["authorization", "cuk", "appversion"];
function xmhCleanHeaders(headers) {
    const lower = {};
    for (const k of Object.keys(headers || {})) lower[k.toLowerCase()] = headers[k];
    const out = {};
    for (const k of XMH_HEADER_FIELDS) {
        const v = lower[k];
        const text = Array.isArray(v) ? v.join("; ") : String(v || "");
        if (text) out[k] = text;
    }
    return out;
}
//飞鹤条目白名单：身份 + 清洗后 headers；
//points/gradeName/updatedAt 本就是 volatile 不进复制数据，这里一并挡住合并带回
function xmhCleanEntry(entry) {
    const e = entry || {};
    const out = {};
    for (const k of ["memberId", "mobile", "userName"]) if (e[k]) out[k] = e[k];
    out.headers = xmhCleanHeaders(e.headers);
    return out;
}

//WeTalk raw 白名单：身份 callpin/uniquedeviceid + 设备描述；sign/signDate 脚本每请求重算，
//email/gps/installTime/phone 与业务无关复制时丢弃；headers 只留 user-agent（host/accept 脚本覆写）。
const WT_RAW_FIELDS = ["callpin", "uniquedeviceid", "appversion", "clientName", "clienttag",
    "countrycode", "languagecode", "platform", "systemname", "systemversion", "model", "isJail"];
function wtCleanEntry(entry) {
    const e = entry || {};
    const raw = e.raw || {};
    const headers = e.headers || {};
    const out = {
        raw: {},
        headers: {}
    };
    for (const k of WT_RAW_FIELDS) if (raw[k] !== undefined && raw[k] !== "") out.raw[k] = raw[k];
    const ua = headers["user-agent"] || headers["User-Agent"] || "";
    if (ua) out.headers["user-agent"] = ua;
    //ua/label/direct/id/inviteCode 是脚本状态与账号隔离字段，保留（inviteCode 按账号隔离勿动）
    for (const k of ["ua", "label", "direct", "id", "inviteCode"]) {
        if (e[k] !== undefined && e[k] !== "") out[k] = e[k];
    }
    if (!out.ua && ua) out.ua = ua;
    return out;
}

//拼多多 cookies 白名单：登录三件套 + 风控指纹（_nano_fp/dilx/jrpl/njrpl/pdd_vds 等保守保留），
//tubetoken 及展示/推荐/版本类复制时丢弃；条目只留脚本真读字段，tubeToken/accessFrom/updatedAt 不进复制数据。
const PDD_COOKIE_FIELDS = ["PDDAccessToken", "pdd_user_id", "pdd_user_uin", "ETag", "api_uid",
    "install_token", "pdd_vds", "_nano_fp", "dilx", "jrpl", "njrpl"];
const PDD_ENTRY_FIELDS = ["token", "uid", "uin", "apiCookies", "antiToken", "etag", "ua",
    "pageUrl", "bsPageUrl", "lightEncrypt", "lightAccessFrom", "capturedAt", "renewedAt"];
function pddCleanEntry(entry) {
    const e = entry || {};
    const cookies = e.cookies || {};
    const out = {};
    for (const k of PDD_ENTRY_FIELDS) if (e[k] !== undefined && e[k] !== "") out[k] = e[k];
    out.cookies = {};
    for (const k of PDD_COOKIE_FIELDS) if (cookies[k]) out.cookies[k] = cookies[k];
    return out;
}

/* ------------------------------ 服务注册表 ------------------------------ */
//新增服务：在这里加一条（提取逻辑照原脚本复用），再到 loon/ck.lpx 加一行 script 与 MITM hostname，并加一个服务开关参数。
//extract(c) 入参：{ url, headers（小写键）, query（原始编码）, reqBody, resBody, old（本机已存原始值）, oldList（归一后的账号数组） }
const SERVICES = [
    {
        //全参数抓取：原生 jdapp 请求攒设备字段（字段级合并，单个请求不齐靠多次攒），
        //H5/微信侧请求只更新 pt 防降级；快递小哥 unionId 微信抓一次缓存、开京东 App 对号合并
        id: "jd", name: "京东", envName: "JD_COOKIE", storeKey: "jd_data", group: "京东",
        switchName: "jd_enable", phase: "request",
        match: /^https:\/\/((api\.m|me-api|plogin\.m|wq|home\.m|sh|im-x)\.jd\.com\/|qiwei-front\.jdl\.com\/jingxiaoge\/lottery\/(signIn|join))/,
        isEntry: (o) => !!(o && (o.pin || o.value)),
        identityOf: (e) => String((e && e.pin) || ""),
        credentialOf: (e) => String((e && e.value) || ""),
        //旧本机格式 {accounts:{pin:凭证串}} 与新条目数组都认
        normalizeLocal(old) {
            return normalizeAccounts(old, this.isEntry).map((e) => {
                if (typeof e === "string") {
                    const jar = parseCookieJar(e);
                    return { pin: safeDecode(jar.pt_pin || ""), value: e };
                }
                return e;
            }).filter((e) => e.pin && e.value);
        },
        //合并时每段按全参数白名单重组：设备字段保留，白名单外字段洗掉
        parsePaste(value) {
            return splitPasteSegments(value, "&").map((part) => {
                const fields = parseJdFields(part);
                const pin = safeDecode(fields.pt_pin || "");
                if (!pin || !fields.pt_key) return null;
                return { pin, value: serializeJdFields(fields) };
            }).filter(Boolean);
        },
        serializePaste(entries) {
            return entries.slice().sort((a, b) => String(a.pin).localeCompare(String(b.pin))).map((e) => e.value).join("&");
        },
        extract(c) {
            //快递小哥：微信小程序请求体只有 unionId 没 pt_pin，先缓存 30 分钟等开京东 App 对号
            if (/^https:\/\/qiwei-front\.jdl\.com\//.test(c.url)) {
                const body = typeof c.reqBody === "string" ? c.reqBody : "";
                const json = parseJson(body);
                const unionId = jdClean((json && json.unionId) || (body.match(/"unionId"\s*:\s*"([^"]+)"/) || [])[1]
                    || (body.match(/(?:^|&)unionId=([^&]+)/) || [])[1] || "");
                if (!/^[A-Za-z0-9_-]{8,128}$/.test(unionId)) return null;
                const cached = parseJson($.getdata("jd_kdxg_unionid_pending")) || {};
                if (cached.unionId === unionId && Date.now() - Number(cached.at || 0) < 60 * 1000) return null;
                $.setdata(JSON.stringify({ unionId, at: Date.now() }), "jd_kdxg_unionid_pending");
                $.log(`${icon("info")} 京东快递小哥 unionId 已抓到并缓存，30 分钟内打开京东 App 抓一次 cookie，unionId 会合并进附带凭证通知`);
                return { noticeOnly: "京东快递小哥 unionId 已抓到，30 分钟内打开京东 App 抓一次 cookie 合并（多账号一个走完两步再换下一个）" };
            }
            const jar = parseCookieJar(c.headers.cookie);
            //app_open 是未登录占位值、过短也不是真凭证：不算抓到、不覆盖已有凭证，
            //落到下面 wskey-only 路径（带长效凭证时照常通知复制）
            const ptKeyRaw = jdClean(jar.pt_key || "");
            const ptKey = ptKeyRaw === "app_open" || ptKeyRaw.length < 10 ? "" : ptKeyRaw;
            const ptPin = safeDecode(jar.pt_pin || "");
            let ws = jdWskeyFromJar(jar);
            const wskeyOnly = ws ? "" : jdWskeyValue(jar);
            //「我的」页等原生请求只带 pin+wskey 没有 pt：只通知复制长效凭证，不碰 JD_COOKIE
            if (!ptKey || !ptPin || /[&\r\n]/.test(ptPin)) {
                //新版请求只带 wskey 不带 pin：按 60 秒内最近一次 pt 抓取的账号归属
                let attribNote = "";
                if (!ws && wskeyOnly && ptPin && !/[&\r\n]/.test(ptPin)) {
                    //凭证是占位值但请求带账号：长效凭证按请求带的账号归属
                    ws = { pin: ptPin, wskey: wskeyOnly };
                    attribNote = "，本次请求凭证是占位值，按请求带的京东账号归属";
                }
                if (!ws && wskeyOnly) {
                    const recent = jdRecentPtPin();
                    if (!recent) {
                        jdLogUnattributedWskey(wskeyOnly);
                        return null;
                    }
                    ws = { pin: recent.pin, wskey: wskeyOnly };
                    attribNote = `，本次请求不带账号，按 ${recent.ageSec} 秒前抓到的京东账号归属`;
                }
                if (!ws) return null;
                jdLogWskeyCaptured(ws.pin, ws.wskey, attribNote);
                jdWskeyTailState = { pin: ws.pin, attribNote };
                return { extraOnly: true, label: jdLabel(ws.pin), notifyLabel: ws.pin, jdWskeyPin: ws.pin, extraExtras: [jdWskeyExtra(ws.pin, ws.wskey)] };
            }
            jdRememberPtPin(ptPin);
            //同请求带 wskey 但不带 pin：就是本次 pt 账号的，直接归属
            if (!ws && wskeyOnly) ws = { pin: ptPin, wskey: wskeyOnly };
            const oldEntry = c.oldList.find((e) => e.pin === ptPin);
            const fields = oldEntry ? parseJdFields(oldEntry.value) : {};
            //长效保护（Young 2027-01-03 定版）：本机已有非 app 开头的长效 pt_key，
            //本次抓到 app 开头的短效时不覆盖 pt_key、保留现有的，设备字段照常合并更新；
            //逐 pin 判定，其他账号不受影响。服务端另有同口径兜底（kept_long）
            const oldPtKey = jdClean(fields.pt_key || "");
            const jdKeptLong = oldPtKey.length >= 10 && !oldPtKey.startsWith("app") && ptKey.startsWith("app");
            fields.pt_key = jdKeptLong ? oldPtKey : ptKey;
            fields.pt_pin = ptPin;
            if (jdKeptLong) $.log(`${icon("info")} 京东现有的是长效 cookie，本次抓到的是短效 cookie，已保留现有的未覆盖，建议继续使用现有的（账号 ${jdLabel(ptPin)}）`);
            const ua = String(c.headers["user-agent"] || "").trim();
            const native = ua.startsWith("jdapp;");
            const extraExtras = [];
            if (native) {
                const params = jdParams(c);
                const uaFields = jdUaFields(ua);
                const put = (name, value, valid) => {
                    const v = jdClean(value);
                    if (v && (!valid || valid(v))) fields[name] = v;
                };
                put("User-Agent", ua);
                put("uuid", params.uuid || params.openudid || c.headers.uuid, (v) => /^[0-9a-fA-F-]{32,40}$/.test(v));
                //iOS jdapp 请求不带 x-api-eid-token 头，eid 在 Cookie 3AB9D23F7A4B3CSS 里（实证 jdd 开头 128 长），头/参数/Cookie 三处都认
                put("x-api-eid-token",
                    [c.headers["x-api-eid-token"], params["x-api-eid-token"], jar["3AB9D23F7A4B3CSS"]]
                        .map(jdClean).find((v) => v.startsWith("jdd") && v.length >= 100 && v.length <= 400));
                //wg 头没有时从请求体/URL 按 jdd01 长串格式兜底，校验口径不变
                const wgScan = (`${c.url || ""}&${typeof c.reqBody === "string" ? c.reqBody : ""}`
                    .match(/jdd01[A-Za-z0-9_-]{95,}/) || [])[0] || "";
                put("wg-sdk-token",
                    [c.headers["wg-sdk-token"], wgScan].map(jdClean)
                        .find((v) => v.startsWith("jdd01") && v.length >= 100));
                for (const name of ["d_brand", "d_model", "osVersion", "build", "clientVersion"]) {
                    const v = jdClean(params[name]);
                    if (name === "d_brand" || name === "d_model") {
                        //机型/品牌只认明文，密文丢弃落 UA 兜底；品牌还可由 partner 明文兜底
                        const partner = name === "d_brand" && jdPlainDevice(params.partner) ? jdClean(params.partner) : "";
                        put(name, jdPlainDevice(v) ? v : partner || uaFields[name], jdPlainDevice);
                    } else {
                        put(name, v || uaFields[name],
                            name === "build" ? (x) => /^\d{5,8}$/.test(x) : (x) => /^[\d.]+$/.test(x));
                    }
                }
                put("area", params.area, (v) => /^[\d_]+$/.test(v));
                put("lng", params.lng, (v) => /^-?\d+(\.\d+)?$/.test(v));
                put("lat", params.lat, (v) => /^-?\d+(\.\d+)?$/.test(v));
                //area/lng/lat 直传没抓到且旧值也没有时，从 tttparams 解出来补齐，格式校验不变
                if (!fields.area || !fields.lng || !fields.lat) {
                    const ttt = jdTttParams(c, params);
                    if (!fields.area) put("area", ttt.gps_area || ttt.un_area || ttt.lbsArea || ttt.area, (v) => /^[\d_]+$/.test(v));
                    if (!fields.lng) put("lng", ttt.lng, (v) => /^-?\d+(\.\d+)?$/.test(v));
                    if (!fields.lat) put("lat", ttt.lat, (v) => /^-?\d+(\.\d+)?$/.test(v));
                }
                //快递小哥 unionId 对号：缓存未过期就按当前账号合并，合并后清缓存防串号
                const cached = parseJson($.getdata("jd_kdxg_unionid_pending")) || {};
                let pendingUnionId = "";
                if (cached.unionId && Date.now() - Number(cached.at || 0) < 30 * 60 * 1000) {
                    $.setdata("", "jd_kdxg_unionid_pending");
                    pendingUnionId = cached.unionId;
                    extraExtras.push(jdUnionIdExtra(ptPin, pendingUnionId));
                }
                //原生请求自带 unionId 时按当前账号直接合并，与微信两步对号并存；
                //与缓存同值不重复推，重复通知靠指纹去重不刷屏
                const nativeUnionId = jdNativeUnionId(c, params);
                if (nativeUnionId && nativeUnionId !== pendingUnionId) {
                    $.log(`${icon("info")} 京东原生请求顺带抓到快递小哥 unionId，按当前账号合并 KDXG_UNIONID`);
                    extraExtras.push(jdUnionIdExtra(ptPin, nativeUnionId));
                }
            }
            //本次请求同时带长效凭证就一并通知复制；pin 与 pt_pin 不一致也按 pin 自己的账号分开，不串号
            if (ws) {
                extraExtras.push(jdWskeyExtra(ws.pin, ws.wskey));
                jdLogWskeyCaptured(ws.pin, ws.wskey, ws.pin === ptPin ? "" : "，与本次 pt 账号不同，按各自账号分开复制");
            }
            const missing = JD_REQUIRED.filter((k) => !fields[k]);
            const wsMissing = !ws || ws.pin !== ptPin;
            //通知只留短提示，参数清单细节只进日志（jdParamChecklist）
            const hint = [missing.length ? "还差参数，进种豆页逛一下" : "",
                wsMissing ? "还差 wskey，进我的页下拉" : ""].filter(Boolean).join("；");
            jdParamChecklist(ptPin, fields, ws);
            //hint 是纯状态说明，是否没攒齐单独用 incomplete 标记，通知口径据此判断
            return { entry: { pin: ptPin, value: serializeJdFields(fields) }, label: jdLabel(ptPin), notifyLabel: ptPin, hint, jdMissing: missing, incomplete: missing.length > 0, jdKeptLong, jdWskeyPin: ws ? ws.pin : "", extraExtras };
        }
    },
    {
        id: "geely", name: "吉利汽车", envName: "geely_data", storeKey: "geely_data", group: "吉利汽车",
        switchName: "geely_enable", phase: "request",
        match: /^https:\/\/app\.geely\.com\/api\//,
        ...jsonAccounts(["userId"], ["token", "userId"]),
        extract(c) {
            const token = c.headers.token || "";
            if (!token) throw new Error("没拿到凭证，确认 MITM 已开启并刷新页面再试");
            const entry = {
                token,
                deviceSN: c.headers.devicesn || "",
                userId: c.headers.gl_user_id || "",
                userName: "",
                appVersion: c.headers.appversion || "",
                platform: c.headers.platform || "",
                ua: c.headers["user-agent"] || ""
            };
            return {
                entry,
                label: entry.userId ? "未识别账号" : "未识别账号",
                hint: entry.userId ? "" : "这次没识别出是哪个账号，凭证先存在无身份槽位；刚切换账号的话可能会覆盖槽位里的上一个"
            };
        }
    },
    {
        id: "kkwp", name: "夸克网盘", envName: "kkwp_data", storeKey: "kkwp_data", group: "夸克网盘",
        switchName: "kkwp_enable", phase: "request",
        match: /^https:\/\/drive-(m|member)\.quark\.cn\/1\/clouddrive\/capacity\/growth/i,
        isEntry: (o) => !!(o && o.query),
        identityOf: (e) => ((String((e && e.query) || "").match(/(?:^|&)kps=([^&]*)/) || [])[1] || ""),
        credentialOf: (e) => String((e && e.query) || ""),
        parsePaste(value) { return parseJsonAccounts(value, this.isEntry); },
        serializePaste: (entries) => JSON.stringify(stripVolatile(entries)),
        extract(c) {
            const host = (c.url.match(/^https?:\/\/([^/?#]+)/) || [])[1] || "";
            const query = (c.url.split("?")[1] || "").split("&")
                .filter((e) => e && !e.startsWith("__t=") && !e.startsWith("sign_cyclic=")).join("&");
            if (!query) throw new Error("这次请求里没带凭证，换个签到页面再试一次");
            const kps = this.identityOf({ query });
            const old = c.oldList.find((e) => this.identityOf(e) === kps && kps) || c.oldList.find((e) => e.query === query);
            const entry = {
                query,
                ua: c.headers["user-agent"] || "",
                host: host || (old && old.host) || "drive-m.quark.cn",
                userName: (old && old.userName) || ""
            };
            return {
                entry,
                label: kps ? `KPS:${kps.slice(-4)}` : "未识别账号",
                hint: kps ? "" : "这次没识别出是哪个账号，凭证先存在无身份槽位；刚切换账号的话可能会覆盖槽位里的上一个"
            };
        }
    },
    {
        id: "gqsh", name: "锅圈食汇", envName: "gqsh_ck_v1", storeKey: "gqsh_ck_v1", group: "锅圈食汇",
        switchName: "gqsh_enable", phase: "request",
        match: /^https:\/\/apigw\.zzgqsh\.com\/mapp\/req\/customer\.(signInList|taskGroup)/,
        //抓到的只有凭证且接口加密，分不清轮换与新账号：用插件参数槽位区分，旧单对象迁移为槽位 1
        ...jsonAccounts([], ["token"]),
        identityOf: (e) => `slot:${Number((e && e.accountSlot) || 1)}`,
        extract(c) {
            const token = c.headers.token || "";
            if (!token) return null;
            const slot = [1, 2, 3].includes(Number(pluginArg().gqsh_account_slot)) ? Number(pluginArg().gqsh_account_slot) : 1;
            const entry = {
                token,
                accountSlot: slot,
                ua: c.headers["user-agent"] || "",
                referer: c.headers.referer || "",
                appVersion: c.headers.appversion || "4.3.6",
                platform: c.headers.platform || "1",
                terminal: c.headers.terminal || "2",
                channel: c.headers.channel || "",
                updatedAt: Date.now()
            };
            return { entry, label: `槽位${slot}` };
        }
    },
    {
        id: "hshtl", name: "灰太狼", envName: "hshtl_data", storeKey: "hshtl_data", group: "灰太狼",
        switchName: "hshtl_enable", phase: "response",
        match: /^https:\/\/app\.szhsbwc\.top\/admin\.php\/api\/User\/index/,
        ...jsonAccounts(["userId", "mobile"], ["token", "userId"]),
        extract(c) {
            if (!c.headers.token) throw new Error("这次没拿到凭证，进「我的」页面再刷一次");
            const data = (decodeBody(c.resBody) || {}).data || {};
            const entry = {
                userId: data.id || "",
                token: c.headers.token,
                mobile: data.mobile || data.desen_mobile || "",
                userName: "",
                ua: c.headers["user-agent"] || "",
                deviceType: c.headers["device-type"] || "",
                platformType: c.headers["platform-type"] || ""
            };
            return { entry, label: entry.mobile ? maskPhone(entry.mobile) : (entry.userId ? "未识别账号" : "未识别账号") };
        }
    },



    {
        id: "wt", name: "WeTalk", envName: "wt_data", storeKey: "wt_data", group: "WeTalk",
        switchName: "wt_enable", phase: "both",
        match: /^https:\/\/api\.wetalkapp\.com\/app\/(queryBalanceAndBonus|getProfile|getInviteCode|queryInviteInfo)/i,
        isEntry: (o) => !!(o && (o.raw || o.headers)),
        identityOf(e) {
            if (e && e.id) return String(e.id);
            const raw = (e && e.raw) || {};
            return raw.callpin && raw.uniquedeviceid ? MD5(`${raw.callpin}|${raw.uniquedeviceid}`).slice(0, 12) : "";
        },
        parsePaste(value) {
            const entries = parseJsonAccounts(value, this.isEntry);
            return entries === null ? null : entries.map((e) => wtCleanEntry(e));
        },
        serializePaste: (entries) => JSON.stringify(entries.map((e) => wtCleanEntry(e))),
        extract(c) {
            if (c.phase === "response") {
                //邀请码按账号另存一份，全局 wt_inviter 保留兼容原脚本
                const code = (parseJson(c.resBody) || {}).result?.inviteCode || "";
                if (code) {
                    const raw = captureWtParams(c);
                    if (raw.callpin && raw.uniquedeviceid) {
                        const wid = MD5(`${raw.callpin}|${raw.uniquedeviceid}`).slice(0, 12);
                        $.setdata(code, `wt_inviter_${wid}`);
                        const list = normalizeAccounts(parseJson($.getdata("wt_data")), this.isEntry);
                        const hit = list.find((e) => this.identityOf(e) === wid);
                        if (hit && hit.inviteCode !== code) {
                            hit.inviteCode = code;
                            $.setdata(JSON.stringify(list), "wt_data");
                        }
                    }
                    if ($.getdata("wt_inviter") !== code) $.setdata(code, "wt_inviter");
                    $.log(`${icon("success")} WeTalk 邀请码已保存`);
                }
                return null;
            }
            const raw = captureWtParams(c);
            if (!raw.callpin || !raw.uniquedeviceid) {
                throw new Error("没有读到完整账号参数，请进入「我的」页面等待余额加载完成");
            }
            const id = MD5(`${raw.callpin}|${raw.uniquedeviceid}`).slice(0, 12);
            const old = c.oldList.find((e) => this.identityOf(e) === id) || {};
            const label = safeDecode(raw.email || raw.callpin);
            //复制清理：raw/headers 只留白名单，direct/inviteCode 等本机状态从旧条目保全
            const entry = wtCleanEntry({
                ...old,
                id,
                raw,
                headers: c.headers,
                ua: c.headers["user-agent"] || old.ua || "",
                label
            });
            return { entry, label: label.includes("@") ? maskEmail(label) : "未识别账号" };
        }
    },




    {
        id: "ydyp", name: "移动云盘", envName: "YDYP_AUTH", storeKey: "ydyp_data", group: "移动云盘",
        switchName: "ydyp_enable", phase: "request",
        match: /^https:\/\/(user-njs\.yun\.139\.com\/user\/|(mrp|m)\.mcloud\.139\.com\/ycloud\/signin\/page\/receiveV3)/i,
        isEntry: (o) => !!(o && (o.phone || o.authorization || o.deviceToken)),
        identityOf: (e) => String((e && e.phone) || ""),
        credentialOf: (e) => String((e && e.authorization) || ""),
        pasteEntries: (list) => list.filter((e) => e.phone && e.authorization),
        parsePaste(value) {
            const text = String(value || "").trim();
            if (!text) return [];
            if (text.startsWith("[") || text.startsWith("{")) {
                const parsed = parseJson(text);
                if (parsed === null) return null;
                const list = normalizeAccounts(parsed, this.isEntry);
                const entries = list.map((e) => {
                    if (!e || typeof e !== "object") return null;
                    const entry = {
                        phone: String(e.phone || e.account || "").trim(),
                        authorization: String(e.Authorization || e.authorization || e.token || "").trim(),
                        deviceToken: String(e.deviceToken || e.device_token || "").trim(),
                        ua: String(e.ua || e.userAgent || e.user_agent || "").trim()
                    };
                    for (const f of ["userDomainId", "alias"]) {
                        if (e[f] !== undefined && e[f] !== "") entry[f] = String(e[f]).trim();
                    }
                    return entry;
                });
                const ok = entries.every((e) => e && /^1\d{10}$/.test(e.phone) && e.authorization);
                return ok ? entries : null;
            }
            return splitPasteSegments(value, /[&\r\n]+/).map((part) => {
                const seg = part.split("@");
                if (seg.length < 2 || !seg[0] || !seg[1]) return null;
                return { phone: seg[0], authorization: seg[1], deviceToken: seg[2] || "", ua: seg.slice(3).join("@") };
            }).filter(Boolean);
        },
        serializePaste(entries) {
            //带种子字段的条目用 JSON 集合保全；纯抓取凭证保持旧 @ 分隔格式
            const seeded = entries.some((e) => e.userDomainId || e.alias);
            if (!seeded) return entries.map((e) => `${e.phone}@${e.authorization}@${e.deviceToken || ""}@${e.ua || ""}`).join("&");
            return JSON.stringify(entries.map((e) => {
                const entry = {
                    phone: e.phone || "",
                    Authorization: e.authorization || "",
                    deviceToken: e.deviceToken || "",
                    ua: e.ua || ""
                };
                for (const f of ["userDomainId", "alias"]) {
                    if (e[f]) entry[f] = e[f];
                }
                return entry;
            }));
        },
        extract(c) {
            const ua = c.headers["user-agent"] || "";
            if (/receiveV3/i.test(c.url)) {
                //只有一个已识别账号时直接补给它，多个/零个时先存无身份槽位等登录凭证来认领
                const m = String(c.reqBody || "").match(/["']deviceId["']\s*:\s*["']([^"']+)["']/);
                if (!m) return null;
                const known = c.oldList.filter((e) => e.phone);
                if (known.length === 1) {
                    const entry = { ...known[0], deviceToken: m[1], ua: ua || known[0].ua || "" };
                    return { entry, label: maskPhone(entry.phone), dropNoIdentity: true };
                }
                const slot = c.oldList.find((e) => !e.phone) || {};
                const entry = { ...slot, deviceToken: m[1], ua: ua || slot.ua || "" };
                if (entry.authorization && entry.phone) return { entry, label: maskPhone(entry.phone) };
                //设备令牌单独抓到时静默暂存，等登录凭证抓到自然认领，不弹补抓提醒
                return {
                    entry, label: "未识别账号", pendingSilent: true,
                    pending: "已抓到设备令牌，还差登录凭证：打开移动云盘 App 首页停留几秒"
                };
            }
            const authorization = String(c.headers.authorization || "").trim();
            if (!/^Basic\s+\S+/i.test(authorization)) return null;
            //Basic 解码后形如 标识:手机号:…，手机号在第二段
            const phone = (base64DecodeUtf8(authorization.replace(/^Basic\s+/i, "")).split(":")[1] || "").trim();
            if (!/^1\d{10}$/.test(phone)) return null;
            const old = c.oldList.find((e) => e.phone === phone) || {};
            const slot = c.oldList.find((e) => !e.phone && e.deviceToken) || {};
            const entry = {
                ...old,
                phone,
                authorization,
                deviceToken: old.deviceToken || slot.deviceToken || "",
                ua: ua || old.ua || slot.ua || ""
            };
            const hint = entry.deviceToken ? "" : "设备令牌还没抓到，进 App「签到领云朵」页领一次云朵会自动补齐（没有它签到可能回未知设备）";
            return { entry, label: maskPhone(phone), hint, dropNoIdentity: !!slot.deviceToken };
        }
    },
    {
        id: "bilibili", name: "B站", envName: "BILIBILI_COOKIE", storeKey: "bilibili_data", group: "B站",
        switchName: "bilibili_enable", phase: "request",
        match: /^https:\/\/api\.bilibili\.com\//i,
        isEntry: (o) => !!(o && o.cookie),
        identityOf: (e) => String((e && (e.uid || parseCookieJar(e.cookie).DedeUserID)) || ""),
        credentialOf: (e) => String((e && e.cookie) || ""),
        parsePaste(value) {
            return splitPasteSegments(value, /[&\r\n]+/).map((cookie) => {
                const jar = parseCookieJar(cookie);
                return jar.SESSDATA && jar.DedeUserID ? { cookie: bilibiliCleanCookie(jar), uid: jar.DedeUserID } : null;
            }).filter(Boolean);
        },
        serializePaste: (entries) => entries.map((e) => e.cookie).join("&"),
        extract(c) {
            const jar = parseCookieJar(String(c.headers.cookie || "").trim());
            //三件套齐了才算登录态，未登录的 buvid 等不算凭证、静默跳过
            if (!jar.SESSDATA || !jar.bili_jct || !jar.DedeUserID) return null;
            return { entry: { cookie: bilibiliCleanCookie(jar), uid: jar.DedeUserID }, label: "未识别账号" };
        }
    },


    {
        //抓取点参考 @zqzess rule_for_quantumultX 的 aDriveCheckIn（原实现读请求体里的旧凭证）；
        //这里改读响应体：App 自己刷新登录态后响应带轮换后的新凭证与 user_id/nick_name，
        //新凭证更新、身份键现成，且不额外调接口换凭证（不会多轮换一次）。
        id: "aliyun", name: "阿里云盘", envName: "ALIYUN_ACCOUNTS", storeKey: "aliyun_data", group: "阿里云盘",
        switchName: "aliyun_enable", phase: "response",
        match: /^https:\/\/auth\.(alipan|aliyundrive)\.com\/v2\/account\/token/i,
        isEntry: (o) => !!(o && o.token),
        identityOf: (e) => String((e && (e.identity || e.userId)) || ""),
        credentialOf: (e) => String((e && e.token) || ""),
        parsePaste(value) {
            const segments = splitPasteSegments(value, /[&\r\n]+/);
            const entries = [];
            for (const seg of segments) {
                const i = seg.indexOf("#");
                const token = (i > 0 ? seg.slice(0, i) : seg).trim();
                const remark = i > 0 ? seg.slice(i + 1).trim() : "";
                if (!/^[A-Za-z0-9._-]{16,}$/.test(token)) return null;
                entries.push(annotateIdentity(this, { token, remark }));
            }
            return entries;
        },
        serializePaste(entries) {
            return entries.map((e) => {
                const tail = String(e.identity || e.userId || "").slice(-6);
                const nick = String(e.nickName || "").replace(/[#&\r\n]/g, "").trim();
                const remark = e.remark || `${nick || "阿里云盘"}${tail ? `-${tail}` : ""}`;
                return `${e.token}#${remark}`;
            }).join("&");
        },
        extract(c) {
            const json = asObject(decodeBody(c.resBody));
            const token = String(json.refresh_token || "").trim();
            //刷新失败的响应没有新凭证，静默跳过，不拿旧凭证覆盖
            if (!/^[A-Za-z0-9._-]{16,}$/.test(token)) return null;
            const userId = String(json.user_id || "").trim();
            const nickName = String(json.nick_name || "").trim();
            const entry = { token, userId, nickName, identity: userId };
            return {
                entry,
                label: nickName || (userId ? "未识别账号" : "未识别账号"),
                hint: userId ? "" : "这次没识别出是哪个账号，凭证先存在无身份槽位；刚切换账号的话可能会覆盖槽位里的上一个"
            };
        }
    },

    {
        //豆包只抓网页版：App 接口有证书校验，MITM 会让 App 打不开，绝不加 App 域名；
        //Safari 打开 www.doubao.com 登录后进对话页，页面请求自带完整登录信息，含 sessionid 才算抓到。
        //身份只认 flow_cur_user_sec_id：实测它跨登录/刷新不变；uid_tt 与 sessionid 一样每次轮换，
        //拿它们当身份会把同一账号越抓越多（2026-12-26 一个账号被抓成两个就是这个原因）。
        //flow_cur_user_sec_id 缺失时绝不用 uid_tt/sessionid 指纹冒充身份追加新账号：
        //本机只有一个已识别账号时认领合并到它，认不准就进无身份槽位（只占一个，后续抓取覆盖更新）。
        //sessionid 原文不进日志与通知（redactLog），通知只报稳定标识脱敏尾号，点击通知可复制整串
        id: "doubao", name: "豆包", envName: "DOUBAO_COOKIE", storeKey: "doubao_data", group: "豆包",
        switchName: "doubao_enable", phase: "request",
        match: /^https:\/\/www\.doubao\.com\/(chat(\/|\?|$)|(\?|$))/i,
        redactLog: true,
        isEntry: (o) => !!(o && o.cookie),
        identityOf: (e) => doubaoIdentityOf(e),
        credentialOf: (e) => String((e && e.cookie) || ""),
        //本机旧记录可能已有同账号重复条目（旧版按 uid_tt 追加的），读取时先折叠成一条保留最新
        normalizeLocal(old) {
            return foldDoubaoAccounts(normalizeAccounts(old, this.isEntry).filter((e) => e && typeof e === "object"));
        },
        parsePaste(value) {
            const entries = [];
            for (const seg of splitPasteSegments(value, /[&\r\n]+/)) {
                const jar = parseCookieJar(seg);
                if (!jar.sessionid) return null;
                entries.push({ cookie: doubaoCookieString(jar), identity: doubaoIdentity(jar) });
            }
            return foldDoubaoAccounts(entries);
        },
        serializePaste: (entries) => entries.map((e) => e.cookie).join("\n"),
        extract(c) {
            const jar = parseCookieJar(c.headers.cookie);
            //未登录/匿名请求没有 sessionid，静默跳过防误抓
            if (!jar.sessionid) return null;
            const secId = doubaoSecId(jar);
            let identity = doubaoIdentity(jar);
            let cookieJar = jar;
            let label = secId ? "未识别账号" : "未识别";
            let hint = "";
            if (!secId) {
                //没抓到稳定标识：本机只有一个已识别账号时认领合并，绝不追加成新账号
                const known = [...new Set([
                    ...(c.oldList || []).map((e) => doubaoIdentityOf(e)),
                ].filter(Boolean))];
                if (known.length === 1) {
                    identity = known[0];
                    label = "未识别账号";
                    cookieJar = { ...jar, flow_cur_user_sec_id: identity.slice(4) };
                } else {
                    hint = "这次没识别出是哪个账号，凭证先存在无身份槽位；刚切换账号的话可能会覆盖槽位里的上一个";
                }
            }
            const entry = { cookie: doubaoCookieString(cookieJar), identity };
            return { entry, label, hint };
        }
    },

    {
        //波点音乐金币 H5 请求（bd-api.kuwo.cn/api/advert/earning/h5/）鉴权是三件套：
        //query 带 uid+token，请求头带真机 payload，缺 payload 服务端报登录失效、任务全零。
        //身份认 uid（稳定），payload 轮换不拆账号。抓取点参考 @yang7758258 bodian_music_daily.py
        id: "bodian", name: "波点音乐", envName: "BD_COOKIE", storeKey: "bodian_data", group: "波点音乐",
        switchName: "bodian_enable", phase: "request",
        match: /^https:\/\/bd-api\.kuwo\.cn\/api\/advert\/earning\/h5\//i,
        isEntry: (o) => !!(o && o.cookie),
        identityOf: (e) => String((e && e.uid) || ""),
        credentialOf: (e) => String((e && e.cookie) || ""),
        parsePaste(value) {
            const entries = [];
            for (const seg of splitPasteSegments(value, /[\r\n]+/)) {
                const cookie = seg.includes("|") && !seg.split("|")[0].includes("=") ? seg.split("|").slice(1).join("|") : seg;
                const jar = parseCookieJar(cookie);
                if (!jar.uid || !(jar.token || jar.h5_token)) return null;
                const payload = jar.payload ? `;payload=${encodeURIComponent(safeDecode(jar.payload))}` : "";
                entries.push({ cookie: `uid=${jar.uid};token=${jar.token || jar.h5_token}${payload}`, uid: String(jar.uid) });
            }
            return entries;
        },
        serializePaste: (entries) => entries.map((e, i) => entries.length > 1 ? `账号${i + 1}|${e.cookie}` : e.cookie).join("\n"),
        extract(c) {
            const q = parseQueryDecoded(String(c.url || "").split("?")[1] || "");
            const jar = parseCookieJar(c.headers.cookie);
            const uid = String(q.uid || jar.uid || "").trim();
            const token = String(q.token || jar.token || jar.h5_token || "").trim();
            const payload = String(c.headers.payload || jar.payload || "").trim();
            if (!uid || !token || !payload) return null;
            return { entry: { cookie: `uid=${uid};token=${token};payload=${encodeURIComponent(payload)}`, uid }, label: `uid尾号${uid.slice(-4)}` };
        }
    },
    {
        //酷狗概念版任务中心请求（gateway.kugou.com/yutc/youth/*）query 带 userid/token/mid/dfid 四字段，
        //token 轮换不拆账号。四字段缺一不可，缺了粘贴过去也跑不了。抓取点参考 @yang7758258 kugou_concept_daily.js
        id: "kugou", name: "酷狗概念版", envName: "KG_CK", storeKey: "kugou_data", group: "酷狗概念版",
        switchName: "kugou_enable", phase: "request",
        match: /^https:\/\/gateway\.kugou\.com\/yutc\/youth\//i,
        isEntry: (o) => !!(o && o.credential),
        identityOf: (e) => String((e && e.userid) || ""),
        credentialOf: (e) => String((e && e.credential) || ""),
        parsePaste(value) {
            const entries = [];
            for (const seg of splitPasteSegments(value, /[&\r\n]+/)) {
                const parts = seg.split("#").map((x) => x.trim());
                if (parts.length < 5 || !/^\d+$/.test(parts[1]) || !parts[2] || !parts[3] || !parts[4]) return null;
                entries.push({ credential: parts.slice(0, 5).join("#"), userid: parts[1] });
            }
            return entries;
        },
        serializePaste: (entries) => entries.map((e) => e.credential).join("\n"),
        extract(c) {
            const q = parseQueryDecoded(String(c.url || "").split("?")[1] || "");
            const userid = String(q.userid || "").trim();
            const token = String(q.token || "").trim();
            const mid = String(q.mid || "").trim();
            const dfid = String(q.dfid || "").trim();
            if (!/^\d+$/.test(userid) || token.length < 20 || !mid || !dfid) return null;
            if (/[#&\r\n]/.test(token + mid + dfid)) return null;
            return {
                entry: { credential: `酷狗${userid.slice(-4)}#${userid}#${token}#${mid}#${dfid}`, userid },
                label: `uid尾号${userid.slice(-4)}`
            };
        }
    },


    {
        //味多美会员签到：小程序「我的/会员」页 member/find（或 minaLogin）响应
        //data.member.openid 为公众号 openid、永久固定，loginByOpenid 无签名换 token 免续期；
        id: "wedome", name: "味多美", envName: "wedome_data", storeKey: "wedome_data", group: "味多美",
        switchName: "wedome_enable", phase: "response",
        match: /^https:\/\/scrm-b\.zjian\.net\/api\/member\/(minaLogin|find)/,
        isEntry: (o) => !!(o && o.openid),
        identityOf: (e) => String((e && e.openid) || ""),
        credentialOf: (e) => String((e && e.openid) || ""),
        parsePaste(value) {
            return splitPasteSegments(value, "&").map((part) => {
                const hash = part.indexOf("#");
                const main = (hash >= 0 ? part.slice(0, hash) : part).trim();
                const remark = hash >= 0 ? part.slice(hash + 1).trim() : "";
                const colon = main.indexOf(":");
                const openid = (colon >= 0 ? main.slice(0, colon) : main).trim();
                const memberName = colon >= 0 ? main.slice(colon + 1).trim() : "";
                return openid ? { openid, memberName, remark } : null;
            }).filter(Boolean);
        },
        serializePaste(entries) {
            return entries.map((e) => `${e.openid}${e.memberName ? `:${e.memberName}` : ""}${e.remark ? `#${e.remark}` : ""}`).join("&");
        },
        extract(c) {
            const member = ((decodeBody(c.resBody) || {}).data || {}).member || {};
            const openid = String(member.openid || "").trim();
            if (!openid) return null;
            const old = c.oldList.find((e) => e.openid === openid) || {};
            const entry = {
                openid,
                memberName: String(member.name || old.memberName || "").trim(),
                remark: String(old.remark || "").trim()
            };
            return { entry, label: entry.memberName || entry.remark || "未识别账号" };
        }
    },

    {
        id: "lc", name: "莱充", envName: "lc_data", storeKey: "lc_data", group: "莱充",
        switchName: "lc_enable", phase: "request",
        match: /^https:\/\/saas\.laichon\.com\/api\/app\//i,
        ...jsonAccounts(["openid"], ["authorization", "openid"]),
        credentialOf: (e) => String((e && e.authorization) || ""),
        extract(c) {
            const authorization = c.headers.authorization || "";
            if (!/^bearer\s+\S+/i.test(authorization)) {
                throw new Error("这次请求里没带凭证，进入积分任务页再试一次");
            }
            const openid = c.headers.openid || "";
            const old = c.oldList.find((e) => openid && e.openid === openid) || {};
            const entry = {
                authorization,
                openid,
                serviceCode: c.headers["service-code"] || old.serviceCode || "WYC-MI-WEIXIN",
                ua: c.headers["user-agent"] || old.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN",
                updatedAt: Date.now()
            };
            //YYB 种子保全：抓取不冲掉自动登录的身份种子
            for (const k of ["mobile", "userId"]) if (old[k]) entry[k] = old[k];
            return {
                entry,
                label: entry.mobile ? maskPhone(entry.mobile) : (openid ? "未识别账号" : "未识别账号"),
                hint: openid ? "" : "这次没识别出是哪个账号，凭证先存在无身份槽位；刚切换账号的话可能会覆盖槽位里的上一个"
            };
        }
    },
    {
        id: "miniso", name: "名创优品", envName: "miniso_data", storeKey: "miniso_data", group: "名创优品",
        switchName: "miniso_enable", phase: "request",
        match: /^https:\/\/member-center\.miniso\.com\/userinfo\/userinfo\/GetUserInfoV3/i,
        ...jsonAccounts(["openid"], ["openid", "skey"]),
        credentialOf: (e) => String((e && e.skey) || ""),
        extract(c) {
            const openid = c.headers["content-openid"] || "";
            const skey = c.headers["content-skey"] || "";
            if (!openid || !skey) throw new Error("没拿到凭证，确认 MITM 已开启并重进会员页");
            const old = c.oldList.find((e) => e.openid === openid) || {};
            const entry = {
                openid,
                unionid: c.headers["content-unionid"] || "",
                uid: c.headers["content-uid"] || "",
                skey,
                weappcode: c.headers["content-weappcode"] || "52",
                appcode: c.headers["content-appcode"] || "51",
                ua: c.headers["user-agent"] || "",
                miVersion: c.headers["x-mi-version"] || "",
                referer: c.headers.referer || ""
            };
            const phone = (parseJson(base64DecodeUtf8(skey.split(".")[1] || "")) || {}).PHONE || "";
            return { entry, label: phone ? maskPhone(phone) : "未识别账号" };
        }
    },
    {
        id: "t3", name: "T3打车", envName: "t3_data", storeKey: "t3_data", group: "T3打车",
        switchName: "t3_enable", phase: "both",
        match: /^https:\/\/passenger\.t3go\.cn\//i,
        ...jsonAccounts(["uuid", "mobile"], ["token", "refreshToken", "uuid"]),
        extract(c) {
            const validToken = (t) => {
                const s = String(t || "").trim();
                return s.length >= 8 && s.length <= 500 && /^[A-Za-z0-9._~+/=%:-]+$/.test(s) ? s : "";
            };
            //先定位这次凭证属于哪个已有账号：登录响应按 uuid/手机号，普通请求按凭证本身
            let entry = {};
            let dropNoIdentity = false;
            if (c.phase === "response") {
                if (!/(wpn\/checkLogin|login\/loginThirdMini)/.test(c.url)) return null;
                const j = parseJson(c.resBody || "");
                if (!j || j.success !== true) return null;
                const d = j.data || {};
                const uuid = d.uuid || "";
                const mobile = d.mobile || "";
                const token = validToken(d.token || d.accessToken || (d.data && d.data.token) || "");
                const old = c.oldList.find((e) => (uuid && e.uuid === uuid) || (mobile && e.mobile === mobile) || (token && e.token === token)) || {};
                entry = { ...old };
                const rt = d.refreshToken || d.refresh_token || (d.data && d.data.refreshToken) || "";
                if (rt) entry.refreshToken = rt;
                if (uuid) entry.uuid = uuid;
                if (mobile) entry.mobile = mobile;
                if (token && entry.token !== token) { entry.token = token; entry.updatedAt = Date.now(); }
                //身份确认后吸收之前普通请求攒下的无身份槽位，避免同一账号两份
                dropNoIdentity = !!(uuid || mobile);
            } else {
                let token = validToken(c.headers.token || "");
                if (!token) {
                    const m = c.url.match(/[?&](?:miniToken|token)=([^&#]+)/);
                    if (m) token = validToken(safeDecode(m[1]));
                }
                const old = (token && c.oldList.find((e) => e.token === token))
                    || c.oldList.find((e) => !this.identityOf(e))
                    || {};
                entry = { ...old };
                if (token && entry.token !== token) { entry.token = token; entry.updatedAt = Date.now(); }
                const gray = String(c.headers.grayversion || "").trim();
                if (gray) entry.grayVersion = gray;
                const loc = scanT3Location(c.reqBody);
                if (loc.cityCode) entry.cityCode = loc.cityCode;
                if (loc.lat !== undefined) entry.lat = loc.lat;
                if (loc.lng !== undefined) entry.lng = loc.lng;
            }
            if (!/^\d{6}$/.test(String(entry.cityCode || ""))) entry.cityCode = "110101";
            if (!isFinite(Number(entry.lat)) || Number(entry.lat) <= 3 || Number(entry.lat) >= 54) entry.lat = 39.9042;
            if (!isFinite(Number(entry.lng)) || Number(entry.lng) <= 73 || Number(entry.lng) >= 136) entry.lng = 116.4074;
            if (!entry.grayVersion) entry.grayVersion = "P_i_2.0.4";
            if (!entry.token && !entry.refreshToken) return null;
            const label = entry.mobile ? maskPhone(entry.mobile) : (entry.uuid ? "未识别账号" : "未识别账号");
            return {
                entry, label, dropNoIdentity,
                hint: this.identityOf(entry) ? "" : "还没识别出是哪个账号，凭证先存在无身份槽位，进一次登录/省钱中心页面会自动认领"
            };
        }
    },
    {
        id: "xmh", name: "飞鹤星妈会", envName: "xmh_data", storeKey: "xmh_data", group: "飞鹤星妈会",
        switchName: "xmh_enable", phase: "response",
        match: /^https:\/\/momclub\.feihe\.com\/capis\/c\/user\/memberInfo/i,
        ...jsonAccounts(["memberId", "mobile"], ["memberId", "mobile", "headers"]),
        parsePaste(value) {
            const entries = parseJsonAccounts(value, this.isEntry);
            return entries === null ? null : entries.map((e) => xmhCleanEntry(e));
        },
        serializePaste: (entries) => JSON.stringify(entries.map((e) => xmhCleanEntry(e))),
        extract(c) {
            const headers = xmhCleanHeaders(c.headers);
            const d = (parseJson(c.resBody) || {}).data || {};
            const memberId = String(d.memberId || "").trim();
            const mobile = String(d.mobile || "").trim();
            if (!memberId && !mobile) throw new Error("没解析到账号信息，请进入星妈会小程序首页后再试");
            const entry = {
                memberId,
                mobile,
                userName: cleanName(d.nickname),
                headers,
                points: d.points,
                gradeName: d.gradeName || "",
                updatedAt: Date.now()
            };
            const old = c.oldList.find((e) => (memberId && e.memberId === memberId) || (mobile && e.mobile === mobile)) || {};
            return { entry, label: entry.userName || maskPhone(mobile) || "未识别账号" };
        }
    },
    {
        id: "xxyx", name: "晓晓优选", envName: "xxyx_data", storeKey: "xxyx_data", group: "晓晓优选",
        switchName: "xxyx_enable", phase: "response",
        match: /^https:\/\/xxyx-client-api\.xiaoxiaoyouxuan\.com\/my/,
        ...jsonAccounts(["userId", "mobile"], ["token", "userId"]),
        extract(c) {
            const body = parseJson(c.resBody) || {};
            if (!body.data || !body.data.mobile) throw new Error("不在「我的」页面，这次没拿到凭证");
            if (!c.headers["xx-token"]) throw new Error("没拿到凭证，确认 MITM 已开启");
            const entry = {
                userId: body.data.identityId || "",
                token: c.headers["xx-token"],
                mobile: body.data.mobile || "",
                userName: "",
                ua: c.headers["user-agent"] || "",
                version: c.headers["xx-version"] || "",
                platform: c.headers["xx-platform"] || "",
                manufacture: c.headers["xx-device-manufacture"] || ""
            };
            //YYB 种子保全：抓取不冲掉自动登录的身份种子
            const old = c.oldList.find((e) => e.mobile === entry.mobile) || {};
            return { entry, label: maskPhone(entry.mobile) || "未识别账号" };
        }
    },
    {
        id: "xyhm", name: "西亚和美", envName: "xyhm_data", storeKey: "xyhm_data", group: "西亚和美",
        switchName: "xyhm_enable", phase: "response",
        match: /^https:\/\/vip\.bcjxh\.com\/api\/member\/card/,
        ...jsonAccounts(["mobile"], ["mobile", "sessionId"]),
        credentialOf: (e) => String((e && e.sessionId) || ""),
        extract(c) {
            const q = parseQueryDecoded(c.url.split("?")[1] || "");
            if (!q.session_id || !q.mobile) {
                throw new Error("没拿到完整凭证，请进入「我的/会员中心」页面后再试");
            }
            const member = (parseJson(c.resBody) || {}).data || {};
            const entry = {
                mobile: q.mobile,
                sessionId: q.session_id,
                sid: q.sid || "200000",
                appId: q.appId || "wx8a6138b04444d8fc",
                storeId: q.store_id || "",
                merchantId: q.merchant_id || "",
                platform: q.platform || "2",
                ua: c.headers["user-agent"] || "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.81(0x1800512c) NetType/WIFI Language/zh_CN",
                referer: c.headers.referer || "https://servicewechat.com/wx8a6138b04444d8fc/329/page-frame.html",
                merchantName: member.merchant_name || "",
                points: member.points,
                cash: member.cash,
                updatedAt: Date.now()
            };
            //YYB 种子保全：抓取不冲掉自动登录的身份种子
            const old = c.oldList.find((e) => e.mobile === entry.mobile) || {};
            for (const k of ["memberId"]) if (old[k]) entry[k] = old[k];
            return { entry, label: maskPhone(entry.mobile) };
        }
    },
    {
        id: "wmbwc", name: "歪麦", envName: "wmbwc_data", storeKey: "wmbwc_data", group: "歪麦",
        switchName: "wmbwc_enable", phase: "response",
        match: /^https:\/\/wmapp-api\.waimaimingtang\.com\/api\/api\/v2\/user\/api_user_info_one/,
        ...jsonAccounts(["openid", "userId", "mobile"], ["token", "openid", "userId"]),
        extract(c) {
            const token = c.headers.token || "";
            if (!token) throw new Error("请求里没带凭证，确认已登录且 MITM 生效");
            const reqBody = bodyObj(c.reqBody);
            const params = wmH5Decrypt(reqBody.json || "") || {};
            const resBody = bodyObj(c.resBody);
            const info = wmH5Decrypt(resBody.data || "") || {};
            const innerUid = `${info.uid || ""}`;
            const phone = `${info.phoneNumber || info.meituanAccount || ""}`;
            const openid = `${info.openid || ""}`;
            const uid = `${params.userId || ""}`;
            if (!openid && !uid && !phone) throw new Error("响应里没解析到账号标识，请重进「我的」页面");
            const old = c.oldList.find((e) =>
                (openid && `${e.openid || ""}` === openid)
                || (uid && `${e.userId || ""}` === uid)
                || (phone && `${e.mobile || ""}` === phone)
                || e.token === token) || null;
            const entry = old ? { ...old } : {};
            entry.token = token;
            if (openid) entry.openid = openid;
            if (innerUid) entry.innerUid = innerUid;
            if (phone) entry.mobile = phone;
            entry.city = params.city || (old && old.city) || "信阳市";
            if (params.userId) entry.userId = `${params.userId}`;
            if (c.headers["city-code"]) entry.cityCode = `${c.headers["city-code"]}`;
            entry.deviceId = c.headers["x-ios-device-id"] || c.headers["x-device-id"] || (old && old.deviceId) || wmUuid();
            entry.ua = c.headers["user-agent"] || c.headers["x-user-agent"] || (old && old.ua) || "";
            entry.appversion = c.headers.appversion || (old && old.appversion) || "";
            entry.appchannel = c.headers.appchannel || (old && old.appchannel) || "";
            entry.system = c.headers.system || (old && old.system) || "";
            entry.deviceType = c.headers["x-device-type"] || c.headers.system || (old && old.deviceType) || "";
            entry.apiversion = c.headers.apiversion || (old && old.apiversion) || "";
            if (info.nickName) entry.userName = `${info.nickName}`.trim();
            if (info.vipEndDate) entry.vipEnd = `${info.vipEndDate}`;
            if (info.vipType) entry.vipType = `${info.vipType}`;
            if (info.level !== undefined && info.level !== null) entry.level = `${info.level}`;
            //账号设置模板：抓取时自动补齐空键，同步到薅不停后直接改值即可；空值运行时沿用全局，已填的值保留
            entry.params = {
                withdraw_enable: "", withdraw_min: "", withdraw_way: "",
                pay_pwd: "", grain_enable: "", grain_min: "",
                ...(entry.params && typeof entry.params === "object" && !Array.isArray(entry.params) ? entry.params : {})
            };
            return { entry, label: phone ? maskPhone(phone) : "未识别账号" };
        }
    },
    {
        //抓取点参考 @MaYIHEI paperclip 的 tuhu.js；小程序现走 cl/mkt/shop 网关，凭证在 Authorization 头，
        //种子对象（YYB 双逻辑，）；身份认 mobile/userId，blackbox 头顺带同步
        id: "tuhu", name: "途虎养车", envName: "TUHU_TOKEN", storeKey: "tuhu_token", group: "途虎养车",
        switchName: "tuhu_enable", phase: "request",
        match: /^https:\/\/((cl|mkt|shop)-gateway\.tuhu\.cn\/|api\.tuhu\.cn\/User\/(GetMemberSignInInfoAsync|GetRightsList|GetUserCurrentAndNextGradeInfo))/i,
        isEntry: (o) => !!(o && o.token),
        identityOf: (e) => String((e && (e.mobile || e.identity || e.userId)) || ""),
        credentialOf: (e) => String((e && e.token) || ""),
        normalizeLocal(old) {
            //旧本机格式是凭证字符串数组；种子对象原样保留
            return normalizeAccounts(old, this.isEntry).map((e) =>
                typeof e === "string" ? annotateIdentity(this, { token: e }) : annotateIdentity(this, e));
        },
        parsePaste(value) {
            const text = String(value || "").trim();
            if (!text) return [];
            const parsed = parseJson(text);
            if (!Array.isArray(parsed)) return null;
            const entries = [];
            for (const item of parsed) {
                if (typeof item === "string") {
                    if (item) entries.push(annotateIdentity(this, { token: item }));
                    continue;
                }
                if (!item || typeof item !== "object") return null;
                const entry = { token: String(item.token || "").trim() };
                for (const f of ["mobile", "userId", "identity"]) {
                    if (item[f] !== undefined && item[f] !== "") entry[f] = String(item[f]).trim();
                }
                entries.push(annotateIdentity(this, entry));
            }
            return entries;
        },
        serializePaste(entries) {
            //带身份的条目用对象保全（mobile/userId 一并带上）；纯抓取保持旧字符串数组格式
            return JSON.stringify(entries.map((e) => {
                if (!e.mobile && !e.userId && !e.identity) return e.token;
                const entry = { token: e.token || "" };
                if (e.mobile) entry.mobile = e.mobile;
                if (e.userId) entry.userId = e.userId;
                if (e.identity) entry.identity = e.identity;
                return entry;
            }));
        },
        async extract(c) {
            const token = String(c.headers.authorization || "").trim();
            //网关上匿名请求也多：只认长凭证形态（可带 Bearer 前缀），短值/带空格的一律静默跳过防误抓
            if (!/^(Bearer\s+)?[A-Za-z0-9._~+\/-]{32,}={0,2}$/.test(token)) return null;
            const blackbox = String(c.headers.blackbox || "").trim();
            const extraExtras = /^[A-Za-z0-9._-]{10,128}$/.test(blackbox)
                ? [{ envName: "TUHU_BLACKBOX", group: "途虎养车", value: blackbox, storeKey: "tuhu_blackbox" }]
                : [];
            //同凭证已识别过身份就不用再查；新凭证本地认不出手机号时进无身份槽位，粘贴时靠薅不停种子合并认账号
            const known = c.oldList.find((e) => e.token === token && this.identityOf(e))
                || annotateIdentity(this, { token });
            let mobile = known.mobile || (known.identity && /^1\d{10}$/.test(known.identity) ? known.identity : "");
                        const entry = { token, mobile, identity: mobile };
            return {
                entry, extraExtras,
                label: mobile ? maskPhone(mobile) : "未识别账号",
                hint: mobile ? "" : "这次没识别出是哪个账号，凭证先存在无身份槽位；刚切换账号的话可能会覆盖槽位里的上一个"
            };
        }
    },
    {
        //抓取点参考 @MaYIHEI paperclip 的 haidilao.js；薅不停 hdl_data JSON 种子条目带
        //不消费 code，失效凭种子现取 token），抓取保全种子不冲掉，兼容裸 token @ 分隔
        id: "haidilao", name: "海底捞", envName: "hdl_data", storeKey: "hdl_ck_data", group: "海底捞",
        switchName: "haidilao_enable", phase: "both",
        match: /^https:\/\/superapp-public\.kiwa-tech\.com\/(activity\/wxapp\/signin\/(query|querySite|querySwitch|queryFragment|signin)|api\/gateway\/login\/center\/login\/wechatLogin)/i,
        isEntry: (o) => !!(o && (o.token || o.openId)),
        identityOf: (e) => String((e && (e.mobile || e.memberId || e.identity || e.openId)) || ""),
        credentialOf: (e) => String((e && e.token) || ""),
        normalizeLocal(old) {
            //旧本机格式 {tokens:[凭证串]}
            const tokens = old && Array.isArray(old.tokens) ? old.tokens : null;
            const list = tokens ? tokens.map((token) => ({ token })) : normalizeAccounts(old, this.isEntry);
            return list.map((e) => annotateIdentity(this, typeof e === "string" ? { token: e } : e));
        },
        parsePaste(value) {
            const text = String(value || "").trim();
            if (!text) return [];
            const parsed = parseJson(text);
            if (Array.isArray(parsed)) {
                return parsed.map((e) => annotateIdentity(this,
                    typeof e === "string" ? { token: e } : (e && typeof e === "object" ? e : { token: "" })))
                    .filter((e) => this.isEntry(e));
            }
            return splitPasteSegments(value, "@").map((token) => annotateIdentity(this, { token }));
        },
        serializePaste(entries) {
            const seeded = entries.some((e) => e.openId || e.unionId || e.mobile || e.memberId);
            if (!seeded) return entries.map((e) => e.token).join("@");
            return JSON.stringify(entries.map((e) => {
                const out = { token: e.token || "" };
                for (const f of ["mobile", "memberId", "openId", "unionId"]) if (e[f]) out[f] = e[f];
                return out;
            }));
        },
        async extract(c) {
            //登录响应：请求体带 openId/uid 种子，响应带 token/mobile/memberId，一次抓齐
            if (/wechatLogin/i.test(c.url)) {
                if (c.phase !== "response") return null;
                const req = parseJson(c.reqBody || "") || {};
                const res = parseJson(c.resBody || "") || {};
                const data = res.data || {};
                const openId = String(req.openId || "").trim();
                const unionId = String(req.uid || "").trim();
                const token = String(data.token || "").trim();
                if (!openId || !unionId || !token) return null;
                const mobile = /^1\d{10}$/.test(data.mobile || "") ? data.mobile : "";
                const memberId = String(data.id || "").trim();
                const old = c.oldList.find((e) => (mobile && e.mobile === mobile) || (memberId && e.memberId === memberId) || e.openId === openId) || {};
                const entry = { token, mobile, memberId, openId, unionId, identity: mobile || memberId };
                return { entry, label: mobile ? maskPhone(mobile) : "未识别账号" };
            }
            if (c.phase !== "request") return null;
            const token = String(c.headers["_haidilao_app_token"] || "").trim();
            if (!token) return null;
            const known = c.oldList.find((e) => e.token === token && this.identityOf(e))
                || annotateIdentity(this, { token });
            let identity = this.identityOf(known);
            let mobile = known.mobile || "";
            let memberId = known.memberId || "";
            const entry = { token, identity, mobile, memberId };
            return {
                entry,
                label: mobile ? maskPhone(mobile) : (identity ? "未识别账号" : "未识别账号"),
                hint: identity ? "" : "这次没识别出是哪个账号，凭证先存在无身份槽位；刚切换账号的话可能会覆盖槽位里的上一个"
            };
        }
    },
    {
        //抓取点参考 @yang7758258 ohhh_QL-Script 的 hellobike_welfare.js：小程序请求头带 32 位十六进制凭证，
        //报文里也有同名字段，无服务端签名。薅不停 HELLOBIKE_ACCOUNT 多账号 &/换行分隔，或 JSON 集合
        //身份认 mobile/userNewId 优先，凭证轮换不拆成两个账号；识别不到才退凭证本身去重
        id: "hellobike", name: "哈啰出行", envName: "HELLOBIKE_ACCOUNT", storeKey: "hellobike_data", group: "哈啰出行",
        switchName: "hellobike_enable", phase: "request",
        match: /^https:\/\/api\.hellobike\.com\//i,
        isEntry: (o) => !!(o && o.token),
        identityOf: (e) => String((e && (e.mobile || e.userNewId || e.token)) || ""),
        credentialOf: (e) => String((e && e.token) || ""),
        parsePaste(value) {
            const text = String(value || "").trim();
            if (!text) return [];
            if (text.startsWith("[") || text.startsWith("{")) {
                const parsed = parseJson(text);
                if (parsed === null) return null;
                const list = normalizeAccounts(parsed, this.isEntry);
                const entries = list.map((e) => {
                    if (typeof e === "string") return { token: e.trim() };
                    const entry = { token: String(e.token || "").trim() };
                    for (const f of ["mobile", "userNewId", "alias", "cityCode", "adCode", "userGuid"]) {
                        if (e[f] !== undefined && e[f] !== "") entry[f] = String(e[f]).trim();
                    }
                    if (e.ticketExpire) entry.ticketExpire = e.ticketExpire;
                    return entry;
                });
                //有凭证必须是抓取形态，否则值形态不对，跳过不抓
                const ok = entries.every((e) => /^[0-9a-fA-F]{32}$/.test(e.token) || (false));
                return ok ? entries : null;
            }
            const entries = splitPasteSegments(text, /[&\r\n]+/).map((token) => ({ token }));
            //段不是凭证形态说明值形态不对，跳过不抓
            return entries.every((e) => /^[0-9a-fA-F]{32}$/.test(e.token)) ? entries : null;
        },
        serializePaste(entries) {
            //带种子/身份字段的条目用 JSON 集合保全；纯凭证保持旧 & 分隔格式
            const seeded = entries.some((e) => e.mobile || e.userNewId || e.alias
                || e.cityCode || e.adCode || e.userGuid || e.ticketExpire);
            if (!seeded) return entries.map((e) => e.token).join("&");
            return JSON.stringify(entries.map((e) => {
                const entry = { token: e.token || "" };
                for (const f of ["mobile", "userNewId", "alias", "cityCode", "adCode", "userGuid"]) {
                    if (e[f]) entry[f] = e[f];
                }
                if (e.ticketExpire) entry.ticketExpire = e.ticketExpire;
                return entry;
            }));
        },
        async extract(c) {
            let token = String(c.headers.token || "").trim();
            if (!/^[0-9a-fA-F]{32}$/.test(token)) {
                const body = asObject(decodeBody(c.reqBody));
                token = String(body.token || parseQueryDecoded(String(c.reqBody || "")).token || "").trim();
            }
            //匿名/未登录请求没有凭证或形态不对，静默跳过防误抓
            if (!/^[0-9a-fA-F]{32}$/.test(token)) return null;
            //同凭证已识别过身份就带上；新凭证本地认不出时按凭证本身存，粘贴时靠薅不停种子合并
            const known = c.oldList.find((e) => e.token === token && (e.mobile || e.userNewId)) || {};
            let mobile = known.mobile || "";
            let userNewId = known.userNewId || "";
            const entry = { token };
            if (mobile) entry.mobile = mobile;
            if (userNewId) entry.userNewId = userNewId;
            return {
                entry,
                label: mobile ? maskPhone(mobile) : "未识别账号",
                hint: mobile ? "" : "这次没识别出是哪个账号，凭证先按凭证本身存；刚切换账号的话可能会和已有账号并存"
            };
        }
    },
    {
        //欧普照明微信小程序请求头带 Access-Token（JWT，30天），薅不停 OPPLE_TOKEN JSON 种子带
        //身份认 JWT 里的 memberId/mobile（稳定），token 轮换不拆账号。抓取点参考 @yang7758258 opple_daily.py
        id: "opple", name: "欧普照明", envName: "OPPLE_TOKEN", storeKey: "opple_data", group: "欧普照明",
        switchName: "opple_enable", phase: "request",
        match: /^https:\/\/kfscrm\.opple\.com\/opple\/scrm\//i,
        isEntry: (o) => !!(o && o.token),
        //身份键统一手机号：旧格式条目从凭证里解手机号，与新格式种子同键，轮换不拆账号
        identityOf: (e) => String((e && (e.mobile || oppleJwtPayload(e.token).mobile || e.memberId || e.identity)) || ""),
        credentialOf: (e) => String((e && e.token) || ""),
        parsePaste(value) {
            const text = String(value || "").trim();
            if (!text) return [];
            const parsed = parseJson(text);
            if (Array.isArray(parsed)) {
                return parsed.map((e) => typeof e === "string" ? { token: e, identity: oppleIdentity(e) } : e)
                    .filter((e) => e && this.isEntry(e))
                    .map((e) => ({ ...e, identity: e.identity || oppleIdentity(e.token || "") }));
            }
            const entries = [];
            for (const seg of splitPasteSegments(value, /[&\r\n]+/)) {
                const token = seg.split("#")[0].trim().replace(/^bearer\s+/i, "");
                if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
                entries.push({ token, identity: oppleIdentity(token) });
            }
            return entries;
        },
        serializePaste(entries) {
            const seeded = entries.some((e) => e.mobile || e.memberId);
            if (!seeded) return entries.map((e) => e.token).join("\n");
            return JSON.stringify(entries.map((e) => {
                const out = { token: e.token || "" };
                for (const f of ["mobile", "memberId"]) if (e[f]) out[f] = e[f];
                return out;
            }));
        },
        extract(c) {
            const token = String(c.headers["access-token"] || "").trim().replace(/^bearer\s+/i, "");
            if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
            const payload = oppleJwtPayload(token);
            const identity = oppleIdentity(token);
            const old = c.oldList.find((e) => this.identityOf(e) === identity && identity) || {};
            const entry = { token, identity, mobile: payload.mobile || "", memberId: payload.memberId ? String(payload.memberId) : "" };
            return {
                entry,
                label: payload.mobile ? maskPhone(payload.mobile) : (identity ? "未识别账号" : "未识别账号"),
                hint: identity ? "" : "这次没识别出是哪个账号，凭证先存在无身份槽位；刚切换账号的话可能会覆盖槽位里的上一个"
            };
        }
    },
    {
        //龙湖天街：32 位 token（30 天滑动续期，脚本自动续期+签发顶象指纹+双入口签到），
        //打开龙湖天街小程序会员页，任意 gw2c 请求头 X-LF-UserToken/lmToken/token 即抓，不用找签到入口。
        //2026-12-28 抓包 158 实证两步 code 登录；抓取保全种子字段不冲掉，
        //tokenless 纯种子放行；账号 2 未实证，固定主账号单槽、重抓覆盖）。
        //抓取方案参考 @yang7758258 ohhh_QL-Script longhu_signin.js（token 续期/指纹签发）
        id: "lhtj", name: "龙湖天街", envName: "LHTJ_DATA", storeKey: "lhtj_data", group: "龙湖天街",
        switchName: "lhtj_enable", phase: "request",
        match: /^https:\/\/gw2c-hw-open\.longfor\.com\//i,
        isEntry: (o) => !!(o && (/^[0-9a-f]{32}$/i.test(String(o.token || "")) )),
        identityOf: () => "lhtj-main",
        credentialOf: (e) => String((e && e.token) || ""),
        pasteEntries: (list) => list.slice(0, 1),
        parsePaste(value) {
            const text = String(value || "").trim();
            if (!text) return [];
            if (/^[0-9a-f]{32}$/i.test(text)) return [{ token: text }];
            const parsed = parseJson(text);
            const obj = Array.isArray(parsed) ? parsed[0] : parsed;
            if (!obj || typeof obj !== "object") return null;
            const entry = {
                token: String(obj.token || obj.usertoken || obj["x-lf-usertoken"] || ""),
                mobile: String(obj.mobile || ""),
                lmid: String(obj.lmid || "")
            };
            if (entry.token && !/^[0-9a-f]{32}$/i.test(entry.token)) entry.token = "";
            for (const f of ["mobile", "lmid"]) if (!entry[f]) delete entry[f];
            return [entry];
        },
        serializePaste(entries) {
            const e = entries[0] || {};
            const out = { token: e.token || "" };
            for (const f of ["mobile", "lmid"]) if (e[f]) out[f] = e[f];
            return JSON.stringify(out);
        },
        extract(c) {
            const token = String(c.headers["x-lf-usertoken"] || c.headers.lmtoken || c.headers.token || "").trim();
            if (!/^[0-9a-f]{32}$/i.test(token)) return null;
            const old = (c.oldList && c.oldList[0]) || {};
            const entry = { token };
            for (const f of ["mobile", "lmid"]) if (old[f]) entry[f] = old[f];
            return { entry, label: entry.mobile ? maskPhone(entry.mobile) : "主账号" };
        }
    },
    {
        //拼多多单账号、单对象格式（与打卡/果园脚本 pdd_data 同形）：只认百亿补贴与果园接口，
        //日常刷拼多多不触发；薅不停种子靠 capturedAt 与薅不停缓存裁决新旧
        id: "pdd", name: "拼多多", envName: "pdd_data", storeKey: "pdd_data", group: "拼多多",
        switchName: "pdd_enable", phase: "request",
        match: /^https:\/\/(m\.pinduoduo\.net\/proxy\/api\/api\/brand-(burberry|sega)\/|mobile\.yangkeduo\.com\/(garden|proxy\/api\/api\/manor))/i,
        isEntry: (o) => !!(o && o.token && o.uid),
        identityOf: (e) => (e && e.uid ? String(e.uid) : ""),
        credentialOf: (e) => String((e && e.token) || ""),
        pasteEntries: (list) => list.slice(0, 1),
        normalizeLocal(old) {
            if (Array.isArray(old)) return old.filter((e) => e && e.token);
            return old && typeof old === "object" && old.token ? [old] : [];
        },
        serializeLocal: (list) => JSON.stringify(Object.assign({}, list[0] || {}, { updatedAt: undefined })),
        //上传清理：薅不停旧段合并时一并洗到白名单（capturedAt/renewedAt 种子裁决字段保留）
        parsePaste(value) {
            const text = String(value || "").trim();
            if (!text) return [];
            const parsed = parseJson(text);
            const obj = Array.isArray(parsed) ? parsed[0] : parsed;
            if (!obj || typeof obj !== "object" || !obj.token || !obj.uid) return null;
            return [pddCleanEntry(obj)];
        },
        serializePaste: (entries) => JSON.stringify(pddCleanEntry(entries[0] || {})),
        extract(c) {
            const old = (c.oldList && c.oldList[0]) || {};
            const jar = parseCookieJar(c.headers.cookie || "");
            const token = String(c.headers.accesstoken || jar.PDDAccessToken || "").trim();
            const query = parseQueryRaw(c.url);
            const uid = String(query.pdduid && query.pdduid !== "0" ? query.pdduid : (jar.pdd_user_id && jar.pdd_user_id !== "0" ? jar.pdd_user_id : (old.uid || ""))).trim();
            if (!token || !uid) return null;
            const entry = Object.assign({}, old, {
                token,
                uid,
                cookies: Object.assign({}, old.cookies || {}, jar, { PDDAccessToken: token, pdd_user_id: uid })
            });
            const uin = jar.pdd_user_uin || old.uin || "";
            if (uin) {
                entry.uin = uin;
                entry.cookies.pdd_user_uin = uin;
            }
            const antiToken = String(c.headers["anti-token"] || "").trim();
            if (antiToken.length >= 20) entry.antiToken = antiToken;
            const etag = String(c.headers.etag || jar.ETag || jar.etag || "").trim();
            if (etag) entry.etag = etag;
            const ua = String(c.headers["user-agent"] || "").trim();
            if (/iPhone|iPad|Android/i.test(ua)) entry.ua = ua;
            const referer = String(c.headers.referer || "").trim();
            if (/xbrand_points_landing|tandy_vase/i.test(referer)) entry.pageUrl = referer;
            const encrypt = parseQueryDecoded(c.url.split("?")[1] || "").encrypt_access_from ||
                parseQueryDecoded(referer.split("?")[1] || "").encrypt_access_from || "";
            if (encrypt) entry.lightEncrypt = encrypt;
            if (/brand_activity_subsidy\.html/i.test(c.url) && /[?&]home_rec_goods=/i.test(c.url)) entry.bsPageUrl = c.url;
            //凭证换了才算新抓取：更新抓取时间并清续期标记，薅不停以此种子覆盖旧缓存并重新续期；
            //同一凭证重复抓取不更新时间，避免每次进打卡页都重复同步通知
            if (token !== old.token || !old.capturedAt) {
                entry.capturedAt = Date.now();
                delete entry.renewedAt;
            }
            delete entry.updatedAt;
            //上传清理：抓取合并出的 cookies/条目只留白名单
            return { entry: pddCleanEntry(entry), label: "未识别账号" };
        }
    },
    {
        //朴朴超市签到：薅不停自动取凭证为主、抓取保留兜底；只抓退出重新登录小程序时的
        //登录响应（免登打开不走登录，不追其他页面），薅不停值每账号一条 JSON、& 分隔，
        //按稳定 user_id 合并，同一账号重复抓取只更新不拆两条
        id: "pupu", name: "朴朴超市", envName: "PUPU_TOKEN", storeKey: "pupu_data", group: "朴朴超市",
        switchName: "pupu_enable", phase: "response",
        match: /^https:\/\/cauth\.pupuapi\.com\/clientauth\/user\/society\/miniapp\/silent_login/,
        isEntry: (o) => !!(o && o.token && o.user_id !== undefined && o.user_id !== null && String(o.user_id).trim()),
        identityOf: (e) => String((e && e.user_id) || "").trim(),
        credentialOf: (e) => String((e && e.token) || ""),
        parsePaste(value) {
            const text = String(value || "").trim();
            if (!text) return [];
            const entries = [];
            for (const part of text.split(/[&\r\n]+/).map((v) => v.trim()).filter(Boolean)) {
                const obj = parseJson(part);
                if (!obj || typeof obj !== "object" || Array.isArray(obj) || !this.isEntry(obj)) return null;
                entries.push({
                    token: String(obj.token),
                    user_id: obj.user_id,
                    suid: String(obj.suid || ""),
                    open_id: String(obj.open_id || ""),
                    refresh_token: String(obj.refresh_token || "")
                });
            }
            return entries;
        },
        serializePaste(entries) {
            return entries.map((e) => JSON.stringify({
                token: String(e.token || ""),
                user_id: e.user_id,
                suid: String(e.suid || ""),
                open_id: String(e.open_id || ""),
                refresh_token: String(e.refresh_token || "")
            })).join("&");
        },
        extract(c) {
            const data = ((decodeBody(c.resBody) || {}).data) || {};
            const token = String(data.token || data.access_token || "").trim();
            const userId = data.user_id;
            if (!token || userId === undefined || userId === null || !String(userId).trim()) return null;
            const old = c.oldList.find((e) => String(e.user_id) === String(userId)) || {};
            const entry = {
                token,
                user_id: userId,
                suid: String(data.suid || old.suid || ""),
                open_id: String(data.open_id || old.open_id || ""),
                refresh_token: String(data.refresh_token || old.refresh_token || "")
            };
            return { entry, label: String(data.nick_name || "").trim() || "未识别账号" };
        }
    },

];

function oppleJwtPayload(token) {
    try { return JSON.parse(base64DecodeUtf8(String(token || "").split(".")[1] || "")) || {}; }
    catch (e) { return {}; }
}
function oppleIdentity(token) {
    const p = oppleJwtPayload(token);
    return String(p.mobile || p.memberId || "");
}

//豆包稳定账号标识只有 flow_cur_user_sec_id；uid_tt/sessionid 每次登录都轮换，绝不能当身份。
//身份键带 sec: 前缀，与旧版存进本机的 uid_tt 身份区分开，旧记录靠 cookie 里的
//flow_cur_user_sec_id 重新认领，不会因为旧 identity 字段残留被当成另一个账号。
function doubaoSecId(jar) {
    return String((jar && jar.flow_cur_user_sec_id) || "").trim();
}
function doubaoIdentity(jar) {
    const secId = doubaoSecId(jar);
    return secId ? `sec:${secId}` : "";
}
function doubaoIdentityOf(entry) {
    const fromCookie = doubaoIdentity(parseCookieJar(entry && entry.cookie));
    if (fromCookie) return fromCookie;
    //cookie 里没有稳定标识时，只认新版自己写的 sec: 身份（单账号认领合并靠它），旧 uid 身份一律不认
    const saved = String((entry && entry.identity) || "");
    return saved.startsWith("sec:") ? saved : "";
}
//同身份重复条目折叠成一条：保留靠后（较新抓到）的一份，位置留在第一次出现处；
//无身份条目不互相折叠（可能是不同账号，保留等认领），也不丢弃
function foldDoubaoAccounts(list) {
    const out = [];
    const seen = new Map();
    for (const entry of Array.isArray(list) ? list : []) {
        const identity = doubaoIdentityOf(entry);
        const normalized = { ...entry, identity };
        delete normalized.uid;
        if (identity && seen.has(identity)) {
            out[seen.get(identity)] = normalized;
            continue;
        }
        if (identity) seen.set(identity, out.length);
        out.push(normalized);
    }
    return out;
}

//豆包登录信息整串规范化：只留登录核心字段白名单（会话/身份/风控指纹），
//主题、状态、LARK_SUITE_ACCESS_TOKEN 等与签到无关的大字段复制时丢弃；
//身份键 flow_cur_user_sec_id 在白名单内（绝不用 uid_tt 当身份）；
const DOUBAO_COOKIE_FIELDS = new Set([
    "sessionid", "sessionid_ss", "sid_tt", "uid_tt", "uid_tt_ss",
    "flow_cur_user_sec_id", "passport_csrf_token", "passport_csrf_token_default",
    "ttwid", "odin_tt", "s_v_web_id", "sid_guard", "multi_sids", "x-tt-multi-sids"
]);
function doubaoCookieString(jar) {
    return Object.keys(jar || {})
        .filter((k) => jar[k] !== "" && DOUBAO_COOKIE_FIELDS.has(k) && !/[&\r\n]/.test(String(jar[k])))
        .sort()
        .map((k) => `${k}=${jar[k]}`)
        .join("; ");
}

//途虎身份解析：只读用户信息接口取手机号；失败返回空串走无身份槽位，不阻塞抓取

//哈啰身份解析：只读账号信息接口取 mobilePhone/userNewId；失败返回空走凭证去重，不阻塞抓取

//海底捞身份解析：只读会员信息接口，深度找 memberId/mobile/phone/openId 任一稳定标识；
//失败返回空走无身份槽位。接口路径按签到同域推定，未实测，汇报里标注

/* ------------------------------ 服务专用小工具 ------------------------------ */

//T3 定位参数扫描（复用 t3.js）
function scanT3Location(body) {
    const out = {};
    if (!body) return out;
    let data = parseJson(String(body));
    if (!data && String(body).indexOf("=") > 0) data = parseQueryDecoded(String(body));
    const pick = (obj, depth) => {
        if (!obj || typeof obj !== "object" || depth > 3) return;
        for (const k of Object.keys(obj)) {
            const v = obj[k];
            if (v && typeof v === "object") { pick(v, depth + 1); continue; }
            const lk = k.toLowerCase();
            if (out.cityCode === undefined && (lk === "citycode" || lk === "areacode" || lk === "adcode") && /^\d{6}$/.test(String(v))) out.cityCode = String(v);
            if (out.lat === undefined && (lk === "lat" || lk === "latitude")) {
                const n = Number(v);
                if (isFinite(n) && n > 3 && n < 54) out.lat = n;
            }
            if (out.lng === undefined && (lk === "lng" || lk === "longitude")) {
                const n = Number(v);
                if (isFinite(n) && n > 73 && n < 136) out.lng = n;
            }
        }
    };
    if (data && typeof data === "object") pick(data, 0);
    return out;
}

//WeTalk 请求参数：查询串优先，其次请求体（复用 wt.js）
function captureWtParams(c) {
    if (c.url.indexOf("?") >= 0) return parseQueryRaw(c.url);
    const body = typeof c.reqBody === "string" ? c.reqBody.trim() : "";
    if (body.startsWith("{")) return parseJson(body) || {};
    return parseQueryRaw(`?${body}`);
}

function maskEmail(email) {
    const text = String(email || "");
    const at = text.indexOf("@");
    if (at <= 0) return text;
    const name = text.slice(0, at);
    return name.length <= 2 ? `${name.slice(0, 1)}***${text.slice(at)}` : `${name.slice(0, 2)}***${text.slice(at)}`;
}

//歪麦响应体可能是明文或编码包裹（复用 wmck.js）
function bodyObj(raw) {
    const text = `${raw ?? ""}`.trim();
    if (!text) return {};
    const direct = parseJson(text);
    if (direct) return direct;
    try {
        const bin = atob(text);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return parseJson(new TextDecoder().decode(bytes)) || {};
    } catch (e) { return {}; }
}

function wmUuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
        const r = Math.random() * 16 | 0;
        return (ch === "x" ? r : (r & 3 | 8)).toString(16).toUpperCase();
    });
}

/* ------------------------------ WeTalk 账号标识（复用 wt.js） ------------------------------ */

function MD5(string) {
    function RotateLeft(lValue, iShiftBits) { return (lValue << iShiftBits) | (lValue >>> (32 - iShiftBits)); }
    function AddUnsigned(lX, lY) {
        const lX4 = lX & 0x40000000, lY4 = lY & 0x40000000, lX8 = lX & 0x80000000, lY8 = lY & 0x80000000;
        const lResult = (lX & 0x3FFFFFFF) + (lY & 0x3FFFFFFF);
        if (lX4 & lY4) return lResult ^ 0x80000000 ^ lX8 ^ lY8;
        if (lX4 | lY4) return (lResult & 0x40000000) ? (lResult ^ 0xC0000000 ^ lX8 ^ lY8) : (lResult ^ 0x40000000 ^ lX8 ^ lY8);
        return lResult ^ lX8 ^ lY8;
    }
    function F(x, y, z) { return (x & y) | ((~x) & z); }
    function G(x, y, z) { return (x & z) | (y & (~z)); }
    function H(x, y, z) { return x ^ y ^ z; }
    function I(x, y, z) { return y ^ (x | (~z)); }
    function FF(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(F(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
    function GG(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(G(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
    function HH(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(H(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
    function II(a, b, c, d, x, s, ac) { a = AddUnsigned(a, AddUnsigned(AddUnsigned(I(b, c, d), x), ac)); return AddUnsigned(RotateLeft(a, s), b); }
    function ConvertToWordArray(str) {
        const lMessageLength = str.length;
        const lNumberOfWords_temp1 = lMessageLength + 8;
        const lNumberOfWords_temp2 = (lNumberOfWords_temp1 - (lNumberOfWords_temp1 % 64)) / 64;
        const lNumberOfWords = (lNumberOfWords_temp2 + 1) * 16;
        const lWordArray = Array(lNumberOfWords - 1).fill(0);
        let lBytePosition = 0, lByteCount = 0;
        while (lByteCount < lMessageLength) {
            const lWordCount = (lByteCount - (lByteCount % 4)) / 4;
            lBytePosition = (lByteCount % 4) * 8;
            lWordArray[lWordCount] |= str.charCodeAt(lByteCount) << lBytePosition;
            lByteCount++;
        }
        const lWordCount = (lByteCount - (lByteCount % 4)) / 4;
        lBytePosition = (lByteCount % 4) * 8;
        lWordArray[lWordCount] |= 0x80 << lBytePosition;
        lWordArray[lNumberOfWords - 2] = lMessageLength << 3;
        lWordArray[lNumberOfWords - 1] = lMessageLength >>> 29;
        return lWordArray;
    }
    function WordToHex(lValue) {
        let WordToHexValue = '';
        for (let lCount = 0; lCount <= 3; lCount++) {
            const lByte = (lValue >>> (lCount * 8)) & 255;
            const WordToHexValue_temp = '0' + lByte.toString(16);
            WordToHexValue += WordToHexValue_temp.substr(WordToHexValue_temp.length - 2, 2);
        }
        return WordToHexValue;
    }
    const x = ConvertToWordArray(string);
    let a = 0x67452301, b = 0xEFCDAB89, c = 0x98BADCFE, d = 0x10325476;
    const S11 = 7, S12 = 12, S13 = 17, S14 = 22, S21 = 5, S22 = 9, S23 = 14, S24 = 20;
    const S31 = 4, S32 = 11, S33 = 16, S34 = 23, S41 = 6, S42 = 10, S43 = 15, S44 = 21;
    for (let k = 0; k < x.length; k += 16) {
        const AA = a, BB = b, CC = c, DD = d;
        a = FF(a,b,c,d,x[k+0],S11,0xD76AA478); d = FF(d,a,b,c,x[k+1],S12,0xE8C7B756); c = FF(c,d,a,b,x[k+2],S13,0x242070DB); b = FF(b,c,d,a,x[k+3],S14,0xC1BDCEEE);
        a = FF(a,b,c,d,x[k+4],S11,0xF57C0FAF); d = FF(d,a,b,c,x[k+5],S12,0x4787C62A); c = FF(c,d,a,b,x[k+6],S13,0xA8304613); b = FF(b,c,d,a,x[k+7],S14,0xFD469501);
        a = FF(a,b,c,d,x[k+8],S11,0x698098D8); d = FF(d,a,b,c,x[k+9],S12,0x8B44F7AF); c = FF(c,d,a,b,x[k+10],S13,0xFFFF5BB1); b = FF(b,c,d,a,x[k+11],S14,0x895CD7BE);
        a = FF(a,b,c,d,x[k+12],S11,0x6B901122); d = FF(d,a,b,c,x[k+13],S12,0xFD987193); c = FF(c,d,a,b,x[k+14],S13,0xA679438E); b = FF(b,c,d,a,x[k+15],S14,0x49B40821);
        a = GG(a,b,c,d,x[k+1],S21,0xF61E2562); d = GG(d,a,b,c,x[k+6],S22,0xC040B340); c = GG(c,d,a,b,x[k+11],S23,0x265E5A51); b = GG(b,c,d,a,x[k+0],S24,0xE9B6C7AA);
        a = GG(a,b,c,d,x[k+5],S21,0xD62F105D); d = GG(d,a,b,c,x[k+10],S22,0x02441453); c = GG(c,d,a,b,x[k+15],S23,0xD8A1E681); b = GG(b,c,d,a,x[k+4],S24,0xE7D3FBC8);
        a = GG(a,b,c,d,x[k+9],S21,0x21E1CDE6); d = GG(d,a,b,c,x[k+14],S22,0xC33707D6); c = GG(c,d,a,b,x[k+3],S23,0xF4D50D87); b = GG(b,c,d,a,x[k+8],S24,0x455A14ED);
        a = GG(a,b,c,d,x[k+13],S21,0xA9E3E905); d = GG(d,a,b,c,x[k+2],S22,0xFCEFA3F8); c = GG(c,d,a,b,x[k+7],S23,0x676F02D9); b = GG(b,c,d,a,x[k+12],S24,0x8D2A4C8A);
        a = HH(a,b,c,d,x[k+5],S31,0xFFFA3942); d = HH(d,a,b,c,x[k+8],S32,0x8771F681); c = HH(c,d,a,b,x[k+11],S33,0x6D9D6122); b = HH(b,c,d,a,x[k+14],S34,0xFDE5380C);
        a = HH(a,b,c,d,x[k+1],S31,0xA4BEEA44); d = HH(d,a,b,c,x[k+4],S32,0x4BDECFA9); c = HH(c,d,a,b,x[k+7],S33,0xF6BB4B60); b = HH(b,c,d,a,x[k+10],S34,0xBEBFBC70);
        a = HH(a,b,c,d,x[k+13],S31,0x289B7EC6); d = HH(d,a,b,c,x[k+0],S32,0xEAA127FA); c = HH(c,d,a,b,x[k+3],S33,0xD4EF3085); b = HH(b,c,d,a,x[k+6],S34,0x04881D05);
        a = HH(a,b,c,d,x[k+9],S31,0xD9D4D039); d = HH(d,a,b,c,x[k+12],S32,0xE6DB99E5); c = HH(c,d,a,b,x[k+15],S33,0x1FA27CF8); b = HH(b,c,d,a,x[k+2],S34,0xC4AC5665);
        a = II(a,b,c,d,x[k+0],S41,0xF4292244); d = II(d,a,b,c,x[k+7],S42,0x432AFF97); c = II(c,d,a,b,x[k+14],S43,0xAB9423A7); b = II(b,c,d,a,x[k+5],S44,0xFC93A039);
        a = II(a,b,c,d,x[k+12],S41,0x655B59C3); d = II(d,a,b,c,x[k+3],S42,0x8F0CCC92); c = II(c,d,a,b,x[k+10],S43,0xFFEFF47D); b = II(b,c,d,a,x[k+1],S44,0x85845DD1);
        a = II(a,b,c,d,x[k+8],S41,0x6FA87E4F); d = II(d,a,b,c,x[k+15],S42,0xFE2CE6E0); c = II(c,d,a,b,x[k+6],S43,0xA3014314); b = II(b,c,d,a,x[k+13],S44,0x4E0811A1);
        a = II(a,b,c,d,x[k+4],S41,0xF7537E82); d = II(d,a,b,c,x[k+11],S42,0xBD3AF235); c = II(c,d,a,b,x[k+2],S43,0x2AD7D2BB); b = II(b,c,d,a,x[k+9],S44,0xEB86D391);
        a = AddUnsigned(a,AA); b = AddUnsigned(b,BB); c = AddUnsigned(c,CC); d = AddUnsigned(d,DD);
    }
    return (WordToHex(a) + WordToHex(b) + WordToHex(c) + WordToHex(d)).toLowerCase();
}

/* ------------------------------ 歪麦响应解密（复用 scripts/waimai/crypto.js 的文本/Base64/AES 部分） ------------------------------ */

const wmH5Decrypt = (() => {
    const text = {
        utf8(str) {
            const bin = unescape(encodeURIComponent(str));
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
            return out;
        },
        fromUtf8(bytes) {
            let s = "";
            for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
            try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
        }
    };

    const b64 = {
        encode(bytes) {
            let s = "";
            for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
            return btoa(s);
        },
        decode(str) {
            const bin = atob(`${str}`.replace(/-/g, "+").replace(/_/g, "/"));
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
            return out;
        }
    };

    /* ---------------- AES-ECB + PKCS7，密钥长度自适应 ---------------- */

    const aes = (() => {
        const SBOX = new Uint8Array(256), RSBOX = new Uint8Array(256), GEXP = new Uint8Array(512), GLOG = new Uint8Array(256);
        const XTime = a => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
        const Mul = (a, b) => (a && b) ? GEXP[GLOG[a] + GLOG[b]] : 0;

        (() => {
            let x = 1;
            for (let i = 0; i < 255; i++) { GEXP[i] = x; GLOG[x] = i; x ^= XTime(x); }
            for (let i = 255; i < 512; i++) GEXP[i] = GEXP[i - 255];
            const rotl = (v, n) => ((v << n) | (v >> (8 - n))) & 0xff;
            for (let i = 0; i < 256; i++) {
                const b = i ? GEXP[255 - GLOG[i]] : 0;
                const s = (b ^ rotl(b, 1) ^ rotl(b, 2) ^ rotl(b, 3) ^ rotl(b, 4) ^ 0x63) & 0xff;
                SBOX[i] = s, RSBOX[s] = i;
            }
        })();

        function schedule(keyBytes) {
            const Nk = keyBytes.length / 4, Nr = Nk + 6;
            const w = new Uint8Array(16 * (Nr + 1));
            w.set(keyBytes);
            let rcon = 1;
            for (let i = Nk; i < 4 * (Nr + 1); i++) {
                let t = [w[4 * i - 4], w[4 * i - 3], w[4 * i - 2], w[4 * i - 1]];
                if (i % Nk === 0) {
                    t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
                    rcon = XTime(rcon);
                } else if (Nk > 6 && i % Nk === 4) {
                    t = t.map(v => SBOX[v]);
                }
                for (let j = 0; j < 4; j++) w[4 * i + j] = w[4 * (i - Nk) + j] ^ t[j];
            }
            return { w, Nr };
        }

        const addKey = (s, ks, r) => { for (let i = 0; i < 16; i++) s[i] ^= ks.w[16 * r + i]; };
        const sub = s => { for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]]; };
        const invSub = s => { for (let i = 0; i < 16; i++) s[i] = RSBOX[s[i]]; };

        function shift(s) {
            let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
            t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
            t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
        }
        function invShift(s) {
            let t = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = t;
            t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
            t = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = t;
        }
        function mix(s) {
            for (let c = 0; c < 4; c++) {
                const i = 4 * c, a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
                s[i] = Mul(a0, 2) ^ Mul(a1, 3) ^ a2 ^ a3;
                s[i + 1] = a0 ^ Mul(a1, 2) ^ Mul(a2, 3) ^ a3;
                s[i + 2] = a0 ^ a1 ^ Mul(a2, 2) ^ Mul(a3, 3);
                s[i + 3] = Mul(a0, 3) ^ a1 ^ a2 ^ Mul(a3, 2);
            }
        }
        function invMix(s) {
            for (let c = 0; c < 4; c++) {
                const i = 4 * c, a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
                s[i] = Mul(a0, 14) ^ Mul(a1, 11) ^ Mul(a2, 13) ^ Mul(a3, 9);
                s[i + 1] = Mul(a0, 9) ^ Mul(a1, 14) ^ Mul(a2, 11) ^ Mul(a3, 13);
                s[i + 2] = Mul(a0, 13) ^ Mul(a1, 9) ^ Mul(a2, 14) ^ Mul(a3, 11);
                s[i + 3] = Mul(a0, 11) ^ Mul(a1, 13) ^ Mul(a2, 9) ^ Mul(a3, 14);
            }
        }
        function encBlock(s, ks) {
            addKey(s, ks, 0);
            for (let r = 1; r < ks.Nr; r++) { sub(s); shift(s); mix(s); addKey(s, ks, r); }
            sub(s); shift(s); addKey(s, ks, ks.Nr);
        }
        function decBlock(s, ks) {
            addKey(s, ks, ks.Nr);
            for (let r = ks.Nr - 1; r > 0; r--) { invShift(s); invSub(s); addKey(s, ks, r); invMix(s); }
            invShift(s); invSub(s); addKey(s, ks, 0);
        }

        return {
            encrypt(plain, keyStr) {
                const ks = schedule(typeof keyStr === "string" ? text.utf8(keyStr) : keyStr);
                const pad = 16 - (plain.length % 16);
                const buf = new Uint8Array(plain.length + pad);
                buf.set(plain);
                for (let i = plain.length; i < buf.length; i++) buf[i] = pad;
                for (let i = 0; i < buf.length; i += 16) encBlock(buf.subarray(i, i + 16), ks);
                return buf;
            },
            decrypt(cipher, keyStr) {
                const raw = typeof cipher === "string" ? b64.decode(cipher.trim()) : cipher;
                const ks = schedule(typeof keyStr === "string" ? text.utf8(keyStr) : keyStr);
                const buf = new Uint8Array(raw);
                for (let i = 0; i < buf.length; i += 16) decBlock(buf.subarray(i, i + 16), ks);
                let len = buf.length;
                const pad = buf[len - 1];
                if (pad > 0 && pad <= 16 && pad <= len) len -= pad;
                return text.fromUtf8(buf.subarray(0, len));
            }
        };
    })();
    return (str) => {
        try { return JSON.parse(aes.decrypt(str, "jnd674751fh6fkgu")); } catch (e) { return null; }
    };
})();

/* ------------------------------ 通知 ------------------------------
   标题带服务名说清结果，正文一行一个信息点（账号/状态/原因/处理）。
   mode: clear=自动上传成功，通知不带凭证、支持的客户端清剪贴板；
         copy=点击通知复制；copyOpen=点击复制+打开薅不停（失败兜底）；
         plain=纯状态通知。Surge/Egern/Stash/小火箭点击动作单选，
   copyOpen 时点击改打开薅不停、凭证看脚本日志复制。 */
function bothAction() {
    const env = $.getEnv();
    return env === "Loon" || env === "Quantumult X";
}

async function notifyCard(service, title, lines, clipboard, mode) {
    const env = $.getEnv();
    const link = mode === "copyOpen" ? haobutingLink(service.id) : {};
    const body = lines.filter(Boolean).join("\n");
    if (env === "Loon" && typeof $notification !== "undefined") {
        const attach = {};
        if (mode === "clear") attach.clipboard = "";
        else if (clipboard) attach.clipboard = clipboard;
        if (link.url) attach.openUrl = link.url;
        $notification.post(title, "", body, attach);
    } else if (env === "Quantumult X") {
        const opts = {};
        if (mode === "clear") opts["update-pasteboard"] = "";
        else if (clipboard) opts["update-pasteboard"] = clipboard;
        if (link.url) opts["open-url"] = link.url;
        $.msg(title, "", body, opts);
    } else if (link.url && (env === "Surge" || env === "Stash" || env === "Shadowrocket" || env === "Egern")) {
        $.msg(title, "", body, { action: "open-url", url: link.url });
    } else if (clipboard && (env === "Surge" || env === "Stash" || env === "Shadowrocket" || env === "Egern")) {
        $.msg(title, "", body, { action: "clipboard", text: clipboard });
    } else $.msg(title, "", body);
}

//手动粘贴处理行：双动作客户端点击复制+打开，单动作客户端点击打开、日志复制
function pasteGuideLine(openPage) {
    if (openPage && bothAction()) return "处理：点击通知复制，打开薅不停粘贴保存";
    if (openPage) return "处理：点击通知打开薅不停，凭证在脚本日志里复制后粘贴保存";
    return "处理：点击通知复制，粘贴到薅不停续期";
}

//主通知 60 秒合并：合并键带状态+账号，同状态同账号才合并，成功后紧跟失败不被吞
function noticeMerged(service, state, label) {
    const key = `${service.envName}_ck_notice_${state}_${valueFingerprint(label)}_at`;
    const last = Number($.getdata(key) || 0);
    if (Date.now() - last < 60 * 1000) return true;
    $.setdata(String(Date.now()), key);
    return false;
}

//按上传结果发主通知：成功只报状态，失败才提示粘贴兜底，没填链接提示复制粘贴。
//keptLong=本地已保留长效 pt_key：上传成功/无变化也按保留口径报，不报「上传完成」误导；
//上传失败/没填链接/链接不对保留原口径，pasteValue 里已是保留后的长效段，不会把短效段给人粘贴覆盖
async function notifyUploadResult(service, label, count, up, pasteValue, hint, keptLong) {
    const state = up.state === "kept_long"
        || (keptLong && (up.state === "uploaded" || up.state === "unchanged")) ? "kept_long" : up.state;
    if (noticeMerged(service, state, label)) return;
    const account = `账号：${label}${count > 1 ? `（共 ${count} 个账号）` : ""}`;
    const hintLine = hint && state !== "uploaded" && state !== "kept_long" ? `提示：${hint}` : "";
    if (state === "kept_long") {
        await notifyCard(service, `${service.name}凭证已保留长效 cookie`,
            [account, "状态：现有的是长效 cookie，未用本次短效覆盖", "处理：建议继续使用现有的"], "", "clear");
    } else if (up.state === "uploaded") {
        await notifyCard(service, `${service.name}凭证已自动上传`,
            [account, "状态：上传完成"], "", "clear");
    } else if (up.state === "unchanged") {
        await notifyCard(service, `${service.name}凭证无变化`,
            [account, "状态：凭证无变化，已是最新", hintLine], "", "clear");
    } else if (up.state === "failed") {
        await notifyCard(service, `${service.name}凭证自动上传失败`,
            [account, `原因：${up.reason}`, pasteGuideLine(true), hintLine], pasteValue, "copyOpen");
    } else if (up.state === "invalid") {
        await notifyCard(service, `${service.name}凭证已抓到`,
            [account, "状态：专属链接格式不对", "处理：点击通知复制，粘贴到薅不停续期；检查插件参数 haobuting_link", hintLine],
            pasteValue, "copy");
    } else {
        await notifyCard(service, `${service.name}凭证已抓到`,
            [account, "状态：未配置专属链接", pasteGuideLine(false), hintLine], pasteValue, "copy");
    }
}

//京东附带长效凭证：有链接静默一并上传（成败只进日志，通知不提），没链接不单独通知
async function uploadWskeyExtras(service, result) {
    for (const extra of result.extraExtras || []) {
        if (extra.envName !== "JD_WSCK") continue;
        const up = await uploadSegment(service, String(extra.value));
        if (up.state === "uploaded") $.log(`${icon("success")} ${service.name}附带凭证已自动上传薅不停`);
        else if (up.state === "unchanged" || up.state === "kept_long") $.log(`${icon("info")} ${service.name}附带凭证无变化，已是最新`);
        else if (up.state === "failed") $.log(`${icon("warn")} ${service.name}附带凭证自动上传失败：${up.reason}，下次抓到再传`);
    }
}

//其他附带凭证（快递小哥 unionId / 途虎 blackbox）：服务端无粘贴入口，保持通知复制
async function notifyExtras(service, result) {
    for (const extra of result.extraExtras || []) {
        if (extra.envName === "JD_WSCK") continue;
        if (extra.storeKey) $.setdata(String(extra.value), extra.storeKey);
        const link = haobutingLink(service.id);
        const mode = link.url ? "copyOpen" : "copy";
        const lines = [`状态：已抓到（${extra.envName}）`,
            link.invalid ? "处理：点击通知复制，粘贴到薅不停对应位置；检查插件参数 haobuting_link"
                : link.url ? pasteGuideLine(true).replace("粘贴保存", "粘贴到对应位置保存")
                : "处理：点击通知复制，粘贴到薅不停对应位置"];
        await notifyCard(service, `${service.name}附带凭证已抓到`, lines, String(extra.value), mode);
    }
}

//多阶段合并没攒齐：提醒还差什么；同样的缺项只合并 60 秒内的重复请求，不上传残缺凭证
async function notifyPending(service, label, pending, count, clipboard = "") {
    const key = `${service.envName}_ck_pending_${label}`;
    const saved = parseJson($.getdata(key)) || {};
    const print = valueFingerprint(pending);
    if (saved.print === print && Date.now() - Number(saved.at || 0) < 60 * 1000) return;
    $.setdata(JSON.stringify({ print, at: Date.now() }), key);
    await notifyCard(service, `${service.name}凭证还差一步`,
        [`账号：${label}${count > 1 ? `（共 ${count} 个账号）` : ""}`,
         `状态：${pending}`, "处理：按上面提示操作后，再打开一次补齐"], "", "plain");
}

function logCapturedData(service, label, entry, result) {
    let value = "";
    try {
        value = service.serializePaste([entry]);
    } catch (e) {
        value = JSON.stringify(entry);
    }
    const pending = result.pending ? "，还差一步" : "";
    //redactLog 服务（如豆包）凭证原文不进日志，靠点击通知复制
    if (service.redactLog) {
        $.log(`${icon("info")} ${service.name}当前账号获取到的数据（${service.envName}，账号 ${label}${pending}），原文不在日志打印，点击通知可复制`);
    } else {
        $.log(`${icon("info")} ${service.name}当前账号获取到的数据（${service.envName}，账号 ${label}${pending}），可直接复制：\n${value}`);
    }
    for (const extra of result.extraExtras || []) {
        if (false) {
        } else {
            $.log(`${icon("info")} ${service.name}附带获取到的数据（${extra.envName}），可直接复制：\n${String(extra.value)}`);
        }
    }
    return value;
}


/* ------------------------------ 主流程 ------------------------------ */

function currentContext() {
    const req = typeof $request !== "undefined" ? $request : {};
    const res = typeof $response !== "undefined" ? $response : null;
    const isResponse = !!(res && (res.status !== undefined || res.body !== undefined));
    return {
        phase: isResponse ? "response" : "request",
        url: String(req.url || (res && res.url) || ""),
        headers: lowerKeys(req.headers || {}),
        resHeaders: lowerKeys((res && res.headers) || {}),
        reqBody: req.body,
        resBody: res ? res.body : undefined,
        method: String(req.method || "GET").toUpperCase()
    };
}

async function run() {
    const c = currentContext();
    if (!c.url) {
        $.log(`${icon("info")} 打开已接入的 App 进对应页面，填了薅不停专属链接抓到凭证自动上传，没填点击通知复制后粘贴续期`);
        return;
    }
    if (c.method === "OPTIONS") return;
    const service = SERVICES.find((s) => s.match.test(c.url) && (s.phase === "both" || s.phase === c.phase));
    if (!service) return;
    if (!switchOn(service.switchName)) {
        $.log(`${icon("info")} ${service.name}凭证抓取已关闭，跳过`);
        return;
    }

    //以本机账号集合为合并基底，未攒齐的私有片段一并吸收，多账号合并复制
    const pendingList = readPendingList(service);
    const old = parseJson($.getdata(service.storeKey));
    const localList = service.normalizeLocal ? service.normalizeLocal(old) : normalizeAccounts(old, service.isEntry);
    const oldList = pendingList.length
        ? mergeAccountLists(localList, pendingList, (e) => service.identityOf(e))
        : localList;
    let result;
    try {
        result = await service.extract({ ...c, old, oldList });
    } catch (e) {
        const reason = (e && e.message) || "这次没抓到凭证";
        $.log(`${icon("fail")} ${service.name}凭证没抓到：${reason}`);
        await notifyCard(service, `${service.name}凭证没抓到`, [`状态：${reason}`], "", "plain");
        return;
    }
    if (result && result.noticeOnly) {
        await notifyCard(service, `${service.name}凭证已抓到`, [`状态：${result.noticeOnly}`], "", "plain");
        return;
    }
    //只有附带凭证（如京东长效凭证）：有链接自动上传，没链接通知复制，不动主凭证集合
    if (result && result.extraOnly) {
        if (service.id === "jd" && result.jdWskeyPin) jdSetPinListed("jd_wskey_captured_pins", result.jdWskeyPin, true);
        const extra = (result.extraExtras || [])[0];
        if (extra && extra.envName === "JD_WSCK") {
            const up = await uploadSegment(service, String(extra.value));
            $.log(up.state === "uploaded" ? `${icon("success")} ${service.name}附带凭证已自动上传薅不停（账号 ${result.label}）`
                : up.state === "unchanged" || up.state === "kept_long" ? `${icon("info")} ${service.name}附带凭证无变化，已是最新（账号 ${result.label}）`
                : up.state === "failed" ? `${icon("warn")} ${service.name}附带凭证自动上传失败：${up.reason}（账号 ${result.label}）`
                : `${icon("info")} ${service.name}附带凭证已抓到（账号 ${result.label}），点击通知复制后粘贴续期`);
            await notifyUploadResult(service, result.label, 1, up, String(extra.value), "");
        } else {
            await notifyExtras(service, result);
        }
        return;
    }
    if (!result || !result.entry) return;

    const { label } = result;
    let entry = result.entry;
    let list = oldList.slice();
    //身份确认后吸收无身份槽位里攒的字段（移动云盘设备令牌、T3 定位等），槽位本身删掉防重复
    if (result.dropNoIdentity && service.identityOf(entry)) {
        const slot = list.find((e) => !service.identityOf(e));
        const credentialOfSlot = service.credentialOf || ((e) => String((e && e.token) || ""));
        //槽位里是另一份不同凭证时不吸收，防把别的账号凭证吞掉
        if (slot && !(credentialOfSlot(slot) && credentialOfSlot(entry) && credentialOfSlot(slot) !== credentialOfSlot(entry))) {
            entry = mergeAccountEntry(slot, entry);
            list = list.filter((e) => e !== slot);
        }
    }
    //同凭证已在集合里但身份不同（旧格式没身份/刚识别出身份）：合并成一份，不拆成两个账号
    const credentialOf = service.credentialOf || ((e) => String((e && e.token) || ""));
    const credential = credentialOf(entry);
    if (credential) {
        const same = list.find((e) => credentialOf(e) === credential && service.identityOf(e) !== service.identityOf(entry));
        if (same) {
            entry = mergeAccountEntry(same, entry);
            list = list.filter((e) => e !== same);
        }
    }
    const upserted = upsertAccount(list, entry, (e) => service.identityOf(e));
    list = upserted.list;
    if (["aliyun", "tuhu", "haidilao"].includes(service.id) && credential && service.identityOf(entry)) {
        const map = identityMapOf(service);
        map[valueFingerprint(credential)] = service.identityOf(entry);
        $.setdata(JSON.stringify(map), `${service.storeKey}_identity_map`);
    }
    const currentEntry = list[upserted.index] || entry;
    //写回本机账号集合（多账号合并），私有片段已吸收，清掉
    $.setdata(service.serializeLocal ? service.serializeLocal(list) : JSON.stringify(list), service.storeKey);
    if (pendingList.length) writePendingList(service, []);
    $.log(`${icon("info")} ${service.name}凭证已写入本地存储（${service.storeKey}，账号 ${label}）`);
    //先把这次抓到的数据打进日志，后面无论抓完、未变化还是没攒齐都能复制
    const capturedValue = logCapturedData(service, label, list[upserted.index] || entry, result);

    //京东：wskey 不是必传项，cookie 抓到就通知复制；本次带了 wskey 单独通知复制 JD_WSCK，
    //
    if (service.id === "jd") {
        const pin = service.identityOf(currentEntry);
        if (result.jdWskeyPin === pin || jdPinList("jd_wskey_captured_pins").includes(pin)) jdWskeyKnown = true;
        const jdMissing = result.jdMissing || [];
        result.hint = jdMissing.length ? "参数还没攒齐，进种豆页逛一下再打开一次" : "";
    }

    //没攒齐：残缺凭证不算抓完，其他账号不受影响；片段已存本机集合，攒齐再通知复制
    if (result.pending) {
        $.log(`${icon("pending")} ${service.name}凭证还差一步（账号 ${label}，共 ${list.length} 个账号）：${result.pending}`);
        if (!result.pendingSilent) await notifyPending(service, label, result.pending, list.length, capturedValue);
        return;
    }

    //全集合一次上传/复制，多账号合并
    const pasteEntries = service.pasteEntries ? service.pasteEntries(list) : list;
    const pasteValue = service.serializePaste(pasteEntries);
    const up = await uploadSegment(service, pasteValue);
    await uploadWskeyExtras(service, result);
    $.log(up.state === "kept_long" || (result.jdKeptLong && (up.state === "uploaded" || up.state === "unchanged"))
        ? `${icon("info")} ${service.name}现有的是长效 cookie，已保留未覆盖；本次的是短效 cookie，建议继续使用现有的（账号 ${label}，共 ${pasteEntries.length} 个账号）`
        : up.state === "uploaded" ? `${icon("success")} ${service.name}凭证已自动上传薅不停（${service.envName}，账号 ${label}，共 ${pasteEntries.length} 个账号）`
        : up.state === "unchanged" ? `${icon("info")} ${service.name}凭证无变化，已是最新，不重复上传（账号 ${label}）`
        : up.state === "failed" ? `${icon("warn")} ${service.name}凭证自动上传失败：${up.reason}（账号 ${label}），点击通知复制后手动粘贴兜底`
        : up.state === "invalid" ? `${icon("warn")} ${service.name}凭证已抓到（账号 ${label}），专属链接格式不对未自动上传，点击通知复制后粘贴续期`
        : `${icon("success")} ${service.name}凭证已抓到（${service.envName}，账号 ${label}，共 ${pasteEntries.length} 个账号），未配置专属链接，点击通知复制后粘贴续期`);
    await notifyExtras(service, result);
    await notifyUploadResult(service, label, pasteEntries.length, up, pasteValue, result.hint || "", !!result.jdKeptLong);
}

(async () => {
    try {
        await run();
    } catch (e) {
        $.log(`${icon("error")} 这次没跑通：${(e && e.message) || e}`);
    } finally {
        const jdChecklist = jdRenderChecklist();
        if (jdChecklist) $.log(jdChecklist);
        $.done({});
    }
})();
//最小 Env：只留抓取用到的 getEnv/getdata/setdata/msg/log/done；http 只用于把凭证上传到用户自己填的薅不停专属链接域名
function Env(name) {
    const env = typeof Egern !== "undefined" ? "Egern"
        : typeof $environment !== "undefined" && $environment["surge-version"] ? "Surge"
        : typeof $environment !== "undefined" && $environment["stash-version"] ? "Stash"
        : typeof $task !== "undefined" ? "Quantumult X"
        : typeof $loon !== "undefined" ? "Loon"
        : typeof $rocket !== "undefined" ? "Shadowrocket" : undefined;
    return {
        name, title: "",
        getEnv: () => env,
        getdata: (k) => env === "Quantumult X" ? $prefs.valueForKey(k) : $persistentStore.read(k),
        setdata: (v, k) => env === "Quantumult X" ? $prefs.setValueForKey(v, k) : $persistentStore.write(v, k),
        log: (...a) => console.log(a.join("\n")),
        msg: (title, subtitle, body, opts) => {
            if (env === "Quantumult X") $notify(title, subtitle, body, opts || {});
            else $notification.post(title, subtitle, body, opts || {});
        },
        done: (v) => $done(v || {})
    };
}
    await donePromise;
}
