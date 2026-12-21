# tgpan-worker

基于 Telegram 的个人无限容量网盘，跑在 Cloudflare Pages 上。单文件 `_worker.js`，无构建步骤。

A personal, effectively unlimited file drive backed by Telegram, running on Cloudflare Pages. Single-file `_worker.js`, no build step.

## 原理 / How it works

```
浏览器 Browser
   │  上传分块 chunks / 下载 Range
   ▼
Cloudflare Pages Worker (_worker.js)
   │  Bot API sendDocument / getFile
   ▼
Telegram 私有频道 Private channel（文件分块存储 chunk storage）
Cloudflare D1（文件索引：短链、文件夹、分块 file_id / index）
```

- 上传：浏览器把文件切成不超过 19MB 的分块（自适应分块，6 并行），Worker 逐块转发到 Telegram 私有频道，D1 记录每块的 `file_id` / `message_id`。
  Upload: the browser splits files into ≤19MB chunks (adaptive sizing, 6 parallel); the Worker forwards each chunk to a private Telegram channel and indexes `file_id`/`message_id` in D1.
- 下载：短链 `/<4位码>` 打开下载页；普通下载由 Worker 按块顺序流式拼接；高速下载用 6 线程并行 Range 拉取后在浏览器拼装。
  Download: short link `/<4-char code>`; normal download streams chunks in order; fast download pulls 6 parallel Range segments and assembles in the browser.
- 为什么 19MB：Telegram Bot API `getFile` 下载上限 20MB，分块必须小于它。
  Why 19MB: the Bot API `getFile` download limit is 20MB, so chunks must stay below it.
- 入口是你的域名、存储在 Telegram，所以不需要直连 Telegram 也能传。
  The entry point is your own domain while storage lives in Telegram, so clients never talk to Telegram directly.

## 功能 / Features

- 登录优先界面（账号密码，环境变量配置，未配置则拒绝登录）
- 文件夹分类（单层）：新建/重命名/删除、移动文件、上传到指定文件夹
- 短链分享、过期时间、一次性下载、下载密码
- 上传实时速度/进度/剩余时间、取消上传并清理临时分块、失败自动重试
- 多线程高速下载（进度/速度/取消）、Range 断点续传
- 文件名搜索、按时间/大小/名称排序、手机端适配

## 部署 / Deploy

### 1. 创建 Telegram Bot
1. 在 Telegram 私聊 `@BotFather`，发送 `/newbot`
2. 按提示起显示名和以 `bot` 结尾的用户名
3. 保存返回的 Bot Token（不要提交到代码仓库）

### 2. 创建私有频道
1. 新建频道，设为私有（Private）
2. 频道资料 → 管理员 → 添加管理员，搜索你的 Bot 用户名并添加，至少开启「发布消息」权限
3. 在频道里发一条消息，转发给 `@userinfobot`，记下返回的频道 ID（`-100` 开头的负数）

### 3. 创建 Cloudflare Pages 项目和 D1
1. Cloudflare 后台 → Workers & Pages → Create → Pages → Upload assets（或用 Wrangler/API 直接上传），项目名自定
2. Workers & Pages → D1 → Create database，建一个数据库（如 `tgpan`）
3. Pages 项目 → Settings → Bindings → Add → D1 database：变量名填 `DB`，选择刚建的数据库

### 4. 配置环境变量
Pages 项目 → Settings → Variables and Secrets，逐项添加（Production 环境）：

| 变量名 | 类型 | 值 |
|---|---|---|
| `TG_TOKEN` | Secret | BotFather 给的 Bot Token |
| `TG_CHAT_ID` | Plain text | 频道 ID（-100 开头负数） |
| `AUTH_USER` | Plain text | 登录用户名（自定） |
| `AUTH_PASSWORD` | Secret | 登录密码（自定） |

### 5. 部署代码
把本仓库的 `_worker.js` 作为 Pages 项目的 `_worker.js`（高级模式）部署：直接上传、Wrangler `wrangler pages deploy`，或 Pages Direct Upload API 均可。改完环境变量后需要重新部署一次才生效。

### 6. 绑定域名（可选）
Pages 项目 → Custom domains 添加你的域名，并按提示在 DNS 服务商处加 CNAME 指向 Pages 项目分配的默认域名。

## 限制与风险 / Limits

- 速度：文件经 Cloudflare 转发到 Telegram，比对象存储慢；并行分块只能吃满你到 Cloudflare 的带宽。
- 免费额度：Workers/Pages 免费版有每日请求数与 CPU 限制，个人使用一般够，公开分享大流量可能超限。
- 账号风险：Bot 或频道被 Telegram 封禁，文件即丢失。不要当唯一备份，重要文件另存一份。
- 高速下载在浏览器内存拼装，超大文件（多 GB）请用普通下载。
- 一次性下载文件禁用多线程高速下载，防止提前失效。

## License

MIT
