#!/usr/bin/env python3
"""由同一份规则表生成六客户端配置，防手工漂移。"""
import pathlib, json
ROOT = pathlib.Path(__file__).parent.parent
RAW = "https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main"
SCRIPT = f"{RAW}/scripts/capture.js"
EGERN_SCRIPT = f"{RAW}/scripts/egern.js"
VERSION = (ROOT/"VERSION").read_text().strip()
DESC = "抓到凭证发通知，点击通知复制，粘贴到薅不停续期；参数 haobuting_link 填薅不停专属链接后点击通知打开对应脚本页。不直连任何面板，凭证只在本机。"
LINK_DESC = "填自己的薅不停专属链接（https://…/?r=令牌）后，点击通知打开薅不停对应脚本页粘贴续期；不填点击通知复制，行为不变"

# (服务开关, 名称, phase, 正则, requires_body, 说明)
RULES = [
 ("jd","京东","request",r"^https://(api\.m|me-api|plogin\.m|wq|home\.m|sh|im-x)\.jd\.com/",True,"打开京东 App 逛一逛抓 cookie 和设备参数（差参数时进种豆得豆页补齐），进「我的」页下拉或「设置→账号与安全」抓长效凭证 wskey"),
 ("jd","京东快递小哥","request",r"^https://qiwei-front\.jdl\.com/jingxiaoge/lottery/(signIn|join)",True,"微信小程序京东快递小哥抽奖页签到/参与抽奖抓 unionId，30 分钟内再打开京东 App 抓一次 cookie 自动对号合并"),
 ("geely","吉利汽车","request",r"^https://app\.geely\.com/api/",False,"打开吉利汽车 App 刷新任意页面（接口带 token 即抓，不必进签到页）"),
 ("kkwp","夸克网盘","request",r"^https://drive-(m|member)\.quark\.cn/1/clouddrive/capacity/growth",False,"打开夸克网盘进签到页"),
 ("gqsh","锅圈食汇","request",r"^https://apigw\.zzgqsh\.com/mapp/req/customer\.(signInList|taskGroup)",False,"打开锅圈食汇小程序进签到页或任务中心"),
 ("hshtl","灰太狼","response",r"^https://app\.szhsbwc\.top/admin\.php/api/User/index",True,"打开灰太狼进「我的」"),
 ("wt","WeTalk","request",r"^https://api\.wetalkapp\.com/app/(queryBalanceAndBonus|getProfile|getInviteCode|queryInviteInfo)",True,"打开 WeTalk 进「我的」"),
 ("wt","WeTalk邀请码","response",r"^https://api\.wetalkapp\.com/app/getInviteCode",True,"进邀请页面自动记录"),
 ("ydyp","移动云盘","request",r"^https://user-njs\.yun\.139\.com/user/",False,"打开移动云盘进首页"),
 ("ydyp","移动云盘设备令牌","request",r"^https://(mrp|m)\.mcloud\.139\.com/ycloud/signin/page/receiveV3",True,"进「签到领云朵」页领一次云朵补齐"),
 ("bilibili","B站","request",r"^https://api\.bilibili\.com/",False,"打开哔哩哔哩 App 浏览或刷新任意页面"),
 ("aliyun","阿里云盘","response",r"^https://auth\.(alipan|aliyundrive)\.com/v2/account/token",True,"打开阿里云盘 App 等它自动刷新登录态时抓（长时间没打开更容易触发；没发通知就是本次没刷新，过会儿再打开试）"),
 ("doubao","豆包","request",r"^https://www\.doubao\.com/(chat(/|\?|$)|(\?|$))",False,"Safari 打开 www.doubao.com 登录后进对话页"),
 ("bodian","波点音乐","request",r"^https://bd-api\.kuwo\.cn/api/advert/earning/h5/",False,"打开波点音乐进赚钱页"),
 ("kugou","酷狗概念版","request",r"^https://gateway\.kugou\.com/yutc/youth/",False,"打开酷狗概念版进任务中心"),
 ("lc","莱充","request",r"^https://saas\.laichon\.com/api/app/",False,"打开莱充小程序进积分任务页"),
 ("miniso","名创优品","request",r"^https://member-center\.miniso\.com/userinfo/userinfo/GetUserInfoV3",False,"打开名创优品小程序进会员页"),
 ("t3","T3打车","request",r"^https://passenger\.t3go\.cn/",True,"打开 T3 出行 App 或小程序进省钱中心"),
 ("t3","T3打车登录","response",r"^https://passenger\.t3go\.cn/.*(wpn/checkLogin|login/loginThirdMini)",True,"T3 登录响应补续期凭证"),
 ("xmh","飞鹤星妈会","response",r"^https://momclub\.feihe\.com/capis/c/user/memberInfo",True,"打开飞鹤星妈会小程序进首页"),
 ("xxyx","晓晓优选","response",r"^https://xxyx-client-api\.xiaoxiaoyouxuan\.com/my/",True,"打开晓晓优选 App 进「我的」"),
 ("xyhm","西亚和美","response",r"^https://vip\.bcjxh\.com/api/member/card/",True,"打开西亚和美小程序进「我的/会员中心」"),
 ("wmbwc","歪麦","response",r"^https://wmapp-api\.waimaimingtang\.com/api/api/v2/user/api_user_info_one/",True,"打开歪麦 App 进「我的」"),
 ("tuhu","途虎养车","request",r"^https://((cl|mkt|shop)-gateway\.tuhu\.cn/|api\.tuhu\.cn/User/(GetMemberSignInInfoAsync|GetRightsList|GetUserCurrentAndNextGradeInfo))",False,"打开途虎养车小程序进「我的」或积分中心"),
 ("haidilao","海底捞","request",r"^https://superapp-public\.kiwa-tech\.com/activity/wxapp/signin/(query|querySite|querySwitch|queryFragment|signin)",False,"打开海底捞小程序进「我的」签到入口"),
 ("haidilao","海底捞登录","response",r"^https://superapp-public\.kiwa-tech\.com/api/gateway/login/center/login/wechatLogin",True,"海底捞小程序登录响应一次抓齐"),
 ("hellobike","哈啰出行","request",r"^https://api\.hellobike\.com/",True,"打开哈啰小程序进福利中心"),
 ("opple","欧普照明","request",r"^https://kfscrm\.opple\.com/opple/scrm/",False,"打开欧普照明小程序进会员页"),
 ("lhtj","龙湖天街","request",r"^https://gw2c-hw-open\.longfor\.com/",False,"打开龙湖天街 App 会员页停留几秒，不用找签到入口"),
 ("pdd","拼多多","request",r"^https://(m\.pinduoduo\.net/proxy/api/api/brand-(burberry|sega)/|mobile\.yangkeduo\.com/(garden|proxy/api/api/manor))",False,"打开拼多多进百亿补贴会员页或多多果园，日常浏览不触发"),
 ("pupu","朴朴超市","response",r"^https://cauth\.pupuapi\.com/clientauth/user/society/miniapp/silent_login/",True,"退出重新登录朴朴小程序时抓，免登打开不抓"),
 ("wedome","味多美","response",r"^https://scrm-b\.zjian\.net/api/member/(minaLogin|find)",True,"微信小程序「味多美」进「我的/会员」页"),
]
HOSTS = ["api.m.jd.com","me-api.jd.com","plogin.m.jd.com","wq.jd.com","home.m.jd.com","sh.jd.com","im-x.jd.com",
 "qiwei-front.jdl.com","app.geely.com","drive-m.quark.cn","drive-member.quark.cn","apigw.zzgqsh.com",
 "app.szhsbwc.top","api.wetalkapp.com","user-njs.yun.139.com","mrp.mcloud.139.com","m.mcloud.139.com",
 "api.bilibili.com","auth.alipan.com","auth.aliyundrive.com","www.doubao.com","bd-api.kuwo.cn",
 "gateway.kugou.com","saas.laichon.com","member-center.miniso.com","passenger.t3go.cn","momclub.feihe.com","xxyx-client-api.xiaoxiaoyouxuan.com","vip.bcjxh.com","wmapp-api.waimaimingtang.com","api.tuhu.cn","cl-gateway.tuhu.cn","mkt-gateway.tuhu.cn","shop-gateway.tuhu.cn","superapp-public.kiwa-tech.com","api.hellobike.com","kfscrm.opple.com","gw2c-hw-open.longfor.com","m.pinduoduo.net","mobile.yangkeduo.com","cauth.pupuapi.com","scrm-b.zjian.net"]
# 只留每服务一个开关（Young 2026-12-31 定版）：无总开关、无本地存储开关，
# 默认抓到通知复制、多账号本地合并。QX 无参数，拆每服务独立资源启停。
SWITCHES = [("jd_enable","京东","京东 App 逛一逛+我的页下拉"),("geely_enable","吉利汽车","吉利汽车 App 刷新任意页面"),
 ("kkwp_enable","夸克网盘","夸克网盘签到页"),("gqsh_enable","锅圈食汇","锅圈小程序签到页或任务中心"),
 ("hshtl_enable","灰太狼","灰太狼「我的」页"),("wt_enable","WeTalk","WeTalk「我的」页"),
 ("ydyp_enable","移动云盘","移动云盘首页+签到领云朵"),("bilibili_enable","B站","哔哩哔哩 App 任意页面"),
 ("aliyun_enable","阿里云盘","阿里云盘等登录态刷新"),("doubao_enable","豆包","Safari 豆包网页版对话页"),
 ("bodian_enable","波点音乐","波点音乐赚钱页"),("kugou_enable","酷狗概念版","酷狗概念版任务中心"),
 ("lc_enable","莱充","莱充小程序积分任务页"),("miniso_enable","名创优品","名创优品小程序会员页"),
 ("t3_enable","T3打车","T3 省钱中心"),("xmh_enable","飞鹤星妈会","飞鹤星妈会小程序首页"),
 ("xxyx_enable","晓晓优选","晓晓优选 App 我的页"),("xyhm_enable","西亚和美","西亚和美小程序会员中心"),
 ("wmbwc_enable","歪麦","歪麦 App 我的页"),("tuhu_enable","途虎养车","途虎小程序我的/积分中心"),
 ("haidilao_enable","海底捞","海底捞小程序签到入口"),("hellobike_enable","哈啰出行","哈啰小程序福利中心"),
 ("opple_enable","欧普照明","欧普照明小程序会员页"),("lhtj_enable","龙湖天街","龙湖天街 App 会员页"),
 ("pdd_enable","拼多多","拼多多百亿补贴/果园"),("pupu_enable","朴朴超市","朴朴小程序重新登录"),
 ("wedome_enable","味多美","味多美小程序我的/会员页")]
ARGS = ",".join(k for k,_,_ in SWITCHES)

def w(path, text):
    p = ROOT/path; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text); print(path, len(text))

# Loon
loon = [f"""#!name= CookieFresh 更新凭证
#!desc= {DESC}\\nV{VERSION} 26-12-31 12:00:00 新增莱充/名创/T3/飞鹤/晓晓/西亚/歪麦/途虎/海底捞/哈啰/欧普/龙湖/拼多多/朴朴抓取，YYB 故障时自己抓了粘贴续期
#!author= @WalterYang
#!homepage= https://github.com/WalterYang689/cookie-fresh
#!loon_version= 3.5.1(983)
#!date= 2026-12-31
#!version= {VERSION}
#!tag= 薅羊毛,凭证抓取

[Argument]
"""]
loon.append(f'\nhaobuting_link = input,"",tag=薅不停专属链接,desc={LINK_DESC}\n')
for k,name,where in SWITCHES:
    loon.append(f"\n{k} = switch,true,tag={name},desc={where+'抓'}\n")
loon.append("\n[Rule]\n\n# 京东长效凭证两域名放行，关插件自动恢复原拦截\nDOMAIN,sh.jd.com,DIRECT\nDOMAIN,im-x.jd.com,DIRECT\n\n[Script]\n")
arg_obj = "{" + ", ".join("${"+k+"}" for k,_,_ in SWITCHES) + ", ${haobuting_link}}"
for sw,name,phase,pat,body,note in RULES:
    loon.append(f'\n# {name}：{note}\n{phase} if ${{url}} ~= /{pat.replace("/","\\/")}/i then script("{SCRIPT}", {arg_obj}) with enable=true, tag="CookieFresh-{name}", timeout=30{", requires_body=true" if body else ""}\n')
loon.append("\n[MITM]\n\nhostname = " + ", ".join(HOSTS) + "\n")
w("loon/cookie-fresh.lpx", "".join(loon))

# Surge / Shadowrocket (同构)
def surge_like(ext, name):
    out = [f"""#!name=CookieFresh 更新凭证
#!desc={DESC} V{VERSION}
#!author=@WalterYang
#!arguments={','.join(k+':true' for k,_,_ in SWITCHES)},haobuting_link:
#!arguments-desc=每服务一个开关，true 开 / false 关，关掉只跳过该服务；haobuting_link 填薅不停专属链接（https://…/?r=令牌），填了点击通知打开薅不停对应脚本页（点击不再复制，凭证看日志），不填点击通知复制

[Rule]
DOMAIN,sh.jd.com,DIRECT
DOMAIN,im-x.jd.com,DIRECT

[Script]
"""]
    arg = "&".join(f"{k}={{{{{{{k}}}}}}}" for k,_,_ in SWITCHES) + "&haobuting_link={{{haobuting_link}}}"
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
    out = [f"# CookieFresh 更新凭证 V{VERSION} {title}\n# {DESC}\n# QX 无参数：这条资源开=抓，关=不抓\n# 薅不停专属链接（可选）：QX 无参数界面，把链接写入持久化键 haobuting_link（BoxJS 等），或本地副本脚本地址后加 #haobuting_link=<链接>；填了点击通知复制并打开薅不停对应脚本页\n\n"]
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
 "kugou": ["gateway.kugou.com"],
 "lc": ["saas.laichon.com"], "miniso": ["member-center.miniso.com"], "t3": ["passenger.t3go.cn"],
 "xmh": ["momclub.feihe.com"], "xxyx": ["xxyx-client-api.xiaoxiaoyouxuan.com"], "xyhm": ["vip.bcjxh.com"],
 "wmbwc": ["wmapp-api.waimaimingtang.com"],
 "tuhu": ["api.tuhu.cn","cl-gateway.tuhu.cn","mkt-gateway.tuhu.cn","shop-gateway.tuhu.cn"],
 "haidilao": ["superapp-public.kiwa-tech.com"], "hellobike": ["api.hellobike.com"],
 "opple": ["kfscrm.opple.com"], "lhtj": ["gw2c-hw-open.longfor.com"],
 "pdd": ["m.pinduoduo.net","mobile.yangkeduo.com"], "pupu": ["cauth.pupuapi.com"],
 "wedome": ["scrm-b.zjian.net"],
}
assert sorted(h for v in SVC_HOSTS.values() for h in v) == sorted(HOSTS), "SVC_HOSTS 与 HOSTS 不一致"
for sw,name,_ in SWITCHES:
    svc = sw[:-7]  # jd_enable -> jd
    rules = [r for r in RULES if r[0] == svc]
    w(f"quantumultx/{svc}.snippet", qx_text(rules, SVC_HOSTS[svc], name))

# Stash
stash = [f"""name: CookieFresh 更新凭证
desc: {DESC} V{VERSION}
arguments-version: 1
arguments:
"""]
stash.append(f"  haobuting_link:\n    type: input\n    title: 薅不停专属链接\n    description: {LINK_DESC}\n")
for k,name,_ in SWITCHES:
    stash.append(f"  {k}:\n    type: switch\n    title: {name}\n    default: true\n")
stash.append("http:\n  mitm:\n" + "".join(f"    - {h}\n" for h in HOSTS) + "  script:\n")
arg_json = "{" + ",".join(f'"{k}":${{args.{k}|json}}' for k,_,_ in SWITCHES) + ',"haobuting_link":${args.haobuting_link|json}}'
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
eg.append(f'  haobuting_link:\n    name: 薅不停专属链接\n    description: "{LINK_DESC}"\n')
for k,name,_ in SWITCHES:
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
