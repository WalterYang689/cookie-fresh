#!/usr/bin/env python3
"""由同一份规则表生成六客户端配置，防手工漂移。"""
import pathlib, json
ROOT = pathlib.Path(__file__).parent.parent
RAW = "https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main"
SCRIPT = f"{RAW}/scripts/capture.js"
EGERN_SCRIPT = f"{RAW}/scripts/egern.js"
VERSION = (ROOT/"VERSION").read_text().strip()
DESC = "抓到凭证发通知，点击通知复制，粘贴到薅不停续期。不直连任何面板，凭证只在本机。"

# (服务开关, 名称, phase, 正则, requires_body, 说明)
RULES = [
 ("jd","京东","request",r"^https://(api\.m|me-api|plogin\.m|wq|home\.m|sh|im-x)\.jd\.com/",True,"打开京东进种豆得豆页抓全参数、进「我的」页下拉抓长效凭证"),
 ("jd","京东快递小哥","request",r"^https://qiwei-front\.jdl\.com/jingxiaoge/lottery/(signIn|join)",True,"微信小程序抽奖页签到抓 unionId"),
 ("geely","吉利汽车","request",r"^https://app\.geely\.com/api/",False,"打开吉利汽车进签到页"),
 ("kkwp","夸克网盘","request",r"^https://drive-(m|member)\.quark\.cn/1/clouddrive/capacity/growth",False,"打开夸克网盘进签到页"),
 ("gqsh","锅圈食汇","request",r"^https://apigw\.zzgqsh\.com/mapp/req/customer\.(signInList|taskGroup)",False,"打开锅圈小程序进会员或任务中心"),
 ("hshtl","灰太狼","response",r"^https://app\.szhsbwc\.top/admin\.php/api/User/index",True,"打开灰太狼进「我的」"),
 ("wt","WeTalk","request",r"^https://api\.wetalkapp\.com/app/(queryBalanceAndBonus|getProfile|getInviteCode|queryInviteInfo)",True,"打开 WeTalk 进「我的」"),
 ("wt","WeTalk邀请码","response",r"^https://api\.wetalkapp\.com/app/getInviteCode",True,"进邀请页面自动记录"),
 ("ydyp","移动云盘","request",r"^https://user-njs\.yun\.139\.com/user/",False,"打开移动云盘进首页"),
 ("ydyp","移动云盘设备令牌","request",r"^https://(mrp|m)\.mcloud\.139\.com/ycloud/signin/page/receiveV3",True,"进「签到领云朵」页领一次云朵补齐"),
 ("bilibili","B站","request",r"^https://api\.bilibili\.com/",False,"打开哔哩哔哩任意页面"),
 ("aliyun","阿里云盘","response",r"^https://auth\.(alipan|aliyundrive)\.com/v2/account/token",True,"打开阿里云盘停留几秒等登录态刷新"),
 ("doubao","豆包","request",r"^https://www\.doubao\.com/(chat(/|\?|$)|(\?|$))",False,"Safari 打开 www.doubao.com 登录后进对话页"),
 ("bodian","波点音乐","request",r"^https://bd-api\.kuwo\.cn/api/advert/earning/h5/",False,"打开波点音乐进赚钱页"),
 ("kugou","酷狗概念版","request",r"^https://gateway\.kugou\.com/yutc/youth/",False,"打开酷狗概念版进任务中心"),
 ("wedome","味多美","response",r"^https://scrm-b\.zjian\.net/api/member/(minaLogin|find)",True,"微信小程序「味多美」进「我的/会员」页"),
]
HOSTS = ["api.m.jd.com","me-api.jd.com","plogin.m.jd.com","wq.jd.com","home.m.jd.com","sh.jd.com","im-x.jd.com",
 "qiwei-front.jdl.com","app.geely.com","drive-m.quark.cn","drive-member.quark.cn","apigw.zzgqsh.com",
 "app.szhsbwc.top","api.wetalkapp.com","user-njs.yun.139.com","mrp.mcloud.139.com","m.mcloud.139.com",
 "api.bilibili.com","auth.alipan.com","auth.aliyundrive.com","www.doubao.com","bd-api.kuwo.cn",
 "gateway.kugou.com","scrm-b.zjian.net"]
# 只留每服务一个开关（Young 2026-12-31 定版）：无总开关、无本地存储开关，
# 默认抓到通知复制、多账号本地合并。QX 无参数，拆每服务独立资源启停。
SWITCHES = [("jd_enable","京东"),("geely_enable","吉利汽车"),("kkwp_enable","夸克网盘"),("gqsh_enable","锅圈食汇"),
 ("hshtl_enable","灰太狼"),("wt_enable","WeTalk"),("ydyp_enable","移动云盘"),("bilibili_enable","B站"),
 ("aliyun_enable","阿里云盘"),("doubao_enable","豆包"),("bodian_enable","波点音乐"),
 ("kugou_enable","酷狗概念版"),("wedome_enable","味多美")]
ARGS = ",".join(k for k,_ in SWITCHES)

def w(path, text):
    p = ROOT/path; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text); print(path, len(text))

# Loon
loon = [f"""#!name= CookieFresh 更新凭证
#!desc= {DESC}\\nV{VERSION} 26-12-31 09:40:00 只留每服务一个开关，QX 拆每服务独立资源
#!author= @WalterYang
#!homepage= https://github.com/WalterYang689/cookie-fresh
#!loon_version= 3.5.1(983)
#!date= 2026-12-31
#!version= {VERSION}
#!tag= 薅羊毛,凭证抓取

[Argument]
"""]
for k,name in SWITCHES:
    loon.append(f"{k} = switch,true,tag={name},desc={name+'凭证抓取'}\n")
loon.append("\n[Rule]\n\n# 京东长效凭证两域名放行，关插件自动恢复原拦截\nDOMAIN,sh.jd.com,DIRECT\nDOMAIN,im-x.jd.com,DIRECT\n\n[Script]\n")
arg_obj = "{" + ", ".join("${"+k+"}" for k,_ in SWITCHES) + "}"
for sw,name,phase,pat,body,note in RULES:
    loon.append(f'\n# {name}：{note}\n{phase} if ${{url}} ~= /{pat.replace("/","\\/")}/i then script("{SCRIPT}", {arg_obj}) with enable=true, tag="CookieFresh-{name}", timeout=30{", requires_body=true" if body else ""}\n')
loon.append("\n[MITM]\n\nhostname = " + ", ".join(HOSTS) + "\n")
w("loon/cookie-fresh.lpx", "".join(loon))

# Surge / Shadowrocket (同构)
def surge_like(ext, name):
    out = [f"""#!name=CookieFresh 更新凭证
#!desc={DESC} V{VERSION}
#!author=@WalterYang
#!arguments={','.join(k+':true' for k,_ in SWITCHES)}
#!arguments-desc=每服务一个开关，true 开 / false 关，关掉只跳过该服务

[Rule]
DOMAIN,sh.jd.com,DIRECT
DOMAIN,im-x.jd.com,DIRECT

[Script]
"""]
    arg = "&".join(f"{k}={{{{{{{k}}}}}}}" for k,_ in SWITCHES)
    for sw,nm,phase,pat,body,note in RULES:
        typ = "http-request" if phase=="request" else "http-response"
        out.append(f'CookieFresh-{nm} = type={typ},pattern={pat},script-path={SCRIPT},requires-body={"true" if body else "false"},timeout=30,argument="{arg}"\n')
    out.append("\n[MITM]\nhostname = %APPEND% " + ", ".join(HOSTS) + "\n")
    w(f"{name}/cookie-fresh.{ext}", "".join(out))
surge_like("sgmodule","surge")
surge_like("module","shadowrocket")

# Quantumult X：无参数开关，整包一条 + 每服务独立一条，
# 只想关某个服务就订阅独立条、不订整包（或整包里删该行），资源开关即服务开关
def qx_text(rules, hosts, title):
    out = [f"# CookieFresh 更新凭证 V{VERSION} {title}\n# {DESC}\n# QX 无参数：这条资源开=抓，关=不抓\n\n"]
    for sw,nm,phase,pat,body,note in rules:
        typ = ("script-request-body" if body else "script-request-header") if phase=="request" else ("script-response-body" if body else "script-response-header")
        out.append(f"# {nm}：{note}\n{pat} url {typ} {SCRIPT}\n")
    out.append("\nhostname = " + ", ".join(hosts) + "\n")
    return "".join(out)
w("quantumultx/cookie-fresh.snippet", qx_text(RULES, HOSTS, "整包"))
SVC_HOSTS = {
 "jd": ["api.m.jd.com","me-api.jd.com","plogin.m.jd.com","wq.jd.com","home.m.jd.com","sh.jd.com","im-x.jd.com","qiwei-front.jdl.com"],
 "geely": ["app.geely.com"], "kkwp": ["drive-m.quark.cn","drive-member.quark.cn"],
 "gqsh": ["apigw.zzgqsh.com"], "hshtl": ["app.szhsbwc.top"], "wt": ["api.wetalkapp.com"],
 "ydyp": ["user-njs.yun.139.com","mrp.mcloud.139.com","m.mcloud.139.com"],
 "bilibili": ["api.bilibili.com"], "aliyun": ["auth.alipan.com","auth.aliyundrive.com"],
 "doubao": ["www.doubao.com"], "bodian": ["bd-api.kuwo.cn"],
 "kugou": ["gateway.kugou.com"], "wedome": ["scrm-b.zjian.net"],
}
assert sorted(h for v in SVC_HOSTS.values() for h in v) == sorted(HOSTS), "SVC_HOSTS 与 HOSTS 不一致"
for sw,name in SWITCHES:
    svc = sw[:-7]  # jd_enable -> jd
    rules = [r for r in RULES if r[0] == svc]
    w(f"quantumultx/{svc}.snippet", qx_text(rules, SVC_HOSTS[svc], name))

# Stash
stash = [f"""name: CookieFresh 更新凭证
desc: {DESC} V{VERSION}
arguments-version: 1
arguments:
"""]
for k,name in SWITCHES:
    stash.append(f"  {k}:\n    type: switch\n    title: {name}\n    default: true\n")
stash.append("http:\n  mitm:\n" + "".join(f"    - {h}\n" for h in HOSTS) + "  script:\n")
arg_json = "{" + ",".join(f'"{k}":${{args.{k}|json}}' for k,_ in SWITCHES) + "}"
for sw,nm,phase,pat,body,note in RULES:
    stash.append(f"""    - name: capture
      match: {pat}
      type: {phase}
      require-body: {"true" if body else "false"}
      timeout: 30
      argument: '{arg_json}'
""")
stash.append(f"""script-providers:
  capture:
    url: {SCRIPT}
    interval: 86400
""")
w("stash/cookie-fresh.stoverride", "".join(stash))

# Egern
eg = [f"""name: CookieFresh 更新凭证
description: {DESC} V{VERSION}
author: "@WalterYang"
env_schema:
"""]
for k,name in SWITCHES:
    eg.append(f'  {k}:\n    name: {name}\n    options: ["true", "false"]\n    default_value: "true"\n')
eg.append("scriptings:\n")
for sw,nm,phase,pat,body,note in RULES:
    key = "http_request" if phase=="request" else "http_response"
    eg.append(f"""  - {key}:
      name: CookieFresh-{nm}
      match: "{pat.replace(chr(92), chr(92)*2)}"
      script_url: "{EGERN_SCRIPT}"
      body_required: {"true" if body else "false"}
      timeout: 30
""")
eg.append("mitm:\n  hostnames:\n" + "".join(f'    - "{h}"\n' for h in HOSTS))
w("egern/cookie-fresh.yaml", "".join(eg))
print("rules", len(RULES), "hosts", len(HOSTS))
