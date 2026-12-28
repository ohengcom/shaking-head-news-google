# Shaking Head News · 摇头新闻（Google Cloud 原生独立版）

边看每日简报（60s）、全网热榜、AI / IT 资讯与个人 RSS 订阅，边通过轻柔页面旋转提醒打断久坐与固定阅读姿势。

> **免责声明**：本工具仅为轻量阅读姿势提醒，非医疗器械，不构成任何医疗建议。系统开启“减少动态效果（prefers-reduced-motion）”时默认自动暂停旋转。

## 架构概览

- **框架**：Next.js `16.5.3`（App Router, `output: 'standalone'`, SSR）+ React `19.3.1` + TypeScript `6.0.3`
- **样式与组件**：Tailwind CSS `4.3.5`（Editorial Soft UI Evolution 亮/暗双模式令牌 + 分层阴影）+ Radix UI 原语 + 原生 `<dialog>` 移动端抽屉 + 纯 CSS 合成层倾斜 + 零依赖渐变无障碍 SVG 图表 + `lucide-react` + 自托管 `@fontsource/manrope`
- **托管平台**：Google Cloud Run（Starter Tier：`--runtime nodejs24 --no-build --max=1 --no-cpu-boost`）
- **身份认证**：Firebase Authentication（Google 登录，桌面 Popup / 移动端与拦截降级 Redirect）
- **云端同步**：Cloud Firestore（Web 客户端 SDK + `writeBatch` + `firestore.rules` UID 隔离；按需 `getDoc`/`setDoc` + 2 秒防抖 + 等时间戳跳过重复写入，不使用 `onSnapshot` 常驻监听）
- **服务端聚合与 RSS 代理**：Node.js Route Handlers（`GET /api/home`、`GET /api/board/[key]`、`POST /api/rss/fetch`），内置 LRU+TTL 内存缓存、陈旧缓存兜底、in-flight 并发合并、Cloud Run 末尾 IP 抗伪造限流、跨站校验与严格 SSRF 防护

## 环境变量说明

复制 `.env.example` 为 `.env.local`（仅本地开发测试使用；留空时应用自动以**本地访客模式**完整运行）：

```bash
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_DATABASE_ID=shn-google-db
```

以下为**仅服务端**可选环境变量（严禁添加 `NEXT_PUBLIC_` 前缀，仅在 Next.js 服务端聚合模块 `src/lib/server/aggregator.ts` 读取）：

```bash
SIXTY_S_WORKER_ENABLED=true
SIXTY_S_WORKER_BASE_URL=https://60s.oheng.com/v3
SIXTY_S_WORKER_API_KEY=
```

默认开启并使用部署者自托管完整版 `60s` Worker（`https://60s.oheng.com/v3`，配合 `SIXTY_S_WORKER_API_KEY` 发送 `X-60s-Api-Key`，同时兼容 `HOT_LIST_API_BASE_URL` / `HOT_LIST_API_KEY` 别名）作为全频道优先数据源（`60s`、`ai-news?all=true`、`weibo`、`bili`、`zhihu`、`baidu/hot`、`toutiao`、`douyin`、`quark`、`history`、`it-news` 全部优先请求 Worker），任意请求失败/非 200/超时/空数据时自动静默回退公开直连源。设为 `SIXTY_S_WORKER_ENABLED=false` 可一键关闭 Worker 并完全直走公开源。

### Cloud Run `--no-build` 运行时注入机制

根布局 `src/app/layout.tsx` 启用 `dynamic = 'force-dynamic'`，每次请求在容器运行时读取 `process.env.NEXT_PUBLIC_FIREBASE_*`，安全转义（`<` → `\u003c`）后注入 `window.__FIREBASE_RUNTIME_CONFIG__`。因此部署阶段修改 Cloud Run 环境变量无需重新执行 `next build` 即可立即生效。

## 本地开发与验证

```bash
pnpm install
pnpm dev              # 启动开发服务器
pnpm run type-check   # TypeScript 严格检查
pnpm run lint         # ESLint 10 Flat Config 检查
pnpm run test         # Vitest 离线单元测试
```

## Linux Standalone 构建与直传部署

> **重要**：严禁将 Windows 编译的 `node_modules` 或 `.next/standalone` 上传到 Linux Cloud Run。请在 Linux 环境中构建后再部署。

```bash
# 1. 在 Linux 环境安装依赖并构建
pnpm install --frozen-lockfile
pnpm run build

# 2. 整理 standalone 完整产物（复制 .next/static、public 并生成/校验 package.json）
pnpm run prepare:standalone

# 3. 本地冒烟测试
PORT=8080 HOSTNAME=0.0.0.0 node .next/standalone/server.js
# 校验 GET /healthz 与 GET /api/healthz 返回 200

# 4. 部署：进入 .next/standalone 目录作为直传根目录执行 --no-build 部署
cd .next/standalone
# 参数对齐 Starter Tier：--runtime nodejs24 --no-build --max=1 --no-cpu-boost
```

`.next/standalone` 目录已自带精简 `node_modules`、`server.js`、`.next/static`、`public/` 与最小 `package.json`。

## 健康检查与主要路由

- `GET /healthz` / `GET /api/healthz`：返回 `{ "ok": true, "service": "shaking-head-news-google" }`
- `GET /api/home`：并发聚合每日简报（60s）、AI/IT 资讯、微博/B站/知乎热榜（支持 `?refresh=1`）
- `GET /api/board/[key]`：热榜分类（`weibo`、`bili`、`zhihu`、`baidu`、`toutiao`、`douyin`、`quark`、`history`、`it-news`）
- `POST /api/rss/fetch`：带严格 SSRF 防护的自定义 RSS/Atom 代理解析（仅 HTTPS、DNS 全记录校验、重定向逐跳复检、1 MiB 限制）
- `/`：首页阅读视图；`/stats`：阅读统计；`/settings`：旋转、外观、RSS/OPML 与云同步；`/about`：关于与技术栈说明


## 版本与变更记录

- 当前版本：`2026.12.28`（与 Vercel 版、Cloudflare 版统一采用 `YYYY.MM.DD` 日历版本号，详见 [CHANGELOG.md](./CHANGELOG.md)）

## License

MPL-2.0（与 Shaking Head News 既有开源版本一致；热榜解析思路参考 MIT 协议开源项目 vikiboss/60s）。


## 线上实例（Google Cloud Starter Tier 免绑卡部署）

- 主入口：https://shn-news.cloud.run
- 默认地址：https://shn-google-148192223707.us-east1.run.app
- 健康检查接口：`/api/healthz`（注意 `*.run.app` 根路径 `/healthz` 为 Google 前端保留返回 404）
- 认证与数据库：Firebase Authentication Google Sign-In + 命名 Firestore 数据库 `shn-google-db`（规则见 `firestore.rules`，环境变量 `NEXT_PUBLIC_FIREBASE_DATABASE_ID` 指定）。
