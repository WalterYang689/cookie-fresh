// 多客户端 mock 单测：node --test tests/
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const code = fs.readFileSync(path.join(__dirname, "../scripts/capture.js"), "utf8");

function runCapture(globals, sharedStore) {
  return new Promise((resolve) => {
    const store = sharedStore || {};
    const notes = [];
    const logs = [];
    const sandbox = {
      console: { log: (...a) => logs.push(a.join("\n")) },
      setTimeout, clearTimeout, URL, TextEncoder, TextDecoder, atob, btoa,
      $persistentStore: {
        read: (k) => (k in store ? store[k] : null),
        write: (v, k) => { store[k] = v; return true; }
      },
      $prefs: {
        valueForKey: (k) => (k in store ? store[k] : null),
        setValueForKey: (v, k) => { store[k] = v; return true; }
      },
      $notification: { post: (t, s, b, o) => notes.push({ t, s, b, o }) },
      $notify: (t, s, b, o) => notes.push({ t, s, b, o }),
      $httpClient: { get: (o, cb) => cb("offline"), post: (o, cb) => cb("offline") },
      $task: { fetch: () => Promise.reject(new Error("offline")) },
      $done: () => resolve({ store, notes, logs }),
      ...globals
    };
    if (!("$task" in globals)) delete sandbox.$task;
    if ("$task" in globals) delete sandbox.$notification;
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
  });
}

const jdReq = {
  url: "https://api.m.jd.com/client.action?functionId=plantBeanIndex",
  method: "POST",
  headers: { Cookie: "pt_key=AAJtestkey;pt_pin=jd_testpin;", "User-Agent": "jdapp;iPhone;15.0" },
  body: ""
};

test("Loon 京东抓取通知带 clipboard", async () => {
  const { notes } = await runCapture({ $loon: "3.5.1", $request: jdReq, $argument: {} });
  assert.ok(notes.length >= 1, "应有通知");
  const clip = notes.map((n) => n.o && n.o.clipboard).filter(Boolean).join("\n");
  assert.match(clip, /pt_pin=jd_testpin/);
});

test("Quantumult X 京东抓取通知带 update-pasteboard", async () => {
  const { notes } = await runCapture({ $task: { fetch: () => Promise.reject(new Error("x")) }, $request: jdReq });
  const clip = notes.map((n) => n.o && n.o["update-pasteboard"]).filter(Boolean).join("\n");
  assert.match(clip, /pt_pin=jd_testpin/);
});

test("Surge 每服务开关关闭不抓", async () => {
  const { notes } = await runCapture({
    $environment: { "surge-version": "5.0" }, $request: jdReq,
    $argument: "jd_enable=false"
  });
  assert.strictEqual(notes.length, 0);
});

test("Surge 京东抓取通知带 clipboard action", async () => {
  const { notes } = await runCapture({
    $environment: { "surge-version": "5.0" }, $request: jdReq, $argument: "jd_enable=true"
  });
  const clip = notes.map((n) => n.o && n.o.action === "clipboard" && n.o.text).filter(Boolean).join("\n");
  assert.match(clip, /pt_pin=jd_testpin/);
});

test("Stash 京东抓取", async () => {
  const { notes } = await runCapture({
    $environment: { "stash-version": "2.0" }, $request: jdReq,
    $argument: JSON.stringify({ jd_enable: true })
  });
  assert.ok(notes.length >= 1);
});

test("Shadowrocket 京东抓取", async () => {
  const { notes } = await runCapture({ $rocket: "2.2", $request: jdReq, $argument: "jd_enable=true" });
  assert.ok(notes.length >= 1);
});

test("无匹配 URL 静默放行", async () => {
  const { notes } = await runCapture({
    $loon: "3.5.1", $argument: {},
    $request: { url: "https://example.com/", method: "GET", headers: {} }
  });
  assert.strictEqual(notes.length, 0);
});

test("Egern 京东抓取通知带 clipboard action", async () => {
  const notes = [];
  const store = {};
  const headers = new Map([["cookie", "pt_key=AAJtestkey;pt_pin=jd_testpin;"], ["user-agent", "jdapp;iPhone"]]);
  const ctx = {
    request: { url: jdReq.url, method: "POST",
      headers: { forEach: (fn) => headers.forEach((v, k) => fn(v, k)) },
      text: async () => "" },
    env: {},
    storage: { get: (k) => store[k], set: (k, v) => { store[k] = v; } },
    notify: (n) => notes.push(n),
    http: { get: async () => { throw new Error("offline"); }, post: async () => { throw new Error("offline"); } }
  };
  const mod = await import("../scripts/egern.js");
  await mod.default(ctx);
  const clip = notes.map((n) => n.action && n.action.type === "clipboard" && n.action.text).filter(Boolean).join("\n");
  assert.match(clip, /pt_pin=jd_testpin/);
});

// 版本守门：VERSION 单一真相源，六配置+脚本+README+更新日志必须同版，漏升版号即红
test("version single source of truth", () => {
  const root = path.join(__dirname, "..");
  const v = fs.readFileSync(path.join(root, "VERSION"), "utf8").trim();
  assert.match(v, /^\d+\.\d+\.\d+$/);
  const files = ["loon/cookie-fresh.lpx","surge/cookie-fresh.sgmodule","quantumultx/cookie-fresh.snippet",
    "shadowrocket/cookie-fresh.module","stash/cookie-fresh.stoverride","egern/cookie-fresh.yaml",
    "scripts/capture.js","scripts/egern.js","README.md","CHANGELOG.md"];
  for (const f of files) {
    const t = fs.readFileSync(path.join(root, f), "utf8");
    assert.ok(t.includes("V" + v) || t.includes("version= " + v), f + " missing V" + v);
  }
  const cl = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
  assert.ok(cl.indexOf("## V" + v) > -1 && cl.indexOf("## V" + v) < cl.indexOf("## V", cl.indexOf("## V" + v) + 5) || !cl.includes("## V", cl.indexOf("## V" + v) + 5), "CHANGELOG top entry must be current version");
});

// 开关口径守门（Young 2026-12-31）：只留 27 服务开关，无总开关/本地开关；
// QX 每服务独立资源；http 只用于上传到用户填的专属链接域名、无面板残留词
test("switches: only per-service, QX per-service snippets, no residue", () => {
  const root = path.join(__dirname, "..");
  const svc = ["jd","geely","kkwp","gqsh","hshtl","lc","miniso","t3","wt","xmh","xxyx","xyhm","wmbwc","ydyp","bilibili","tuhu","haidilao","aliyun","hellobike","doubao","opple","bodian","kugou","lhtj","pdd","wedome","pupu"];
  const all = ["loon/cookie-fresh.lpx","surge/cookie-fresh.sgmodule","shadowrocket/cookie-fresh.module",
    "stash/cookie-fresh.stoverride","egern/cookie-fresh.yaml","scripts/capture.js","scripts/egern.js","README.md"];
  for (const f of all) {
    const t = fs.readFileSync(path.join(root, f), "utf8");
    assert.ok(!t.includes("cookie_enable") && !t.includes("local_enable"), f + " 多余开关残留");
  }
  for (const id of svc) {
    const t = fs.readFileSync(path.join(root, "quantumultx", id + ".snippet"), "utf8");
    assert.ok(t.includes("capture.js") && t.includes("hostname ="), id + " QX 独立条不完整");
    for (const line of t.split("\n")) {
      const m = line.match(/^(\^https:\S+) url script-/);
      if (m) assert.doesNotThrow(() => new RegExp(m[1]), id + " 正则编译失败");
    }
  }
  const cap = fs.readFileSync(path.join(root, "scripts/capture.js"), "utf8");
  for (const bad of ["runScript", "自动对号同步", "重跑", "不外发", "只在本机"])
    assert.ok(!cap.includes(bad), "capture.js 残留 " + bad);
  assert.ok(cap.includes("/api/paste") && cap.includes("/api/svc/"), "自动上传接口缺失");
  // 规则正则全编译（生成器 RULES 是六配置同一来源）
  const gen = fs.readFileSync(path.join(root, "tools/gen_configs.py"), "utf8");
  const pats = [...gen.matchAll(/r"(\^https:[^"]+)"/g)].map((m) => m[1]);
  assert.strictEqual(pats.length, 32);
  for (const pat of pats) assert.doesNotThrow(() => new RegExp(pat), pat);
});

// 薅不停专属链接 haobuting_link：填了点击通知打开对应脚本页，不填不变，填错不跳
const LINK = "https://haobuting.example.com/?r=tok12345";

test("Loon 填专属链接上传失败（离线）：通知带 clipboard 与 openUrl 粘贴兜底", async () => {
  const { notes } = await runCapture({ $loon: "3.5.1", $request: jdReq, $argument: { haobuting_link: LINK } });
  const n = notes.find((x) => x.o && x.o.openUrl);
  assert.ok(n, "应有 openUrl 通知");
  assert.strictEqual(n.o.openUrl, LINK + "&s=jd");
  assert.match(n.o.clipboard, /pt_pin=jd_testpin/);
  assert.strictEqual(n.t, "京东凭证自动上传失败");
  assert.match(n.b, /原因：/);
  assert.match(n.b, /处理：点击通知复制，打开薅不停粘贴保存/);
});

test("QX 持久化键专属链接上传失败：update-pasteboard 与 open-url 并存兜底", async () => {
  const { notes } = await runCapture({
    $task: { fetch: () => Promise.reject(new Error("x")) }, $request: jdReq,
    $prefs: { valueForKey: (k) => (k === "haobuting_link" ? LINK : null), setValueForKey: () => true }
  });
  const n = notes.find((x) => x.o && x.o["open-url"]);
  assert.ok(n, "应有 open-url 通知");
  assert.strictEqual(n.o["open-url"], LINK + "&s=jd");
  assert.match(n.o["update-pasteboard"], /pt_pin=jd_testpin/);
});

test("Surge 参数串专属链接排最后带 & 不切碎，上传失败点击改 open-url", async () => {
  const { notes } = await runCapture({
    $environment: { "surge-version": "5.0" }, $request: jdReq,
    $argument: "jd_enable=true&haobuting_link=" + LINK + "&x=1"
  });
  const n = notes.find((x) => x.o && x.o.action === "open-url");
  assert.ok(n, "应有 open-url 通知");
  assert.strictEqual(n.o.url, LINK + "&x=1&s=jd");
  assert.match(n.b, /处理：点击通知打开薅不停，凭证在脚本日志里复制后粘贴保存/);
});

test("专属链接填错格式：不跳转，通知提示检查参数，复制照常", async () => {
  const { notes } = await runCapture({ $loon: "3.5.1", $request: jdReq, $argument: { haobuting_link: "http://example.com/?r=tok12345" } });
  assert.ok(notes.every((x) => !(x.o && x.o.openUrl)), "不应跳转");
  assert.ok(notes.some((x) => /状态：专属链接格式不对/.test(x.b)), "应提示格式不对");
  assert.ok(notes.some((x) => x.o && x.o.clipboard), "复制照常");
});

test("没填专属链接：只有 clipboard 无 openUrl，状态未配置", async () => {
  const { notes } = await runCapture({ $loon: "3.5.1", $request: jdReq, $argument: { haobuting_link: "" } });
  assert.ok(notes.every((x) => !(x.o && x.o.openUrl)));
  const n = notes.find((x) => x.o && x.o.clipboard);
  assert.strictEqual(n.t, "京东凭证已抓到");
  assert.match(n.b, /账号：…tpin\n状态：未配置专属链接\n处理：点击通知复制，粘贴到薅不停续期/);
});

test("Egern 填专属链接上传失败：通知 action openUrl 兜底", async () => {
  const notes = [];
  const store = {};
  const headers = new Map([["cookie", "pt_key=AAJtestkey;pt_pin=jd_testpin;"], ["user-agent", "jdapp;iPhone"]]);
  const ctx = {
    request: { url: jdReq.url, method: "POST",
      headers: { forEach: (fn) => headers.forEach((v, k) => fn(v, k)) },
      text: async () => "" },
    env: { haobuting_link: LINK },
    storage: { get: (k) => store[k], set: (k, v) => { store[k] = v; } },
    notify: (n) => notes.push(n),
    http: { get: async () => { throw new Error("offline"); }, post: async () => { throw new Error("offline"); } }
  };
  const mod = await import("../scripts/egern.js?link=1");
  await mod.default(ctx);
  const n = notes.find((x) => x.action && x.action.type === "openUrl");
  assert.ok(n, "应有 openUrl 动作");
  assert.strictEqual(n.action.url, LINK + "&s=jd");
});

// V1.3.0 新增 14 服务抓取抽测（YYB 兜底）
test("莱充抓取上传失败通知带 clipboard 且深链 s=lc", async () => {
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: { haobuting_link: LINK },
    $request: { url: "https://saas.laichon.com/api/app/task", method: "GET",
      headers: { authorization: "Bearer testtoken123", openid: "oid-lc-1", "user-agent": "MicroMessenger" } } });
  const n = notes.find((x) => x.o && x.o.clipboard);
  assert.ok(n && /oid-lc-1/.test(n.o.clipboard), "剪贴板应含 openid");
  assert.strictEqual(n.o.openUrl, LINK + "&s=lc");
});

test("名创抓取剪贴板含 skey 不含 yyb_ref", async () => {
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: {},
    $request: { url: "https://member-center.miniso.com/userinfo/userinfo/GetUserInfoV3", method: "GET",
      headers: { "content-openid": "oid-ms-1", "content-skey": "aaa.bbb.ccc", "user-agent": "MicroMessenger" } } });
  const clip = notes.map((x) => x.o && x.o.clipboard).filter(Boolean).join("\n");
  assert.match(clip, /oid-ms-1/);
  assert.ok(!clip.includes("yyb_ref"));
});

test("朴朴登录响应抓取", async () => {
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: {},
    $request: { url: "https://cauth.pupuapi.com/clientauth/user/society/miniapp/silent_login/", method: "POST", headers: {}, body: "{}" },
    $response: { status: 200, headers: {}, body: JSON.stringify({ data: { token: "pupu-token-1", user_id: 12345, suid: "s1" } }) } });
  const clip = notes.map((x) => x.o && x.o.clipboard).filter(Boolean).join("\n");
  assert.match(clip, /pupu-token-1/);
  assert.match(clip, /12345/);
});

test("龙湖抓取单对象格式", async () => {
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: {},
    $request: { url: "https://gw2c-hw-open.longfor.com/api/member", method: "GET",
      headers: { "x-lf-usertoken": "0123456789abcdef0123456789abcdef" } } });
  const clip = notes.map((x) => x.o && x.o.clipboard).filter(Boolean).join("\n");
  assert.match(clip, /0123456789abcdef0123456789abcdef/);
});

//京东字段兜底（与内部版同步）：tttparams/wg/占位拦截/机型明文/原生 unionId
const JD_UA = "jdapp;iPhone;15.2.0;18.5;network/wifi;Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15;model/iPhone17,2;appBuild/169800;osVersion/18.5";
function jdNativeReq(extraQuery = "", headers = {}, body = "body=%7B%7D") {
  return {
    url: `https://api.m.jd.com/client.action?functionId=beanTaskList&uuid=0123456789abcdef0123456789abcdef&clientVersion=15.2.0&build=169800&d_brand=iPhone&d_model=iPhone17,2&osVersion=18.5${extraQuery}`,
    method: "POST",
    headers: { Cookie: "pt_key=AAJtestkey123;pt_pin=jd_testpin;", "User-Agent": JD_UA,
      "x-api-eid-token": "jdd" + "e".repeat(150), ...headers },
    body
  };
}
const clipOf = (notes) => notes.map((n) => n.o && n.o.clipboard).filter(Boolean).join("\n");

test("京东 tttparams 兜底补 area/lng/lat，wg 请求体兜底", async () => {
  const ttt = Buffer.from(JSON.stringify({ gps_area: "1_72_2799_0", lng: 116.397, lat: 39.908 }))
    .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const wg = "jdd01" + "w".repeat(120);
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: {},
    $request: jdNativeReq("", {}, `body=${encodeURIComponent(JSON.stringify({ wg }))}&tttparams=${ttt}`) });
  const clip = clipOf(notes);
  assert.match(clip, /area=1_72_2799_0;lng=116\.397;lat=39\.908;/);
  assert.ok(clip.includes(`wg-sdk-token=${wg};`), clip);
});

test("京东 pt_key 占位值不通知复制 cookie，带 wskey 时长效凭证照常", async () => {
  const wskey = "AAJ" + "a".repeat(93);
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: {},
    $request: jdNativeReq("", { Cookie: `pt_key=app_open;pt_pin=jd_testpin;wskey=${wskey};` }) });
  const clip = clipOf(notes);
  assert.ok(!clip.includes("app_open"), clip);
  assert.ok(clip.includes(`pin=jd_testpin:wskey=${wskey};`), clip);
});

test("京东机型密文丢弃：品牌走 partner 明文，机型走 UA", async () => {
  const req = jdNativeReq();
  req.url = `https://api.m.jd.com/client.action?functionId=x&d_brand=${"ab12".repeat(10)}&d_model=QWxhZGRpbjpvcGVuIHNlc2FtZQ&partner=Xiaomi&uuid=0123456789abcdef0123456789abcdef`;
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: {}, $request: req });
  const clip = clipOf(notes);
  assert.match(clip, /d_brand=Xiaomi;/);
  assert.match(clip, /d_model=iPhone17,2;/);
});

test("京东原生请求顺带抓 unionId 合并通知，shareUnionId 不误抓", async () => {
  const r1 = await runCapture({ $loon: "3.5.1", $argument: {},
    $request: jdNativeReq("&unionId=unionNative1") });
  assert.ok(clipOf(r1.notes).includes("jd_testpin=unionNative1"), clipOf(r1.notes));
  const r2 = await runCapture({ $loon: "3.5.1", $argument: {},
    $request: jdNativeReq("&shareUnionId=shareOnly1") });
  assert.ok(!clipOf(r2.notes).includes("shareOnly1"), clipOf(r2.notes));
});

// V1.4.0 自动上传状态机（Young 2027-01-01 定版）
const okHttp = (calls) => ({ get: (o, cb) => cb("offline"),
  post: (o, cb) => { calls.push(o); cb(null, { status: 200 }, JSON.stringify({ result: "updated" })); } });
const failHttp = (calls) => ({ get: (o, cb) => cb("offline"),
  post: (o, cb) => { calls.push(o); cb("offline"); } });

test("自动上传成功：POST /api/paste 带令牌，通知两行状态，清剪贴板不提粘贴", async () => {
  const calls = [];
  const { notes, logs } = await runCapture({ $loon: "3.5.1", $request: jdReq,
    $argument: { haobuting_link: LINK }, $httpClient: okHttp(calls) });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, "https://haobuting.example.com/api/paste?r=tok12345");
  assert.match(JSON.parse(calls[0].body).segment, /pt_pin=jd_testpin/);
  const n = notes.find((x) => x.t === "京东凭证已自动上传");
  assert.ok(n, JSON.stringify(notes));
  assert.strictEqual(n.b, "账号：…tpin\n状态：上传完成");
  assert.ok(!/粘贴|wskey|长效凭证/.test(n.t + n.b));
  assert.strictEqual(n.o.clipboard, "");
  assert.ok(!n.o.openUrl);
  assert.ok(!logs.join("\n").includes("tok12345"), "令牌不进日志");
});

test("自动上传被服务端拒绝：失败通知带原因与粘贴兜底，剪贴板带凭证", async () => {
  const calls = [];
  const http = { get: (o, cb) => cb("offline"), post: (o, cb) => {
    calls.push(o); cb(null, { status: 200 }, JSON.stringify({ result: "not_allowed", message: "这个账号已在面板里" })); } };
  const { notes } = await runCapture({ $loon: "3.5.1", $request: jdReq,
    $argument: { haobuting_link: LINK }, $httpClient: http });
  const n = notes.find((x) => x.t === "京东凭证自动上传失败");
  assert.ok(n, JSON.stringify(notes));
  assert.match(n.b, /账号：…tpin\n原因：这个账号已在面板里\n处理：点击通知复制，打开薅不停粘贴保存/);
  assert.match(n.o.clipboard, /pt_pin=jd_testpin/);
  assert.strictEqual(n.o.openUrl, LINK + "&s=jd");
  assert.ok(!/wskey|长效凭证/.test(n.t + n.b));
});

test("没填链接/链接格式不对：不发上传请求", async () => {
  for (const link of ["", "http://example.com/?r=tok12345", "https://example.com/"]) {
    const calls = [];
    await runCapture({ $loon: "3.5.1", $request: jdReq,
      $argument: { haobuting_link: link }, $httpClient: okHttp(calls) });
    assert.strictEqual(calls.length, 0, link);
  }
});

test("同值去重：第二次不重复上传，通知状态无变化", async () => {
  const calls = []; const store = {};
  await runCapture({ $loon: "3.5.1", $request: jdReq,
    $argument: { haobuting_link: LINK }, $httpClient: okHttp(calls) }, store);
  const r2 = await runCapture({ $loon: "3.5.1", $request: jdReq,
    $argument: { haobuting_link: LINK }, $httpClient: okHttp(calls) }, store);
  assert.strictEqual(calls.length, 1);
  const n = r2.notes.find((x) => /无变化/.test(x.b));
  assert.ok(n && n.o.clipboard === "" && !/粘贴/.test(n.b), JSON.stringify(r2.notes));
});

test("失败同值 60 秒内不重试；成功后紧跟失败通知不被合并吞掉", async () => {
  const calls = []; const store = {};
  await runCapture({ $loon: "3.5.1", $request: jdReq,
    $argument: { haobuting_link: LINK }, $httpClient: failHttp(calls) }, store);
  const afterFirst = calls.length; // 默认路由 + 直连重试
  assert.strictEqual(afterFirst, 2);
  await runCapture({ $loon: "3.5.1", $request: jdReq,
    $argument: { haobuting_link: LINK }, $httpClient: failHttp(calls) }, store);
  assert.strictEqual(calls.length, afterFirst, "失败节流不重试");

  const calls2 = []; const store2 = {};
  await runCapture({ $loon: "3.5.1", $request: jdReq,
    $argument: { haobuting_link: LINK }, $httpClient: okHttp(calls2) }, store2);
  const jdReq2 = { ...jdReq, headers: { ...jdReq.headers,
    Cookie: "pt_key=AAJotherkey;pt_pin=jd_testpin;" } };
  const r = await runCapture({ $loon: "3.5.1", $request: jdReq2,
    $argument: { haobuting_link: LINK }, $httpClient: failHttp(calls2) }, store2);
  assert.ok(r.notes.some((x) => x.t === "京东凭证自动上传失败"), JSON.stringify(r.notes));
});

test("附带长效凭证静默一并上传：两次 POST，通知零提及", async () => {
  const calls = [];
  const wskey = "AAJ" + "a".repeat(93);
  const req = { ...jdReq, headers: { ...jdReq.headers,
    Cookie: `pt_key=AAJtestkey;pt_pin=jd_testpin;pin=jd_testpin;wskey=${wskey};` } };
  const { notes } = await runCapture({ $loon: "3.5.1", $request: req,
    $argument: { haobuting_link: LINK }, $httpClient: okHttp(calls) });
  assert.strictEqual(calls.length, 2);
  assert.ok(calls.every((c) => c.url === "https://haobuting.example.com/api/paste?r=tok12345"));
  assert.ok(calls.some((c) => JSON.parse(c.body).segment.includes(`wskey=${wskey}`)));
  assert.ok(notes.every((x) => !/wskey|长效凭证/.test(x.t + x.b)), JSON.stringify(notes));
  assert.ok(notes.some((x) => x.t === "京东凭证已自动上传"));
});

test("非京东服务走 /api/svc/<id>/paste，阿里云盘映射 aliyunpan", async () => {
  const calls = [];
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: { haobuting_link: LINK },
    $httpClient: okHttp(calls),
    $request: { url: "https://auth.alipan.com/v2/account/token", method: "POST", headers: {}, body: "{}" },
    $response: { status: 200, headers: {},
      body: JSON.stringify({ refresh_token: "aliyun-token-123456", user_id: "u123456", nick_name: "测试" }) } });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, "https://haobuting.example.com/api/svc/aliyunpan/paste?r=tok12345");
  assert.ok(notes.some((x) => x.t === "阿里云盘凭证已自动上传" && /状态：上传完成/.test(x.b)));
});

test("QX 自动上传成功：fetch 带令牌，update-pasteboard 清空", async () => {
  const calls = [];
  const { notes } = await runCapture({
    $task: { fetch: (o) => { calls.push(o);
      return Promise.resolve({ statusCode: 200, body: JSON.stringify({ result: "updated" }) }); } },
    $request: jdReq,
    $prefs: { valueForKey: (k) => (k === "haobuting_link" ? LINK : null), setValueForKey: () => true } });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, "https://haobuting.example.com/api/paste?r=tok12345");
  const n = notes.find((x) => x.t === "京东凭证已自动上传");
  assert.ok(n && n.o["update-pasteboard"] === "" && !n.o["open-url"], JSON.stringify(notes));
});

test("没抓齐 pending：不上传、不通知、不塞剪贴板", async () => {
  const calls = [];
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: { haobuting_link: LINK },
    $httpClient: okHttp(calls),
    $request: { url: "https://mrp.mcloud.139.com/ycloud/signin/page/receiveV3", method: "POST",
      headers: { "user-agent": "test" }, body: JSON.stringify({ deviceId: "dev-token-1" }) } });
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(notes.length, 0);
});

// V1.5.0 京东 pt_key 长效保护（Young 2027-01-03 定版）：已有非 app 开头长效 + 新抓 app 开头短效不覆盖
const jdSeed = (entries) => ({ jd_data: JSON.stringify(entries.map(([pin, pt]) =>
  ({ pin, value: `pt_key=${pt};pt_pin=${pin};` }))) });
const appPtReq = (cookie) => jdNativeReq("", { Cookie: cookie });

test("本地长效保护：旧 AAJ + 新 app 短效，上传段仍 AAJ、设备字段照常更新、多账号计数不乱", async () => {
  const calls = [];
  const store = jdSeed([["jd_testpin", "AAJlongkey123456"], ["jd_otherpin", "app_otherkey123456"]]);
  const { notes, logs } = await runCapture({ $loon: "3.5.1", $argument: { haobuting_link: LINK },
    $httpClient: okHttp(calls),
    $request: appPtReq("pt_key=app_openShort123456;pt_pin=jd_testpin;") }, store);
  assert.strictEqual(calls.length, 1);
  const segment = JSON.parse(calls[0].body).segment;
  assert.ok(segment.includes("pt_key=AAJlongkey123456;"), segment);
  assert.ok(!segment.includes("app_openShort123456"), segment);
  assert.ok(segment.includes("pt_pin=jd_otherpin"), segment);
  assert.ok(segment.includes("uuid=0123456789abcdef0123456789abcdef;"), segment);
  const n = notes.find((x) => x.t === "京东凭证已保留长效 cookie");
  assert.ok(n, JSON.stringify(notes));
  assert.strictEqual(n.b, "账号：…tpin（共 2 个账号）\n状态：现有的是长效 cookie，未用本次短效覆盖\n处理：建议继续使用现有的");
  assert.strictEqual(n.o.clipboard, "");
  assert.ok(!n.o.openUrl);
  assert.ok(logs.join("\n").includes("已保留现有的未覆盖"), logs.join("\n"));
  assert.ok(store.jd_data.includes("AAJlongkey123456") && !store.jd_data.includes("app_openShort123456"));
});

test("服务端 kept_long：通知保留口径，同值再抓不被去重吞成无变化", async () => {
  const calls = []; const store = {};
  const http = { get: (o, cb) => cb("offline"), post: (o, cb) => {
    calls.push(o); cb(null, { status: 200 }, JSON.stringify({ result: "kept_long",
      message: "现有的是长效 cookie，已保留未覆盖；本次的是短效 cookie，建议继续使用现有的。" })); } };
  const req = { ...jdReq, headers: { ...jdReq.headers,
    Cookie: "pt_key=app_openShort123456;pt_pin=jd_testpin;" } };
  const r1 = await runCapture({ $loon: "3.5.1", $request: req,
    $argument: { haobuting_link: LINK }, $httpClient: http }, store);
  const n1 = r1.notes.find((x) => x.t === "京东凭证已保留长效 cookie");
  assert.ok(n1, JSON.stringify(r1.notes));
  assert.match(n1.b, /状态：现有的是长效 cookie，未用本次短效覆盖\n处理：建议继续使用现有的/);
  assert.strictEqual(n1.o.clipboard, "");
  // 60 秒通知合并窗口过后同值再抓：不重复上传，但仍报 kept_long 而非无变化
  for (const k of Object.keys(store)) if (k.includes("_ck_notice_")) store[k] = "0";
  const r2 = await runCapture({ $loon: "3.5.1", $request: req,
    $argument: { haobuting_link: LINK }, $httpClient: http }, store);
  assert.strictEqual(calls.length, 1, "同值不重复上传");
  assert.ok(r2.notes.some((x) => x.t === "京东凭证已保留长效 cookie"), JSON.stringify(r2.notes));
  assert.ok(!r2.notes.some((x) => /无变化/.test(x.t + x.b)), JSON.stringify(r2.notes));
});

test("旧 app 短效 + 新 app 短效：正常覆盖上传", async () => {
  const calls = [];
  const store = jdSeed([["jd_testpin", "app_oldkey1234567"]]);
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: { haobuting_link: LINK },
    $httpClient: okHttp(calls),
    $request: appPtReq("pt_key=app_newkey1234567;pt_pin=jd_testpin;") }, store);
  const segment = JSON.parse(calls[0].body).segment;
  assert.ok(segment.includes("pt_key=app_newkey1234567;"), segment);
  assert.ok(!segment.includes("app_oldkey1234567"), segment);
  assert.ok(notes.some((x) => x.t === "京东凭证已自动上传"), JSON.stringify(notes));
});

test("本地长效保护不影响 wskey 静默上传", async () => {
  const calls = [];
  const wskey = "AAJ" + "a".repeat(93);
  const store = jdSeed([["jd_testpin", "AAJlongkey123456"]]);
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: { haobuting_link: LINK },
    $httpClient: okHttp(calls),
    $request: appPtReq(`pt_key=app_openShort123456;pt_pin=jd_testpin;pin=jd_testpin;wskey=${wskey};`) }, store);
  assert.strictEqual(calls.length, 2, "主凭证 + wskey 各一次");
  assert.ok(calls.some((c) => JSON.parse(c.body).segment.includes(`wskey=${wskey}`)));
  assert.ok(calls.every((c) => !JSON.parse(c.body).segment.includes("app_openShort123456")));
  assert.ok(notes.some((x) => x.t === "京东凭证已保留长效 cookie"), JSON.stringify(notes));
  assert.ok(notes.every((x) => !/wskey/.test(x.t + x.b)), JSON.stringify(notes));
});

test("没填链接本地长效保护：剪贴板是保留的长效段，不给短效段粘贴覆盖", async () => {
  const store = jdSeed([["jd_testpin", "AAJlongkey123456"]]);
  const { notes } = await runCapture({ $loon: "3.5.1", $argument: {},
    $request: appPtReq("pt_key=app_openShort123456;pt_pin=jd_testpin;") }, store);
  const n = notes.find((x) => x.o && x.o.clipboard);
  assert.ok(n, JSON.stringify(notes));
  assert.strictEqual(n.t, "京东凭证已抓到");
  assert.ok(n.o.clipboard.includes("pt_key=AAJlongkey123456;"), n.o.clipboard);
  assert.ok(!n.o.clipboard.includes("app_openShort123456"), n.o.clipboard);
});
