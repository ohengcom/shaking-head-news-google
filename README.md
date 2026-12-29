# Shaking Head News · 摇头新闻（Google Cloud · Desktop Neck Lab v2）

面向桌面固定显示器的 **3 分钟循证颈眼微休息实验室**：固定显示器外框不动，由视觉锚点与双视角矢量动作图引导慢转头、深层颈肌激活（下巴水平后缩 Chin Tuck + 肩胛后缩）与侧倾放松，**停稳后再呈现 0° 水平清晰简报**（中文每日 60s / 英文 BBC Top Stories + NPR 兜底），收尾以 **20 秒真离屏远眺 + 零资源 Web Audio 轻柔提示音** 形成护眼闭环，并内置 **10°–20° 经典静态倾斜对比模式**。

> **免责声明**：本应用基于 Mayo Clinic、Cleveland Clinic、NHS、AOA、OSHA、Cochrane 与 JOSPT 等公开权威健康指南提供日常办公微休息参考，非医疗器械，不构成医疗诊断或治疗建议。系统开启“减少动态效果（prefers-reduced-motion）”时自动关闭平滑位移与倾斜；如有疼痛、手麻或头晕请立即按 `Esc` 停止并参阅 `/guide` 红旗警示。

## 架构概览

- **框架**：Next.js `16.5.3`（App Router, `output: 'standalone'`, SSR）+ React `19.3.1` + TypeScript `6.0.3`
- **Desktop Neck Lab v2 核心体验**：
  - **固定参照舞台**（`src/components/lab/neck-lab-stage.tsx`）：纯函数时间线引擎 `src/lib/routine-engine.ts` 强制保障转场期隐藏正文（`showReadingText === false`），配合旋转外接盒数学零裁切公式与三档显示器 EOR 校准（13"–16" 笔记本 / 22"–27" 标准屏 / 32"+ 带鱼屏 `<35°` 安全钳制）。
  - **权威溯源与双语指南**（`src/data/authority-exercises.ts` & `/guide`）：完整中英双语 7 动作库、4 类刻意排除的禁忌动作、5 条红旗警示、OSHA/AOA 工位自检与 20 篇严格 HTTPS 官方文献。
  - **零插件护眼与提醒**：零资源 Web Audio API 合成提示音（`src/lib/sound-cues.ts`）、可选 Document Picture-in-Picture 悬浮微休小窗（`src/lib/pip-companion.ts`，不支持时优雅降级至标签页标题倒计时）以及无焦虑本机体感微投票（`src/lib/lab-storage.ts`）。
- **样式与组件**：Tailwind CSS `4.3.5`（Editorial Soft UI Evolution 亮/暗双模式令牌 + 分层阴影）+ Radix UI 原语 + 原生 `<dialog>` 移动端抽屉 + 原生 `<details>` 渐进展开 + 纯 CSS 合成层变换 + `lucide-react` + 自托管 `@fontsource/manrope`
- **托管平台**：Google Cloud Run（Starter Tier：`--runtime nodejs24 --no-build --max=1 --no-cpu-boost`）
- **服务端聚合与安全底座**：Node.js Route Handlers（`GET /api/brief?lang=zh|en` 及兼容保留的 `/api/home`、`/api/board/[key]`、`/api/rss/fetch`），内置 LRU+TTL 内存缓存、陈旧缓存兜底、in-flight 并发合并、Cloud Run 末尾 IP 抗伪造限流、跨站校验与严格 SSRF 防护；完整保留 Firebase Auth 与按 UID 隔离的 Firestore 规则资产以便后续平滑扩展。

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
- `GET /api/brief?lang=zh|en`：Desktop Neck Lab v2 双语简报接口；`zh` 优先拉取自托管 `60s` Worker 并静默回退静态镜像，`en` 经严格 SSRF 校验拉取 BBC Top Stories RSS 并静默回退 NPR Top News RSS（最多 12 条，支持 `?refresh=1` 与 30s 刷新冷却）
- `/`：Desktop Neck Lab v2 `100dvh` 极简纸感全视口无滚动画布（单条 48px 顶栏 + 设置抽屉 + 今日简报阅读抽屉 + `F` 一键真全屏模式）
- `/guide`：中英双语《科学放松指南 / The Science Behind》（原则、4 禁忌、5 红旗、工位自检、7 动作全库与 20 篇官方文献）
- `/about`：关于与技术栈说明
- 兼容保留路由（未暴露在主导航，底层代码与测试完整保留）：`GET /api/home`、`GET /api/board/[key]`、`POST /api/rss/fetch`、`/stats`、`/settings`


## 版本与变更记录

- 当前版本：`2026.12.29`（Desktop Neck Lab v2；与 Vercel 版、Cloudflare 版统一采用 `YYYY.MM.DD` 日历版本号，详见 [CHANGELOG.md](./CHANGELOG.md)）

## License

MPL-2.0（与 Shaking Head News 既有开源版本一致；热榜解析思路参考 MIT 协议开源项目 vikiboss/60s）。


## 线上实例（Google Cloud Starter Tier 免绑卡部署）

- 主入口：https://shn-news.cloud.run
- 默认地址：https://shn-google-148192223707.us-east1.run.app
- Cloud Run 服务：`shn-google`（项目 `tensile-bindery-s4flp`、区域 `us-east1`、运行时 `nodejs24`、`--no-build --run-upload --max=1 --no-cpu-boost`）
- 健康检查接口：`/api/healthz`（注意 `*.run.app` 根路径 `/healthz` 为 Google 前端保留返回 404）
- 认证与数据库：Firebase Authentication Google Sign-In + 命名 Firestore 数据库 `shn-google-db`（Enterprise 引擎免费层 `freeTier: true`，规则见 `firestore.rules`，环境变量 `NEXT_PUBLIC_FIREBASE_DATABASE_ID` 指定）。
