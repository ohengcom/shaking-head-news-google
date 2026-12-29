# Shaking Head News（Google Cloud 版）— Google 官方推荐最佳实践与架构基线

> 文档版本：2026-12-28（全部依据实时核对的 Google 官方文档、Modern Web Guidance 规范、npm Registry 实际发布版本与 peerDependencies 编写）
> 适用范围：Shaking Head News 部署在 Google Cloud 的独立版本（第三版，独立于 Vercel 版与 Cloudflare 版）
> 用户核心约束：**所有组件、依赖和存储均放在 Google 环境与服务上，使用谷歌官方支持的最新依赖与最新 UI；不混用、不借用 Cloudflare 的任何组件、版本、账号资产或绑定。**

---

## 0. 边界声明：什么是“不借用 Cloudflare 的东西”

- **严格禁止**：Cloudflare Workers、Pages、KV、Durable Objects（含 DO SQLite）、Service Bindings、Queues、D1、R2、`wrangler` CLI、`@cloudflare/*` 依赖、`cloudflare:workers` 模块、调用现有 Cloudflare 域名（如 `sn.oheng.com`）作为后端接口。
- **允许**：应用服务端直接读取**公开互联网新闻源**（公开 RSS XML、公开 GitHub 静态 JSON 镜像、公开热榜接口）——新闻内容本身属于公开互联网数据，与 Cloudflare 平台无关。我们的代码在 Google Cloud Run 的 Node.js 服务端直接拉取和聚合，**不经过任何 Cloudflare 中转 Worker**。

---

## 1. 托管平台选型：选 Cloud Run，不选 Firebase App Hosting（原因有官方铁证）

Google 运行 Next.js 有两条官方路径：**Firebase App Hosting** 和 **Cloud Run**。本项目选择 **Cloud Run（通过 Antigravity Apps 官方插件部署）**，依据如下：

1. **Next.js 16 的官方支持状态**：
   - Firebase App Hosting 官方《Frameworks and tooling for App Hosting》支持时间表中，`active` 版本目前最高只到 **Next.js `15.2.x`**（13.5.x–15.1.x 为 lts）；官方原文说明：*"App Hosting doesn't automatically provide active support for newly released framework versions. Versions newer than our currently designated 'active' version will be considered in a 'preview' state until officially marked as 'active' for App Hosting."*
   - 来源：https://firebase.google.com/docs/app-hosting/frameworks-tooling#next.js-support
   - 而 **Google Cloud Run 官方 Next.js Quickstart** 当前直接采用 **`npx -y create-next-app@16`**（即 Next.js 16 主版本）。
   - 来源：https://cloud.google.com/run/docs/quickstarts/frameworks/deploy-nextjs-service
   - Antigravity Apps 官方插件部署的目标也是 **Cloud Run**（直接预构建直传），与我们的路线完全一致。来源：https://antigravity.google/docs/apps.md

2. **Starter Tier（免绑信用卡）的部署与配额规则**（来源：https://docs.cloud.google.com/docs/starter-tier 与 https://antigravity.google/docs/apps.md）：
   - 每个符合条件的个人 Google 账号（Google AI Pro/Ultra，含学生免费 AI Pro 个人订阅）**只能有 1 个 Google 托管的 Starter Tier 免费项目**，本账号已开通的项目 ID 为 **`tensile-bindery-s4flp`**（不绑信用卡、无固定到期日）。
   - **免费应用名额**：最多 **10 个在线 Cloud Run 免费应用**（当前 `feishang-journey` 已用 1 个，剩余 9 个）。超免费配额后自动暂停到重置，不会自动扣费。
   - **固定部署限制**：单区域（本账号分配在 `us-east1`）、**最大实例数 `max=1`**、无 CPU boost（`--no-cpu-boost`）、**预构建产物直传 `--no-build`**。
   - **Starter Tier 直传支持运行时**：官方 `apps.md` 明确列出 **`nodejs24` / `nodejs22`**（以及 Python `python314`/`python313`、Go `go126`/`osonly24`）。
     - 注意区分：Cloud Run 通用平台文档（https://cloud.google.com/run/docs/runtime-support）虽已列出 `nodejs26` 支持表，但 **Starter Tier `--no-build` 直传通道官方明确只支持 `nodejs24` / `nodejs22`**。因此部署参数显式指定 **`--runtime nodejs24`**，`package.json` 写 `"engines": { "node": ">=24" }` 保持本地与运行时双兼容。
   - **域名规则**：免费包含 HTTPS `*.run.app` 地址和自定义 **`*.cloud.run`** 子域名映射。
     - 规则：6–63 个小写字母（`a-z`）、数字、连字符（`-`），不能以 `-` 开头或结尾，不能含点（`.`）或 `xn--`。
     - 禁用片段：区域名（如 `us-central1`）及 `admin`、`api`、`auth`、`cloud`、`gcp`、`google`、`www`。
     - 禁用完整子域名：`canary`、`development`、`preview`、`production`、`sandbox`、`staging`、`testing`。
     - 第三方自有域名（如 `*.oheng.com`）在 Starter Tier 不支持，需未来升级绑卡项目才解锁。
   - **IAM 与 API 限制（极重要）**：项目 IAM 由 Google 托管，**不能修改 IAM 角色、不能自建 Service Account、不能手动启用 Starter Tier 白名单以外的 Google Cloud API**。
     - 白名单内原生服务：**Cloud Run、Firestore、Firebase Authentication**（另支持 Cloud SQL dev edition / Firebase SQL Connect、Google Maps、Google Workspace APIs）。
     - 因此 **Cloud Build / Artifact Registry 自建推送 / Secret Manager / Cloud Scheduler 等不在标准免费直传白名单内的路径不作为依赖**；密钥类配置通过 Cloud Run 运行时环境变量注入，不在代码里硬编码。

---

## 2. 最新且受 Google/Next 官方支持的依赖版本矩阵（拒绝“无脑 latest”）

查询日期：2026-12-27，版本号均从 `https://registry.npmjs.org/<pkg>/latest` 实时读取。

### 2.1 版本冲突实证：为什么不能直接装所有包的 latest

- npm 上 `typescript` 的 `latest` 已发布到 **`7.1.2`**；
- 但 Next 16 官方 ESLint 配置 **`eslint-config-next@16.5.3`** 的 `peerDependencies` 要求：
  `typescript: ">=4.8.4 <6.1.0"`；
- `typescript-eslint@8.77.0` 同样要求：`typescript: ">=4.8.4 <6.1.0"`；
- **结论**：选用满足 `<6.1.0` 约束的**最新正式版 TypeScript `6.0.3`**（已验证 npm 上 `<6.1.0` 区间的最高正式版为 `6.0.3`）。用户现有 Vercel/Cloudflare 两个版本也在用 `^6.0.3`，生态一致。**绝不为了追数字新而装 `7.1.2` 导致 lint/type-check 破坏。**

### 2.2 核准的依赖清单（精确到版本）

| 依赖 | 核准版本 | 官方/兼容依据 |
|---|---|---|
| 部署运行时 Runtime | `nodejs24` | Antigravity Apps Starter Tier `--no-build` 官方支持的最高 Node 版本 |
| `package.json` `engines.node` | `>=24` | 同时兼容本地 Node 24/26 构建环境与云端 Node 24 运行时 |
| `next` | `16.5.3` | npm 当前 `latest`；Cloud Run 官方 Quickstart 采用 Next 16；`engines.node >=20.9.0` |
| `react` / `react-dom` / `react-is` | `19.3.1` | npm 当前 `latest`；`next@16.5.3` peer 为 `^19.0.0` |
| `eslint` | `10.17.0` | npm 当前 `latest`；`eslint-config-next@16.5.3` peer `eslint >=9.0.0` 满足 |
| `eslint-config-next` | `16.5.3` | 与 `next` 严格同版本，官方最佳实践 |
| `typescript` | `6.0.3` | `<6.1.0` 内最新正式版，满足 `eslint-config-next` 与 `typescript-eslint` peer |
| `tailwindcss` + `@tailwindcss/postcss` | `4.3.5` | Tailwind v4 当前最新版（与原项目现代 UI 栈一致） |
| `postcss` | `8.5.35` | 当前最新版，配合 Tailwind v4 PostCSS 插件 |
| `firebase`（Web 客户端 SDK） | `13.5.1` | Firebase 当前最新 Web SDK（纯客户端，不用 Admin SDK，见第 4 节原因） |
| `framer-motion` | `15.0.3` | 页面旋转/交互动效（与原项目 Vite 版一致，迁移平滑） |
| `lucide-react` | `1.96.0` | 图标库当前最新版 |
| `zustand` | `5.1.1` | 轻量状态管理当前最新版（可选，简单状态用 React Context 亦可） |
| `zod` | `4.6.7` | 数据 schema 校验（API 返回与设置表单校验）当前最新版 |
| `next-themes` | `0.4.6` | 浅色/深色/跟随系统主题 |
| `fast-xml-parser` | `5.12.2` | 服务端 RSS/Atom XML 解析（零原生二进制依赖，Cloud Run 兼容好） |
| Radix UI primitives | `react-dialog 1.3.8`、`react-tabs 1.2.8`、`react-switch 1.4.8`、`react-select 2.5.3`、`react-slider 1.7.3`、`react-avatar 1.3.7`、`react-dropdown-menu 2.3.3`、`react-label 2.1.23`、`react-toast 1.3.8`、`react-checkbox 1.4.8`、`react-scroll-area 1.4.7` | 均为当日 npm 最新版，作为 shadcn/ui 底层原语（无样式、无障碍完备） |
| `clsx` / `tailwind-merge` / `class-variance-authority` | `2.1.1` / `3.7.3` / `^0.7.1` | shadcn/ui `cn()` 样式工具链标准组合 |
| `@fontsource/manrope` | `^5.3.2`（自托管本地字体文件） | 字体本地打包，不请求外部 Google Fonts CDN（国内加载更快、隐私好） |
| `vitest` | `5.1.2` | 单元测试当前最新版，官方 `engines` 明确支持 Node `^24.0.0` |

> 包管理器：本地开发使用 **`pnpm`**（本机已装 `pnpm 12.15.0`）。App Hosting/Buildpacks 官方文档明确支持 `pnpm-lock.yaml` 并识别 `engines.pnpm` 或 `packageManager` 字段（来源：https://firebase.google.com/docs/app-hosting/frameworks-tooling#package-managers）。由于 Starter Tier 走 `--no-build` 直传预构建产物，云端运行时只需 `node server.js` 执行 standalone 产物（自带精简 traced `node_modules`），无需云端安装包管理器。

---

## 3. 最新 UI 与无障碍最佳实践

- **渲染架构**：Next.js 16 **App Router** + **React 19.3.1**（Server Components 默认 + 交互组件 `'use client'`），启用 `reactStrictMode: true`。
- **组件体系**：Tailwind CSS v4 + **shadcn/ui 风格的本地组件（Radix primitives 封装）**——`Button`、`Card`、`Tabs`、`Switch`、`Slider`、`Select`、`Dialog`、`Avatar`、`DropdownMenu`、`Toast`、`Skeleton`、`Badge`、`Input` 等，浅/深/跟随系统三态主题。
- **字体**：使用 `next/font/local` 引入本地打包字体（如 `@fontsource/manrope` 的 woff2 文件）+ 系统中文无衬线字体栈，**避免运行时请求外部字体 CDN**（国内访问快且不受网络波动影响）。
- **多语言**：轻量 React Context 字典（中文 `zh-CN` 默认 + 英文 `en` 切换，偏好存 localStorage 并在设置页可改）。
  - **避免使用 Next.js Edge Middleware 做 locale/认证重定向**：Google App Hosting/Cloud Run 官方 FAQ 明确指出 Next.js middleware 会限制缓存命中（*limits the caching for NextJS apps using middleware*），且服务端动态路径在 Cloud Run 解码可能干扰路由（https://firebase.google.com/docs/app-hosting/troubleshooting#next.js-limitations-and-troubleshooting）。认证门控放在客户端 Auth Provider 层做即可。
- **核心特色 UI（旋转打断久坐阅读）与无障碍铁律**：
  - 保留浮动快捷控制条（一键暂停/继续、角度归零、空格键 `Space` 快捷键，注意输入框聚焦时不劫持空格键）；
  - **强制尊重系统 `prefers-reduced-motion: reduce`**：检测到系统开启“减少动态效果”时，默认自动禁用页面旋转并显示提示（用户可手动覆盖但需明确告知）；原项目定位是“轻柔体态提醒”而非医疗工具，文案保留“非医疗/治疗工具”声明；
  - 旋转角度限制在温和区间（如默认 ≤ 2°–3°，绝对上限 5°），采用**纯 CSS 合成层 `transform` 过渡**（不触发重排、零前端动画库运行时开销）；关闭旋转开关时立即归零角度；
  - 完整键盘可达性、焦点环（focus-visible）、ARIA 标签、`#main-content` 跳转链接、原生模态 `<dialog>` 移动端导航抽屉（`showModal()` + 滚动穿透隔离）以及 `<meta name="color-scheme" content="light dark">` 防闪白。

---

## 4. 用户身份认证与数据库（全部用 Google 自家服务）

### 4.1 认证：Firebase Authentication（Google Sign-In）替换 Better Auth / next-auth

- Starter Tier 官方原生支持 **Firebase Authentication**（来源：https://docs.cloud.google.com/docs/starter-tier）；
- Antigravity Apps 官方插件在部署带 Google Sign-In 的应用时会自动完成：创建或复用 Firebase Web App、开启 Google 登录 Provider、**自动把 Cloud Run 与 `.cloud.run` 域名加入 OAuth 授权重定向白名单**（来源：https://antigravity.google/docs/apps.md#backends-and-google-cloud-apis）。
- **客户端实现规范**（官方文档：https://firebase.google.com/docs/auth/web/google-signin）：
  - 使用 `firebase/auth` 的 `GoogleAuthProvider`；
  - 桌面优先 `signInWithPopup(auth, provider)`；**移动设备或 popup 被浏览器拦截（`auth/popup-blocked`）时使用 `signInWithRedirect` + 页面加载时 `getRedirectResult(auth)`**（官方明确建议移动端优先 redirect）；
  - 登录状态监听用官方推荐方式 **`onAuthStateChanged`**（或 `onIdTokenChanged`），退出登录 `signOut(auth)`；
  - 不在项目中保存 Google OAuth Client Secret（Firebase Auth 托管处理 OAuth 流程）；也不复制原项目的 `better-auth` / `BETTER_AUTH_SECRET` / KV session 存储。

### 4.2 数据库：Cloud Firestore（客户端 SDK + 安全规则，不用 Admin SDK）

- **为什么用 Firebase Web 客户端 SDK 直连 Firestore 而不是 Node Admin SDK**：
  Google 官方文档明确说明 Starter Tier / AI 集成项目：*"Server-side Admin SDK access isn't granted automatically. The generated code for your web app uses the client-side Firebase SDK with Firebase Security Rules."* 且 Starter Tier 项目禁止用户自建 Service Account。Antigravity Apps 官方做法也是自动部署 **按 `uid` 隔离的 `firestore.rules`**（authenticated, user-scoped access）。
- **数据模型设计（替代 Cloudflare DO `USER_COORDINATION` 和 KV `APP_SETTINGS_KV`）**：
  - 用户资料与全部设置：`users/{uid}/settings/profile`（单文档存旋转参数、字号、密度、主题等，附 `version` 与 `updatedAt` 字段）
  - RSS 订阅源列表：`users/{uid}/rss_sources/list`（文档内数组，限制最多 200 个源、单文档远小于 1 MiB 上限；合并读写减少文档读取次数）
  - 每日阅读统计：`users/{uid}/daily_stats/{YYYY-MM-DD}`（按日期分文档存时长、浏览数、提醒次数）
- **Firestore 安全规则 `firestore.rules`（Default Deny + 强制 uid 匹配）**（官方规则语法参考：https://firebase.google.com/docs/firestore/security/rules-conditions）：
  ```js
  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      function isOwner(userId) {
        return request.auth != null && request.auth.uid == userId;
      }
      match /users/{userId} {
        allow read, write: if isOwner(userId);
        match /{subcollection}/{document=**} {
          allow read, write: if isOwner(userId);
        }
      }
      // 默认全部拒绝（无其它 match 分支即默认 deny）
    }
  }
  ```
- **共享配额红线（必须写进代码与运维意识）**：
  Starter Tier 项目的 Firestore 属于 **AI shared quota 组**（同组所有数据库共享，不是每库独立配额！来源：https://firebase.google.com/docs/ai-assistance/ai-studio-integration#understand-shared-quota）：

  | 指标 | 共享配额（每天/月） |
  |---|---|
  | 数据存储总量 | **1 GiB** |
  | 文档读取（Reads） | **50,000 / 天** |
  | 文档写入（Writes） | **40,000 / 天** |
  | 实时监听更新（Realtime updates） | **50,000 / 天** |
  | 网络出站（Network egress） | **10 GiB / 月** |

  - 超限时**整组暂停**，直到**太平洋时间午夜（midnight Pacific Time）**重置恢复；
  - 即使将来绑卡升级到 Blaze，**共享配额也不会自动取消**，需去 Firebase 控制台手动点 `Upgrade database`；
  - **代码层省配额最佳实践**：
    1. **不要用常驻 `onSnapshot` 实时监听器**（一次设置变更广播给 N 个连接会消耗实时更新额度并保活连接），改用按需 `getDoc`/`getDocs` 读取 + 手动“立即同步”按钮 + 页面加载时拉取；
    2. 本地修改采用 **2 秒防抖合并写入（debounce write）**，一次批量写 `writeBatch` 合并多字段，且在 `syncNow()` 中通过 `shouldPushLocal()` 跳过 `localUpdatedAt === remoteUpdatedAt` 的重复写入，避免刷新页面消耗写入配额；
    3. 未登录访客默认只用 `localStorage`（**0 次 Firestore 读写**），登录后才云同步。

---

## 5. Next.js `--no-build` 部署下的环境变量最佳实践（关键避坑！）

- **陷阱**：在 Next.js `output: 'standalone'` 预构建模式下，`NEXT_PUBLIC_*` 变量在 **`next build` 编译阶段就被硬编码内联进客户端 JS Bundle**！而 Starter Tier 是 **`--no-build` 直传预构建产物**，如果等部署时才在 Cloud Run 里设置 `NEXT_PUBLIC_FIREBASE_*`，浏览器端打包代码里的值**不会更新**，导致前端读不到 Firebase 配置！
- **官方推荐的 Cloud Run 运行时配置方案（运行时注入）**：
  - 在 Next.js 根布局（Server Component，如 `app/layout.tsx`）中**在服务端读取 `process.env.NEXT_PUBLIC_FIREBASE_*`**（容器启动运行时可读），通过一个 JSON 序列化并转义的 `<script>` 标签注入到 HTML 中，如 `window.__FIREBASE_RUNTIME_CONFIG__ = {...}`；
  - 客户端 `src/lib/firebase.ts` **优先读取 `window.__FIREBASE_RUNTIME_CONFIG__`**（缺失时回退 `process.env.NEXT_PUBLIC_*`）；
  - 这样 **Antigravity 部署阶段注入（或之后修改 Cloud Run 服务环境变量）无需重新 `next build` 即可立即生效**！
- **Firebase 客户端 API Key 安全说明**（官方：https://firebase.google.com/docs/projects/api-keys 与 `ai-studio-integration` FAQ）：
  - Firebase `apiKey` 是**公开的项目标识符**而非秘密，出现在前端 bundle 中是官方正常设计；真正保护数据的是 **Firestore Security Rules**（+ 可选 App Check）；
  - 在 Google Cloud 控制台建议给 Firebase 浏览器 API Key 配置 API 限制白名单（仅允许 Firebase Auth、Firestore 等必需 API，**不要包含 `Generative Language API`** 等无关接口）；
  - 任何**真正的私密第三方密钥**绝不使用 `NEXT_PUBLIC_` 前缀，只放在服务端环境变量中在 Route Handler 里读取。

---

## 6. 新闻聚合与 RSS 代理（Google 服务端原生实现，零 Cloudflare 绑定）

- 用 **Next.js App Router Route Handlers（`src/app/api/.../route.ts`，Node.js runtime）** 直接实现，**不需要 Hono、不需要 Cloudflare Service Binding、不需要单独的 `sixty-s-api` Worker**：
  - `GET /api/home`：服务端用 `Promise.allSettled` 并发拉取核心数据（60s 每日简报 + AI 资讯 + 2–3 个热榜），部分上游失败时返回已成功数据与 `errors` 说明，绝不让首页整体白屏报错；
  - `GET /api/board/[key]`：热榜分类切换拉取（白名单 key：`weibo`、`bili`、`zhihu`、`baidu/hot`、`douyin`、`toutiao`、`quark`）；
  - `POST /api/rss/fetch`：自定义 RSS 源服务端代理解析（`fast-xml-parser` 解析 RSS 2.0 与 Atom），供自定义订阅与 OPML 导入后的源使用。
- **上游源与回退策略（已在本机实测验证）**：
  - **60s 每日简报**：用静态日期 JSON 镜像（实测 HTTP 200，JSON 结构 `{"date": "YYYY-MM-DD", "news": [...], "lunar_date": ..., ...}`）：
    1. `https://cdn.jsdelivr.net/gh/vikiboss/60s-static-host@main/static/60s/{YYYY-MM-DD}.json`
    2. `https://raw.githubusercontent.com/vikiboss/60s-static-host/main/static/60s/{YYYY-MM-DD}.json`（美国 Cloud Run 访问 GitHub raw 极快）
    - 按上海时区（`Asia/Shanghai`）日期依次回退 `[0, -1, -2]` 天（当天未发布时自动取昨天）；
    - **不用 `https://60s.viki.moe/v3/...` 作为默认源**：实测裸 HTTP 返回 Cloudflare `403 Just a moment...` JS 盾，服务端裸抓必失败！
  - **AI 资讯**：优先解析 `https://ai-bot.cn/daily-ai-news/` 页面结构，**失败自动回退 IT之家 RSS `https://www.ithome.com/rss/`**；
  - **微博热榜**：只请求免 Cookie 公开接口 `https://weibo.com/ajax/side/hotSearch`（带 `Referer: https://weibo.com/`）。**严禁硬编码原项目 `sixty-s-api/index.ts` 里的微博 `SUB=` Cookie**（凭证外泄与过期风险）；失败时返回该源暂不可用而不拖垮其他源；
  - 其他热榜（B站、知乎、百度 `<!--s-data:...-->` JSON 解析、抖音、头条、夸克）和历史上的今天（百度百科月度 JSON）的解析逻辑可借鉴 MIT 协议开源项目 `vikiboss/60s` 的纯函数映射（保留来源注释）。
- **缓存与内存安全（Cloud Run 最佳实践）**：
  - Starter Tier 限制 `max=1` 实例，进程内模块级缓存命中率最高。用**带容量上限（如最多 64 个 key）与 TTL 的内存 Map + in-flight Promise 合并（防止缓存击穿同时打爆上游）**；
  - 因为只有一个实例，缓存跨请求有效；不写磁盘文件缓存（Cloud Run 文件系统内存计入实例内存，容易导致 Memory limit exceeded——官方 FAQ 专门提醒过这一点！）；
  - 关闭 Next 图片远程代理优化不必要的开销（`images: { unoptimized: true }` 或仅允许明确域名白名单），避免 `/_next/image` 被当作开放图片代理滥用。
- **RSS 代理的 SSRF 防护（红线）**：
  1. 仅允许 `https:`（`http:` 默认拒绝或仅明确白名单）；
  2. 用 `node:dns` `lookup(hostname, { all: true, verbatim: true })` 解析全部 A/AAAA 记录，逐个校验 IP，**拒绝任何私网/保留地址**：IPv4 `0.0.0.0/8`、`10/8`、`100.64/10`、`127/8`、`169.254/16`、`172.16/12`、`192.0.0/24`、`192.0.2/24`、`192.168/16`、`198.18/15`、`198.51.100/24`、`203.0.113/24`、`224/4`、`240/4`；IPv6 `::`、`::1`、`fc00::/7`、`fe80::/10`、`2001:db8::/32` 以及 **IPv4-mapped IPv6（`::ffff:127.0.0.1` 等）**；
  3. `redirect: 'manual'` 手动跟随，最多 2 次，**每一跳都重新做 SSRF 校验**；
  4. 超时 `AbortSignal.timeout(8000)`、响应体最大 **1 MiB**（边读流边计数，超限立即中断取消流）、响应 `Content-Type` 校验；
  5. 单元测试覆盖 `127.0.0.1`、`localhost`、`192.168.x.x`、`10.x.x.x`、`169.254.169.254`（云元数据 IP）、`[::1]`、`[::ffff:127.0.0.1]` 均被拒绝。

- **更新注记（2026-12-28）**：用户本人明确授权 Google 版在服务端调用其自托管的完整版 `vikiboss/60s` Worker（`https://60s.oheng.com/v3`，OpenAPI v3 裸 JSON，与 Vercel 版、Cloudflare 版保持一致）作为全频道优先上游；仅在 Next.js 服务端模块 `src/lib/server/aggregator.ts` 中通过服务端专用环境变量 `SIXTY_S_WORKER_ENABLED`（默认开启）、`SIXTY_S_WORKER_BASE_URL`（兼容 `HOT_LIST_API_BASE_URL`）与 `SIXTY_S_WORKER_API_KEY`（兼容 `HOT_LIST_API_KEY`，以 `X-60s-Api-Key` 发送）发起出站请求（不暴露给浏览器 `NEXT_PUBLIC_*`）。全部频道（`60s`、`ai-news?all=true`、`weibo`、`bili`、`zhihu`、`baidu/hot`、`toutiao`、`douyin`、`quark`、`history`、`it-news`）均优先请求自托管 Worker，并在失败/403/超时/空数据时自动静默回退公开直连源。此为纯出站数据请求，应用前端、认证与存储仍在 Google Cloud Run / Firebase Auth / Firestore，无 Cloudflare 账号、SDK 或组件绑定耦合。

---

## 7. 构建与 Starter Tier 部署最佳实践

- `next.config.ts` 必须配置 **`output: 'standalone'`**（非 Vercel 标准部署产物）。standalone 目录结构：
  - `.next/standalone/server.js`（自带精简 traced `node_modules`）
  - `.next/standalone/.next/...`（服务端产物）
  - 必须把静态资源 `.next/static` 复制到 `.next/standalone/.next/static`，`public/` 复制到 `.next/standalone/public`（Next.js 官方 Docker/standalone 部署要求！漏掉会导致 CSS/JS/图标 404）。
- **监听地址与端口**：standalone `server.js` 默认读取 `process.env.HOSTNAME` 与 `process.env.PORT`——部署时确保 `HOSTNAME=0.0.0.0`、`PORT` 读取 Cloud Run 注入值（默认 `8080`）。
- **严禁在 Windows 本地编译后直接把 `node_modules` 传到 Linux Cloud Run**：`lightningcss`、`@next/swc` 等原生二进制包区分操作系统（win32-x64 vs linux-x64）！
  - **最佳实践**：把源码推到 GitHub 仓库（或在 Remote Agents 中作为 Resource 上传），在 **Antigravity Remote Agent 的 Linux 沙盒环境**里安装依赖并执行 `pnpm build`（Linux 环境产出的 `node_modules` 与 `.next/standalone` 与 Cloud Run Linux 容器完全一致），然后通过 Google Cloud 插件执行 `--no-build` 部署！
  - 部署参数对齐 Starter Tier 要求：`--runtime nodejs24 --no-build --max=1 --no-cpu-boost`。
  - `.gcloudignore` 配置：排除源码开发目录中的非运行时文件，但**不得排除运行时必需的 standalone 产物与依赖文件**（官方 troubleshooting 专门强调过这一点）。
- 部署后独立验收（北北在 Surface 本地发起真实 HTTPS 请求，不看 Agent 自报）：
  1. `https://<域名>.cloud.run` 与 `https://<服务>-<项目号>.us-east1.run.app` 均返回 HTTP 200，且 HTML 含“Shaking Head News / 摇头新闻”与当日 60s 新闻条目（证明服务端聚合正常）；
  2. `/api/home` 返回 HTTP 200 JSON 且 `daily60s.news.length > 0`；
  3. SSRF 接口传入内网 URL 实测返回 4xx 拒绝；
  4. Firebase Auth 环境变量注入后打开页面登录弹窗链路正常（授权域名白名单已含 `.cloud.run` 域名）。

---

## 8. 本地目录与三版并存规划

- 当前三个版本各自独立目录（位于 `C:\Users\lixia\OneDrive\Projects\`），互不修改：
  - `shaking-head-news/`：Next.js 版（部署在 Vercel，上次提交 2026-09-10）
  - `shaking-head-news-vite/`：Vite + Cloudflare Workers 版（部署在 Cloudflare，`sn.oheng.com`，最近持续更新）
  - **`shaking-head-news-google/`**：**本次新建的纯 Google Cloud 独立版**（Next.js 16 App Router + Node 24 + Firebase Auth + Firestore + Cloud Run）
- 功能对标基准：以用户最近持续更新的 **Vite/Cloudflare 版功能特性**为参照，但代码层面做干净的 Next.js App Router 实现，**只读取原仓库参考（不修改 `shaking-head-news` 和 `shaking-head-news-vite` 任何文件）**。
- 若未来决定合并为一个父目录三个子目录（例如 `shaking-head-news-suite/{vercel,cloudflare,google}`），只需关闭各目录进程后移动文件夹即可；注意 `shaking-head-news-google` 的 `.next` 与 `node_modules` 不进 Git、不参与 OneDrive 同步放大。


---

## 9. 首次实际上线验收记录与踩坑补丁（2026-12-27 已实测）

以下结论来自本项目首次上线到 Starter Tier 的真实部署与线上探测结果，作为长期运维依据：

1. **已上线的线上资产（免绑卡 Starter Tier 项目 `tensile-bindery-s4flp`）**：
   - Cloud Run 服务名：`shn-google`（区域 `us-east1`，运行时 `nodejs24`，`--no-build` 预构建直传，`max=1`，`--no-cpu-boost`）。
   - **自定义免费域名（推荐主入口）**：**`https://shn-news.cloud.run`**（已验证 HTTPS 200 并加入 Firebase Auth 授权域名列表）。
   - 默认 Cloud Run 地址：`https://shn-google-148192223707.us-east1.run.app`（项目号格式）与 `https://shn-google-7gtliedqnq-ue.a.run.app`（哈希格式）。
   - 免费应用配额：**已用 2 / 10**（`feishang-journey` + `shn-google`，剩余 8 个）。

2. **`.cloud.run` 域名禁用词分段校验实测**：
   - 官方 `apps.md` 列出禁用片段含 `gcp`、`google`、`cloud` 等——实测 `shn-gcp.cloud.run` 和 `shn-google.cloud.run` 都因**包含禁用片段（按连字符分段识别）**而被拒绝；改用不含禁用片段的 `shn-news` 一次成功。

3. **Cloud Run 默认 `*.run.app` 域名的根路径 `/healthz` 是 Google 前端保留路径**：
   - 实测 `https://<service>...run.app/healthz` 被 Google 负载均衡层拦截返回 **404**（流量根本没进容器！），而 `/api/healthz` 与应用自定义路由正常。
   - **运维铁律**：Uptime Kuma / WebMonitor 对 Cloud Run 服务做健康检查，请探测 **`/api/healthz`**，不要探测根 `/healthz`。

4. **Firestore 使用独立命名数据库 `shn-google-db`（而不是 `(default)`）**：
   - 线上为该应用创建的是命名 Firestore 数据库 **`shn-google-db`**（`us-east1`，Enterprise 引擎但免费层模式 `freeTier: true`、`freeTierLimited: true`），数据库规则只作用于此命名数据库，天然与其它应用的 `(default)` 数据库隔离。
   - 源码已支持 `databaseId`：`src/lib/firebase-config.ts` 读取运行时环境变量 **`NEXT_PUBLIC_FIREBASE_DATABASE_ID`**，`src/lib/firebase.ts` 有值时调用 `getFirestore(app, databaseId)`。**后续维护或重新部署 `shn-google` 时，Cloud Run 环境变量必须保留 `NEXT_PUBLIC_FIREBASE_DATABASE_ID=shn-google-db`**（以及 `NEXT_PUBLIC_FIREBASE_API_KEY`、`NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`、`NEXT_PUBLIC_FIREBASE_PROJECT_ID`、`NEXT_PUBLIC_FIREBASE_APP_ID`），否则前端会回落到默认数据库导致读写被规则拒绝。
   - `firestore.rules` 采用精确白名单策略（仅允许本人 `get/delete` `users/{uid}/settings/profile`、`users/{uid}/rss_sources/list`、`users/{uid}/daily_stats/{YYYY-MM-DD}`；写入时校验字段名集合 `hasAll`+`hasOnly`、类型、枚举值与数值上下界；禁止 `list` 枚举；其余路径 Default Deny）。已通过独立规则审计（4/5）及线上未认证 403 拒绝探测。前端只用 `getDoc`/`setDoc`（无集合查询），与该规则完全兼容。
   - 若未来调整前端 `src/types/settings.ts` 的字段，**必须同步更新 `firestore.rules` 的键名与枚举白名单并重新部署规则**，否则写入会被 `hasOnly` 拒绝。

5. **Google Sign-In 配置实测结果**：
   - Provider 已启用；Firebase Auth 授权域名列表已包含：`tensile-bindery-s4flp.firebaseapp.com`、`tensile-bindery-s4flp.web.app`、`shn-google-148192223707.us-east1.run.app`、`shn-google-7gtliedqnq-ue.a.run.app`、`localhost`、`shn-news.cloud.run`。

6. **2026-12-28 架构与安全演进补充**：
   - **Cloud Run 限流 IP 解析**：`X-Forwarded-For` 由 Google Front End 将真实客户端 IP 追加在最右侧，服务端 `getClientIpKey()` 取最右侧分段以防伪造请求头绕过单 IP 限流。
   - **SSRF 与本机开发 Fake-IP 兼容**：字面量 `198.18.0.0/15` URL 在所有环境严格拦截；DNS 解析结果在 Cloud Run（`K_SERVICE`）与 `CI` 严格拦截 `198.18.0.0/15`，仅本机开发兼容 TUN Fake-IP 代理。
   - **全频道 `60s.oheng.com/v3` 对齐与 CI**：全部 11 个数据通道（`60s`、`ai-news?all=true` 与 9 个热榜含 `bili`/`quark`/`history`/`it-news`）统一优先自托管 Worker 并兼容 `HOT_LIST_API_BASE_URL` / `HOT_LIST_API_KEY` 别名；GitHub Actions CI 对齐 `pnpm` 11。

7. **2026-12-29 Desktop Neck Lab v2 升级与运维核查**：
   - **产品与路由升级（`v2026.12.29`）**：首页 `/` 升级为面向固定电脑显示器的 3 分钟循证微休息舞台（`src/components/lab/neck-lab-stage.tsx` + `src/lib/routine-engine.ts` 状态机硬约束转场隐藏正文 + 旋转外接盒零裁切几何数学）；新增独立中英双语权威指南页 `/guide`（7 动作、4 禁忌、5 红旗、工位自检与 20 篇 HTTPS 文献）与双语简报接口 `GET /api/brief?lang=zh|en`（中文 60s Worker + 静态镜像兜底；英文 BBC Top Stories RSS + NPR Top News RSS 兜底，复用 SSRF 防护与 15 分钟缓存）；顶栏精简为 `/`、`/guide`、`/about`，原有 `/stats`、`/settings`、`/api/home`、`/api/board/[key]`、`/api/rss/fetch` 与 `firestore.rules` 资产完整保留。
   - **零插件体验增强**：内置零资源 Web Audio API 合成提示音（服务 20 秒离屏远眺）与可选 Document Picture-in-Picture 悬浮微休小窗（降级 `document.title` 倒计时），全部个人偏好与无焦虑体感微投票仅存本机 `localStorage`。
   - **Cloud Run 与 Firestore 实测核查（账号 `fofzez@gmail.com` / 项目 `tensile-bindery-s4flp`）**：确认 `shn-google`（`us-east1`，`nodejs24`，`max=1`，`--no-cpu-boost`，`--no-build --run-upload`）已注入全部 6 个 `NEXT_PUBLIC_FIREBASE_*` 与 `SIXTY_S_WORKER_BASE_URL`；若需直连受 WAF 保护的 `60s.oheng.com/v3`（而非静默回退 `jsdelivr`），需补充注入服务端环境变量 `SIXTY_S_WORKER_API_KEY`；命名 Firestore 数据库 `shn-google-db` 运行于 `us-east1`（`FIRESTORE_NATIVE` / `ENTERPRISE` / `freeTier: true`）。
