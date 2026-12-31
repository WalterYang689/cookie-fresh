# CookieFresh 更新凭证 V1.1.0

抓取各 App 登录凭证，点击通知复制，再粘贴到薅不停对应脚本详情里续期。

**不直连任何面板。** 凭证只在本机通知、剪贴板和本地存储里，脚本不把凭证发到任何第三方服务器（抓取时只读你自己 App 发出的请求）。

## 订阅链接（按你用的 App 选一个）

| 客户端 | 订阅链接（当前版本 V1.1.0） |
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

1. 打开对应 App 进页面（见下表），抓到凭证会发通知「凭证已抓取」。
2. **点击通知**，凭证自动复制到剪贴板。
3. 打开薅不停对应脚本详情，点「粘贴续期」，粘贴保存。

多账号：切换账号后打开 App 抓一次自动追加，剪贴板装全部账号。
京东长效凭证（wskey）和快递小哥 unionId 会单独发一条通知复制，粘贴到对应位置。
Stash / 小火箭点击通知复制未经官方确认，复制不到时看脚本日志，凭证完整打印在日志里。

## 支持服务

| 服务 | 打开哪里抓 |
|---|---|
| 京东 | 进种豆得豆页抓全参数、进「我的」页下拉抓长效凭证；快递小哥 unionId 在微信小程序抽奖页签到抓 |
| 吉利汽车 | 进签到页 |
| 夸克网盘 | 进签到页 |
| 锅圈食汇 | 小程序进会员或任务中心 |
| 灰太狼 | 进「我的」 |
| WeTalk | 进「我的」 |
| 移动云盘 | 进首页；设备令牌进「签到领云朵」页领一次云朵补齐 |
| B站 | 打开任意页面 |
| 阿里云盘 | 打开停留几秒等登录态刷新 |
| 豆包 | Safari 打开 www.doubao.com 登录后进对话页（不要开豆包 App） |
| 波点音乐 | 进赚钱页 |
| 酷狗概念版 | 进任务中心 |
| 味多美 | 微信小程序进「我的/会员」页 |

每个服务一个开关，在插件/模块详情参数里关（Quantumult X 无参数：只订 `quantumultx/<服务>.snippet` 独立条，资源开关就是服务开关，见 GUIDE.md）。没有总开关，整插件停用在 App 里关插件/模块本身。

## 隐私说明

- 脚本只拦截上表服务的请求域名，读取登录凭证字段。
- 凭证去向只有三个：系统通知（点击复制）、剪贴板、本机本地存储（多账号合并用）。
- 不直连任何面板或服务器，不上传、不统计。源码全公开，可自行审计 `scripts/capture.js`。

## 参考

移动云盘抓取点 @TomCatXue MyCookieCenter；阿里云盘 @zqzess rule_for_quantumultX；
波点/酷狗 @yang7758258 ohhh_QL-Script；京东字段清单 @zhurui360-dot jd-ck-module（README 层面）。

版本与更新记录见 [CHANGELOG.md](CHANGELOG.md)。
