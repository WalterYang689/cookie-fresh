#!/usr/bin/env python3
"""Egern ctx 垫片 + capture.js 合成 scripts/egern.js（同源生成，不手改产物）。"""
import pathlib
root = pathlib.Path(__file__).parent.parent
main = (root/"scripts/capture.js").read_text()
shim = '''/*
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
'''
out = shim + main + "\n    await donePromise;\n}\n"
(root/"scripts/egern.js").write_text(out)
print(len(out))
