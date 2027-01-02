# CookieFresh 更新凭证 V1.5.0

抓取各 App 登录凭证续期到薅不停：填了薅不停专属链接自动上传，不用去网页粘贴；没填点击通知复制，再粘贴到薅不停对应脚本详情。支持 27 个服务：平时自动续期的（莱充、名创、T3、飞鹤、晓晓、西亚、歪麦、途虎、海底捞、哈啰、欧普、龙湖、拼多多、朴朴等）自动续期故障时，也能自己抓了上传/粘贴兜底。

**凭证只发往你自己填的薅不停专属链接域名**，不发任何第三方服务器；没填链接时凭证只在本机通知、剪贴板和本地存储里（抓取时只读你自己 App 发出的请求）。

## 订阅链接（按你用的 App 选一个）

| 客户端 | 订阅链接（当前版本 V1.5.0） |
|---|---|
| Loon | https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main/loon/cookie-fresh.lpx |
| Surge | https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main/surge/cookie-fresh.sgmodule |
| Quantumult X | https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main/quantumultx/cookie-fresh.snippet |
| Shadowrocket（小火箭） | https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main/shadowrocket/cookie-fresh.module |
| Stash | https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main/stash/cookie-fresh.stoverride |
| Egern | https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main/egern/cookie-fresh.yaml |

一键导入（手机上点）：

- Loon：`loon://import?plugin=https%3A%2F%2Fraw.githubusercontent.com%2FWalterYang689%2Fcookie-fresh%2Fmain%2Floon%2Fcookie-fresh.lpx`
- Surge：`surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2FWalterYang689%2Fcookie-fresh%2Fmain%2Fsurge%2Fcookie-fresh.sgmodule`
- Shadowrocket：`shadowrocket://install?module=https://raw.githubusercontent.com/WalterYang689/cookie-fresh/main/shadowrocket/cookie-fresh.module`
- Stash：`stash://install-override?url=https%3A%2F%2Fraw.githubusercontent.com%2FWalterYang689%2Fcookie-fresh%2Fmain%2Fstash%2Fcookie-fresh.stoverride`

Quantumult X 一键导入：`quantumult-x:///add-resource?remote-resource=%7B%22rewrite_remote%22%3A%5B%22https%3A%2F%2Fraw.githubusercontent.com%2FWalterYang689%2Fcookie-fresh%2Fmain%2Fquantumultx%2Fcookie-fresh.snippet%2C%20tag%3DCookieFresh%22%5D%7D`
Egern 一键导入：`egern:/modules/new?name=CookieFresh&url=https%3A%2F%2Fraw.githubusercontent.com%2FWalterYang689%2Fcookie-fresh%2Fmain%2Fegern%2Fcookie-fresh.yaml`

加到哪个 App 的哪个位置，见 [GUIDE.md](GUIDE.md)（每客户端一句话）。抓不到先查 MITM 开没开、证书装没装并完全信任。

## 怎么用

1. 打开对应 App 进页面（见下表），抓到凭证会发通知报状态。
2. **填了薅不停专属链接**：凭证自动上传，通知显示「状态：上传完成」，什么都不用做。上传失败通知会提示点击复制、打开薅不停粘贴保存兜底。
3. **没填链接**：点击通知复制凭证，打开薅不停对应脚本详情，点「粘贴续期」粘贴保存。

**薅不停专属链接（可选，推荐填）**：在插件/模块参数 `haobuting_link` 里粘贴你自己的薅不停专属链接（形如 `https://…/?r=令牌`，在薅不停「我的」里复制），抓到凭证**自动上传薅不停**，不用去网页粘贴（网页粘贴入口照常能用）。不填点击通知复制手动粘贴；填错格式不上传，通知里会提示检查参数并可复制粘贴。

- Quantumult X 无参数界面，把链接写入持久化键 `haobuting_link`（BoxJS 等工具），或本地副本脚本地址后加 `#haobuting_link=<链接>`。
- Surge / Egern / Stash / Shadowrocket（小火箭）：自动上传照常；只有上传失败需要手动粘贴时，点击动作单选的客户端点通知打开薅不停，凭证在脚本日志里复制。

京东已有长效 cookie 时抓到短效 cookie 不覆盖、保留现有的，通知会提示建议继续使用现有的，什么都不用做。
多账号：多数服务切换账号后打开 App 抓一次自动追加，上传/复制装全部账号；锅圈食汇分不清账号，靠插件参数槽位区分（默认槽位 1，第二个账号先把槽位改成 2 再抓）。
快递小哥 unionId 先在小程序抽奖页抓到缓存，30 分钟内再打开京东 App 抓一次 cookie，会自动对号合并进附带凭证通知复制。
Stash / 小火箭点击通知复制未经官方确认，复制不到时看脚本日志，凭证完整打印在日志里。

## 支持服务

| 服务 | 打开哪里抓 |
|---|---|
| <img src="icon/jd.jpg" width="28"> 京东 | 打开京东 App 逛一逛抓 cookie 和设备参数（差参数时进种豆得豆页补齐），进「我的」页下拉或「设置→账号与安全」抓长效凭证 wskey；快递小哥 unionId 在微信小程序抽奖页签到/参与抽奖抓，30 分钟内再打开京东 App 对号合并 |
| <img src="icon/geely.png" width="28"> 吉利汽车 | 打开吉利汽车 App 刷新任意页面（接口带 token 即抓，不必进签到页） |
| <img src="icon/kkwp.png" width="28"> 夸克网盘 | 进签到页 |
| <img src="icon/gqsh.png" width="28"> 锅圈食汇 | 微信小程序进签到页或任务中心 |
| <img src="icon/hshtl.jpg" width="28"> 灰太狼 | 进「我的」 |
| <img src="icon/wt.png" width="28"> WeTalk | 进「我的」等余额加载完成 |
| <img src="icon/ydyp.png" width="28"> 移动云盘 | 打开 App 首页停留几秒抓登录凭证；设备令牌进「签到领云朵」页领一次云朵补齐 |
| <img src="icon/bilibili.png" width="28"> B站 | 打开哔哩哔哩 App 浏览或刷新任意页面 |
| <img src="icon/aliyunpan.png" width="28"> 阿里云盘 | 打开 App 等它自动刷新登录态时抓（长时间没打开更容易触发；没发通知就是本次没刷新，过会儿再打开试） |
| <img src="icon/doubao.png" width="28"> 豆包 | Safari 打开 www.doubao.com 登录后进对话页（不要开豆包 App） |
| <img src="icon/bodian.png" width="28"> 波点音乐 | 进赚钱页 |
| <img src="icon/kugou.png" width="28"> 酷狗概念版 | 进任务中心 |
| <img src="icon/lc.png" width="28"> 莱充 | 微信小程序进积分任务页 |
| <img src="icon/miniso.png" width="28"> 名创优品 | 微信小程序进会员页 |
| <img src="icon/t3.png" width="28"> T3打车 | 打开 T3 出行 App 或小程序进省钱中心（登录时也会补抓续期凭证） |
| <img src="icon/xmh.png" width="28"> 飞鹤星妈会 | 微信小程序进首页 |
| <img src="icon/xxyx.png" width="28"> 晓晓优选 | 打开晓晓优选 App 进「我的」 |
| <img src="icon/xyhm.png" width="28"> 西亚和美 | 微信小程序进「我的/会员中心」 |
| <img src="icon/wmbwc.jpg" width="28"> 歪麦 | 打开歪麦 App 进「我的」（复制内容含提现参数模板，填过支付密码的别外传） |
| <img src="icon/tuhu.png" width="28"> 途虎养车 | 微信小程序进「我的」或积分中心（附带 blackbox 单独一条通知复制） |
| <img src="icon/haidilao.png" width="28"> 海底捞 | 微信小程序进「我的」签到入口（重新登录时一次抓齐） |
| <img src="icon/hellobike.png" width="28"> 哈啰出行 | 微信小程序进福利中心 |
| <img src="icon/opple.png" width="28"> 欧普照明 | 微信小程序进会员页 |
| <img src="icon/lhtj.png" width="28"> 龙湖天街 | 打开龙湖天街 App 会员页停留几秒，不用找签到入口 |
| <img src="icon/pdd.jpg" width="28"> 拼多多 | 打开拼多多进百亿补贴会员页或多多果园（日常浏览不触发；单账号） |
| <img src="icon/pupu.jpg" width="28"> 朴朴超市 | 退出重新登录朴朴小程序时抓（免登打开不抓，平时不用打开） |
| <img src="icon/wedome.png" width="28"> 味多美 | 微信小程序进「我的/会员」页（抓的是长期有效的会员标识，抓一次粘贴即可，不用反复续） |

每个服务一个开关，在插件/模块详情参数里关；`haobuting_link` 是薅不停专属链接参数（见上）（Quantumult X 无参数：只订 `quantumultx/<服务>.snippet` 独立条，资源开关就是服务开关，见 GUIDE.md）。没有总开关，整插件停用在 App 里关插件/模块本身。

## 隐私说明

- 脚本只拦截上表服务的请求域名，读取登录凭证字段。
- 凭证去向只有三个：系统通知（点击复制）、剪贴板、本机本地存储（多账号合并用）。
- 不直连任何面板或服务器，不上传、不统计。源码全公开，可自行审计 `scripts/capture.js`。

## 参考

移动云盘抓取点 @TomCatXue MyCookieCenter；阿里云盘 @zqzess rule_for_quantumultX；
波点/酷狗/哈啰/欧普 @yang7758258 ohhh_QL-Script；途虎/海底捞 @MaYIHEI paperclip；京东字段清单 @zhurui360-dot jd-ck-module（README 层面）。

版本与更新记录见 [CHANGELOG.md](CHANGELOG.md)。
