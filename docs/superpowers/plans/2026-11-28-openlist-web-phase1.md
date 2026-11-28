# OpenList Web 第一期：核心文件管理器 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做出一个可以替代旧前端日常浏览功能的 SolidJS 前端：初始化、登录、文件浏览与整理、上传、全屏查看器（含视频），群晖风格，满足体积预算。

**Architecture:** Vite + SolidJS + TypeScript 的单页应用，自写路由、HTTP 客户端、虚拟滚动和基础组件，CSS 变量实现群晖风格与暗色模式。纯逻辑放在 `src/lib/`、接口放在 `src/api/`、全局状态放在 `src/state/`，用 Vitest 做 TDD；界面对接本机启动的真实 OpenList 后端做验证。构建产物遵守 OpenList 的 index.html 占位符约定，由后端通过 `dist_dir` 托管。

**Tech Stack:** solid-js、vite、vite-plugin-solid、typescript、vitest、jsdom、@solidjs/testing-library；运行时依赖另有 marked、dompurify（按需加载）。npm 管理依赖（本机无 pnpm）。本机有 Go 1.26（编译后端用）和 ffmpeg（生成测试视频用）。

**Spec:** `docs/superpowers/specs/2026-11-28-openlist-web-design.md`（下文写作"规格 §x"）。视觉基准：`docs/superpowers/specs/2026-11-28-mockups/synology.html`（B 版白色顶栏）。

## 分期

整个规格分三期实施，每期结束都是能跑、能测的软件：

| 期 | 内容 | 规格章节 |
|---|---|---|
| **第一期（本计划）** | 工程骨架和构建约定、HTTP 与会话、路由、i18n、主题与基础组件、顶栏、登录和初始化、文件页（树、地址栏、表格、网格、选择和快捷键、右键菜单、文件操作、搜索、说明文档、上传）、全屏查看器（图片、文本、Markdown、PDF、自定义预览、视频、音频）、手机与暗色 | §3、§6、§7、§8（不含打包下载、分享、离线下载入口）、§9、§12、§14、§15、§16 |
| 第二期 | 传输中心（任务、分组、测速、新增下载、下载器设置、本机上传列表）、打包下载、分享（创建对话框、分享浏览页） | §8.10、§10、§11.1 |
| 第三期 | 管理后台（个人资料、我的分享、存储、用户、元信息、设置、搜索索引、备份恢复、关于），设置项中英文名 | §11.2、§13 |

第二、三期的计划在本期完成后再写，届时直接引用本期已经落地的接口。

## Global Constraints

- 不改 OpenList 后端（`/Users/flintylemming/Projects/OpenList`）。
- 运行时依赖只有 `solid-js`、`marked`、`dompurify`，后两者必须动态 `import()`。
- 首屏 JS 压缩后（gzip）≤ 80KB，首屏 CSS ≤ 20KB；`npm run build` 超出即失败。
- 构建目标 ES2022，只支持近两年的 Chrome、Edge、Firefox、Safari，不打旧浏览器兼容包，`build.modulePreload.polyfill = false`。
- `dist/index.html` 必须原样包含且各只出现一次：`cdn: undefined`、`base_path: undefined`、`main_color: undefined`、`Loading...`、`https://res.oplist.org/logo/logo.svg`、`https://res.oplist.org/logo/logo.png`、`<!-- customize head -->`、`<!-- customize body -->`、`href="/manifest.json"`。
- `dist/` 里必须有 `assets/`、`images/`、`static/`、`streamer/` 四个目录。
- token 存 `localStorage['token']`，请求头 `Authorization: <token>`（不带 Bearer）。其余本地存储键一律以 `olw.` 开头。
- 密码哈希：`sha256(password + '-https://github.com/alist-org/alist')` 的小写十六进制。
- URL 和接口里的路径逐段 `encodeURIComponent`；上传请求头 `File-Path` 对整条路径做 `encodeURIComponent`。
- 所有界面文字走 `t()`，中英文两份字典键完全一致（编译期检查）。
- 不用 transform / scale / slide 动画；弹窗、提示只允许 ≤120ms 的透明度过渡；转圈加载 300ms 后才出现；`prefers-reduced-motion` 时关闭所有过渡。
- 视觉令牌严格用规格 §6.1 的值（`--blue #057feb`、`--sel #dcebfc`、`--hover #f0f6fd`、`--t1 #2b3542`、`--t2 #5e6a78`、`--t3 #8d98a5`、`--off #b6bfc9`、`--line #d5dce4`、`--line2 #e6eaef`、`--row-line #f1f3f6`、`--panel #f5f7fa`、`--head #f7f9fb`，等等）。
- 尺寸：顶栏 46px、地址行 44px、工具栏 42px、表头 / 行 / 状态栏 28px，行高可选 24 / 28 / 36；按钮和输入框 28px 高、3px 圆角；对话框 6px 圆角。
- 单个源文件尽量不超过 300 行，按职责拆分。
- 测试命令：`npm test`（即 `TZ=UTC vitest run`）。时间格式化相关断言都按 UTC 写。
- 本地验证后端跑在 `http://localhost:5299`（避开用户自己可能在用的 5244）。

## Review Focus

1. **文件名里有特殊字符**（`#`、`?`、`%`、`+`、`&`、空格、首尾空格、emoji、中文）：浏览、打开、下载链接、上传路径、重命名都必须往返无损。→ 由 Task 3（`path.test.ts` 的 `roundtrips awkward names`）和 Task 4（`router.test.ts` 的 `parses and builds awkward paths`）钉住。
2. **站点部署在子路径**（`base_path: '/list'`、或配了 CDN）：资源加载、API 地址、应用内链接、刷新任意深层地址都要正常。→ Task 1（`asset-loader.test.ts`）、Task 2（`config.test.ts`）、Task 4（`hrefFor` 用例）。
3. **登录过期或 token 失效**（任意请求返回 401，包括几个请求同时返回）：只跳一次登录页，并带上原地址；分享页、登录页本身不跳。→ Task 2（`dedupes concurrent 401s`）、Task 7（`redirectTarget` 用例）。
4. **超大目录**（几千到上万个条目）：滚动、全选、排序不卡，DOM 里只有可见行。→ Task 6（`VirtualList renders only visible rows for 10000 items`）、Task 9（`sorts 20000 objects quickly`）。
5. **网络断开或后端 5xx**（列目录、文件操作、上传中途）：显示错误和「重试」，不能白屏；大文件上传能续传。→ Task 8（`maps network error to error state; retry reloads`）、Task 12（`resumes an interrupted multipart session`）。

---

## 文件结构（本期新建）

```
openlist-web/
  package.json  tsconfig.json  vite.config.ts  index.html  .gitignore  README.md  LICENSE
  build/asset-loader.ts        # Vite 插件：把入口标签改成运行时按 cdn 前缀加载
  build/check-dist.mjs         # 构建后检查：占位符、四个目录、体积预算
  scripts/dev-backend.sh       # 编译并启动本地 OpenList（5299），可选建管理员
  scripts/seed-storage.sh      # 挂本地存储、生成样例文件
  src/main.tsx  src/App.tsx  src/config.ts
  src/api/       http.ts types.ts fs.ts auth.ts upload.ts multipart.ts
  src/lib/       path.ts links.ts format.ts filetype.ts sort.ts hide.ts storage.ts
                 selection.ts typeahead.ts virtual.ts rename.ts encoding.ts
                 subtitle.ts resume.ts players.ts menu-position.ts
  src/i18n/      index.ts zh-CN.ts en.ts
  src/state/     router.ts session.ts theme.ts prefs.ts files.ts selection.ts clipboard.ts uploads.ts
  src/styles/    tokens.css base.css components.css
  src/ui/        Icon.tsx FileIcon.tsx Button.tsx Field.tsx Segmented.tsx Feedback.tsx
                 Dialog.tsx Menu.tsx Toast.tsx VirtualList.tsx Markdown.tsx FolderTree.tsx FolderPicker.tsx
  src/shell/     TopBar.tsx UserMenu.tsx
  src/pages/dev/UiGallery.tsx                       # 仅开发模式
  src/pages/login/ LoginPage.tsx InitPage.tsx flow.ts passkey.ts
  src/pages/files/ FilePage.tsx AddressBar.tsx Toolbar.tsx FileTable.tsx FileGrid.tsx StatusBar.tsx
                   SearchBox.tsx ReadmePanel.tsx Announcement.tsx PasswordPrompt.tsx EmptyState.tsx
                   actions.ts keyboard.ts dialogs/*.tsx upload/UploadPanel.tsx upload/DropZone.tsx upload/pick.ts
  src/pages/viewer/ Viewer.tsx kind.ts ImageView.tsx TextView.tsx MarkdownView.tsx PdfView.tsx
                    IframeView.tsx Unsupported.tsx VideoView.tsx AudioView.tsx
  tests/          与 src 同构的 *.test.ts(x)
```

---

### Task 1: 工程骨架、构建约定、本地后端

**Files:**
- Create: `package.json`、`tsconfig.json`、`vite.config.ts`、`index.html`、`.gitignore`、`README.md`、`LICENSE`（MIT）
- Create: `build/asset-loader.ts`、`build/check-dist.mjs`
- Create: `scripts/dev-backend.sh`、`scripts/seed-storage.sh`
- Create: `src/main.tsx`（暂时渲染一个"OpenList"占位）
- Test: `tests/build/asset-loader.test.ts`

**Interfaces:**
- Produces: `rewriteEntryTags(html: string): string`（`build/asset-loader.ts`）；Vite 插件 `assetLoader(): Plugin`；npm 脚本 `dev`、`build`、`test`、`typecheck`；`scripts/dev-backend.sh start|stop|reset|status`（后端在 5299，`dist_dir` 指向本项目 `dist/`）。

- [ ] **Step 1: 初始化仓库和依赖**

```bash
cd /Users/flintylemming/Projects/openlist-web
git init
npm init -y
npm i solid-js marked dompurify
npm i -D vite vite-plugin-solid typescript vitest jsdom @solidjs/testing-library
```

`package.json` 的 scripts：`"dev": "vite"`、`"build": "vite build && node build/check-dist.mjs"`、`"test": "TZ=UTC vitest run"`、`"typecheck": "tsc --noEmit"`；`"type": "module"`、`"private": true`、`"license": "MIT"`。`.gitignore`：`node_modules/`、`dist/`、`.superpowers/`、`.dev-backend/`。`tsconfig.json`：`"jsx": "preserve"`、`"jsxImportSource": "solid-js"`、`"strict": true`、`"target": "ES2022"`、`"moduleResolution": "bundler"`、`"types": ["vite/client"]`、路径别名 `~/*` → `src/*`。

- [ ] **Step 2: 写失败测试 `tests/build/asset-loader.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { rewriteEntryTags } from '../../build/asset-loader'

const built = `<html><head><script>window.OPENLIST_CONFIG = { cdn: undefined, base_path: undefined, api: undefined, main_color: undefined }</script>
<script type="module" crossorigin src="./assets/index-AbC1.js"></script>
<link rel="modulepreload" crossorigin href="./assets/solid-Xy2.js">
<link rel="stylesheet" crossorigin href="./assets/index-Qw3.css">
</head><body><div id="root"></div>
<!-- customize body -->
</body></html>`

describe('rewriteEntryTags', () => {
  it('removes static entry tags', () => {
    const out = rewriteEntryTags(built)
    expect(out).not.toMatch(/<script type="module"[^>]*src=/)
    expect(out).not.toMatch(/<link rel="(modulepreload|stylesheet)"/)
  })
  it('injects a loader that prefixes assets with OPENLIST_CONFIG.cdn', () => {
    const out = rewriteEntryTags(built)
    expect(out).toContain('"assets/index-AbC1.js"')
    expect(out).toContain('"assets/solid-Xy2.js"')
    expect(out).toContain('"assets/index-Qw3.css"')
    expect(out).toContain('window.OPENLIST_CONFIG')
    expect(out.indexOf('<!-- customize body -->')).toBeGreaterThan(-1)
  })
  it('keeps the loader after the config script', () => {
    const out = rewriteEntryTags(built)
    expect(out.indexOf('OPENLIST_CONFIG = {')).toBeLessThan(out.lastIndexOf('OPENLIST_CONFIG'))
  })
})
```

- [ ] **Step 3: 跑测试确认失败**

Run: `npm test -- tests/build/asset-loader.test.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 4: 实现 `build/asset-loader.ts`**

`rewriteEntryTags(html)`：用正则收集并删除 `src="./assets/…"` 的 module script、`rel="modulepreload"` 和 `rel="stylesheet"` 的 `./assets/` 链接，在 `</body>` 前插入一段内联脚本：`b = (window.OPENLIST_CONFIG && window.OPENLIST_CONFIG.cdn) || ''`，依次以 `b + '/' + 文件` 创建 stylesheet、modulepreload、`type="module"` 的 script。`assetLoader()` 是 `apply: 'build'`、`transformIndexHtml: { order: 'post', handler: rewriteEntryTags }` 的插件。

- [ ] **Step 5: 跑测试确认通过**

Run: `npm test -- tests/build/asset-loader.test.ts`
Expected: PASS（3 个用例）

- [ ] **Step 6: 写 `index.html`、`vite.config.ts`、`build/check-dist.mjs`、`src/main.tsx`**

- `index.html`：照规格 §3.1，`<!-- customize head -->` 放在 `<head>` 第一行；`<link rel="icon" href="https://res.oplist.org/logo/logo.svg">`、`<link rel="apple-touch-icon" href="https://res.oplist.org/logo/logo.png">`、`<link href="/manifest.json" rel="manifest">`、`<title>Loading...</title>`、配置脚本；`<body>` 里是 `<div id="root"></div>`、`<script type="module" src="/src/main.tsx"></script>`、最后一行 `<!-- customize body -->`。
- `vite.config.ts`：`base: './'`、`plugins: [solid(), assetLoader()]`、`build: { target: 'es2022', manifest: true, modulePreload: { polyfill: false } }`、`define: { __APP_VERSION__: JSON.stringify(pkg.version) }`、`resolve.alias['~']`、`server.proxy`：`/api`、`/d`、`/p`、`/sd`、`/ad`、`/ae`、`/ap` 都代理到 `process.env.OPENLIST_BACKEND ?? 'http://localhost:5299'`；`test: { environment: 'jsdom' }`。另用一个小插件在 `closeBundle` 时创建 `dist/images|static|streamer/.keep`。
- `build/check-dist.mjs`：①读 `dist/index.html`，Global Constraints 里的 9 个占位符各出现且只出现 1 次，否则 `process.exit(1)` 并打印缺哪个；②四个目录存在；③读 `dist/.vite/manifest.json`，从 `isEntry` 的 chunk 沿 `imports`（不含 `dynamicImports`）收集首屏 JS 和 `css`，用 `zlib.gzipSync` 求和，JS > 80×1024 或 CSS > 20×1024 时失败；成功时打印两项体积。

- [ ] **Step 7: 构建验证**

Run: `npm run build`
Expected: 退出码 0，打印类似 `initial js 3.1 KB gz / css 0.0 KB gz`；`grep -c "cdn: undefined" dist/index.html` 输出 `1`。

- [ ] **Step 8: 写 `scripts/dev-backend.sh` 和 `scripts/seed-storage.sh`**

`dev-backend.sh`（`set -euo pipefail`）：
- 变量：`ROOT`（项目根）、`SRC=${OPENLIST_SRC:-$ROOT/../OpenList}`、`DIR=$ROOT/.dev-backend`、`BIN=$DIR/openlist`、`DATA=$DIR/data`、`STORE=$DIR/storage`、端口 5299。
- `start`：`$BIN` 不存在或带 `--rebuild` 时在 `$SRC` 执行 `go build -o "$BIN" .`；`$DATA/config.json` 不存在时写入 `{"dist_dir":"$ROOT/dist","temp_dir":"$DATA/temp","scheme":{"http_port":5299}}`；除非设置了 `INIT_WIZARD=1`，否则带 `OPENLIST_ADMIN_PASSWORD=admin` 启动 `"$BIN" server --data "$DATA"`（后台运行，日志 `$DIR/server.log`，pid 写 `$DIR/pid`）；轮询 `curl -sf http://localhost:5299/ping` 最多 60 秒；管理员存在时执行 `seed-storage.sh`。
- `stop`：按 pid 结束进程；`reset`：stop 后删除 `$DATA` 和 `$STORE`；`status`：打印是否在运行。

`seed-storage.sh`（幂等）：用 `admin` / `admin` 走 `POST /api/auth/login/hash`（密码先按 Global Constraints 哈希，可用 `printf '%s' 'admin-https://github.com/alist-org/alist' | shasum -a 256`）拿 token；`GET /api/admin/storage/list` 为空时 `POST /api/admin/storage/create`：`{"mount_path":"/本地存储","driver":"Local","order":0,"addition":"{\"root_folder_path\":\"$STORE\",\"thumbnail\":false}"}`；在 `$STORE` 下生成样例：`影视/剧集/某剧 第一季/` 里 4 个用 ffmpeg 生成的 5 秒 mp4（`testsrc`，其中一个配同名 `.chs.srt` 字幕）、`poster.jpg`（ffmpeg 抽帧）、`README.md`、`tvshow.nfo`；`文档/` 里 `中文 GBK.txt`（`iconv -t GBK` 生成）、`说明.md`、`config.json`、一个手写的最小 PDF、`Extras.zip`；`特殊字符/` 里文件名为 `a b#c?d%e+f&g.txt`、`emoji 🎬.txt` 的文件；`大目录/` 里 3000 个空文件 `file-0001.txt`…`file-3000.txt`。ffmpeg 不存在时跳过视频和图片。

- [ ] **Step 9: 验证本地后端**

Run: `chmod +x scripts/*.sh && scripts/dev-backend.sh start && curl -s http://localhost:5299/api/public/settings | head -c 120`
Expected: 输出以 `{"code":200` 开头；`ls .dev-backend/storage` 能看到 `影视 文档 特殊字符 大目录`。（第一次编译后端可能需要几分钟，放后台跑。）

- [ ] **Step 10: 写 README 并提交**

README：项目说明、`npm run dev`（代理到 5299）、`npm run build`、接入 OpenList 的两种方式（规格 §16.3）、`scripts/dev-backend.sh` 用法、致谢（旧前端 MIT，注明移植来源）。

```bash
git add -A
git commit -m "chore: scaffold openlist-web with build contract and dev backend"
```

---

### Task 2: 运行时配置与 HTTP 客户端

**Files:**
- Create: `src/config.ts`、`src/api/http.ts`、`src/api/types.ts`
- Test: `tests/config.test.ts`、`tests/api/http.test.ts`

**Interfaces:**
- Produces:
  - `interface AppConfig { apiBase: string; basePath: string; assetBase: string }`；`resolveConfig(raw: { cdn?: string; base_path?: string; api?: string } | undefined, origin: string): AppConfig`；`appConfig: AppConfig`（用 `window.OPENLIST_CONFIG` 和 `location.origin` 解析一次）。
  - `interface Resp<T> { code: number; message: string; data: T }`
  - `configureHttp(o: { apiBase: string; getToken: () => string; onUnauthorized: () => void }): void`
  - `request<T>(method: 'GET' | 'POST' | 'PUT', path: string, o?: { query?: Record<string, string | number | boolean | undefined>; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal; skipAuthRedirect?: boolean }): Promise<Resp<T>>`，以及 `get<T>(path, o?)`、`post<T>(path, body?, o?)`。永不 reject：网络错误 `code 0`，中止 `code -1`，非 JSON 响应 `code = HTTP 状态`、`data: null`。
  - `types.ts`：`Obj { name; size; is_dir; modified; created; sign; thumb; type; hash_info?: Record<string, string> | null; mount_details?: { total_space?: number; free_space?: number; used_space?: number; driver_name: string } }`、`User { id; username; base_path; role; permission; disabled; otp?: boolean; sso_id?: string }`、`FsListData { content: Obj[] | null; total; readme; header; write; provider }`、`FsGetData = Obj & { raw_url; readme; header; provider; related: Obj[] | null }`。

- [ ] **Step 1: 写失败测试**

`tests/config.test.ts`：

```ts
import { resolveConfig } from '~/config'
it('root deployment', () => expect(resolveConfig({ base_path: '/', cdn: '' }, 'http://h')).toEqual({ apiBase: 'http://h', basePath: '/', assetBase: '' }))
it('sub-path deployment', () => expect(resolveConfig({ base_path: '/list', cdn: '/list' }, 'http://h')).toEqual({ apiBase: 'http://h/list', basePath: '/list', assetBase: '/list' }))
it('explicit api and trailing slashes', () => expect(resolveConfig({ base_path: '/list/', api: 'https://api.x/' }, 'http://h')).toEqual({ apiBase: 'https://api.x', basePath: '/list', assetBase: '/list' }))
it('dev mode without injected values', () => expect(resolveConfig(undefined, 'http://localhost:5173')).toEqual({ apiBase: 'http://localhost:5173', basePath: '/', assetBase: '' }))
```

`tests/api/http.test.ts`（`vi.stubGlobal('fetch', …)`，每个用例前 `configureHttp({ apiBase: 'http://h', getToken: () => token, onUnauthorized })`）：

- `returns the envelope from a JSON body`：200 + `{"code":200,"message":"success","data":{"a":1}}` → `{ code: 200, message: 'success', data: { a: 1 } }`
- `uses the envelope code when HTTP status is also an error`：HTTP 403 + `{"code":403,"message":"password is incorrect or you have no permission","data":null}` → `code 403`，message 原样
- `maps a non-JSON 502 to code 502`：502 + `<html>bad gateway</html>` → `{ code: 502, data: null }`
- `maps a network failure to code 0`：fetch reject `TypeError('Failed to fetch')` → `code 0`，message `'Failed to fetch'`
- `maps an abort to code -1`：传入已中止的 signal → `code -1`
- `sends the raw token as Authorization`：token `'abc'` → 请求头 `Authorization: abc`；token 为空时不带此头
- `serializes query and skips undefined`：`get('/x', { query: { a: 1, b: undefined, c: true } })` → URL `http://h/api/x?a=1&c=true`
- `does not JSON-encode FormData, Blob or string bodies`：这三种原样传给 fetch，且不设 `Content-Type: application/json`
- `dedupes concurrent 401s`：三个请求同时返回 `code 401` → `onUnauthorized` 只调用 1 次；带 `skipAuthRedirect: true` 的请求不调用

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/config.test.ts tests/api/http.test.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现 `src/config.ts`、`src/api/types.ts`、`src/api/http.ts`**

`resolveConfig`：`basePath` 规范成以 `/` 开头、非根不带末尾斜杠；`apiBase` = `api` 去末尾斜杠，否则 `origin + (basePath === '/' ? '' : basePath)`；`assetBase` = `cdn ?? (basePath === '/' ? '' : basePath)`（`cdn` 为 `undefined` 或字面量字符串 `'undefined'` 都按未设置处理）。`request` 的 401 去重：触发后 1 秒内不再触发。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test -- tests/config.test.ts tests/api/http.test.ts`
Expected: PASS（4 + 9 个用例）

- [ ] **Step 5: 提交**

```bash
git add src/config.ts src/api tests/config.test.ts tests/api
git commit -m "feat(api): add runtime config resolution and http client"
```

---

### Task 3: 纯工具函数：路径、链接、格式化、文件类型、排序、隐藏规则、本地存储

**Files:**
- Create: `src/lib/path.ts`、`src/lib/links.ts`、`src/lib/format.ts`、`src/lib/filetype.ts`、`src/lib/sort.ts`、`src/lib/hide.ts`、`src/lib/storage.ts`
- Test: `tests/lib/path.test.ts`、`links.test.ts`、`format.test.ts`、`filetype.test.ts`、`sort.test.ts`、`hide.test.ts`

**Interfaces:**
- Consumes: `Obj`（Task 2）
- Produces:
  - `path.ts`：`normalizePath(p): string`、`joinPath(...parts): string`、`dirname(p): string`、`basename(p): string`、`extname(name): string`（小写、不带点）、`encodePath(p): string`、`decodePath(p): string`（坏的 `%` 序列保留原样）、`isAncestor(a, p): boolean`
  - `links.ts`：`directUrl(ctx: { apiBase: string; userBasePath: string }, path: string, sign?: string): string`、`proxyUrl(同上): string`、`fillUrlTemplate(tpl: string, v: { url: string; durl: string; name: string }): string`
  - `format.ts`：`formatSize(bytes): string`、`formatDate(iso): string`、`formatClock(seconds): string`
  - `filetype.ts`：`type FileKind = 'folder' | 'video' | 'audio' | 'image' | 'archive' | 'pdf' | 'doc' | 'text' | 'other'`、`fileKind(o: Pick<Obj, 'is_dir' | 'type' | 'name'>): FileKind`、`typeLabel(o, t: (k: string) => string): string`、`TEXT_EXTS: ReadonlySet<string>`
  - `sort.ts`：`type SortKey = 'name' | 'size' | 'type' | 'modified' | 'created'`、`interface SortState { key: SortKey | null; dir: 'asc' | 'desc' }`、`sortObjs<T extends Obj>(objs: readonly T[], s: SortState, locale: string, labelOf: (o: T) => string): T[]`、`nextSort(cur: SortState, clicked: SortKey): SortState`
  - `hide.ts`：`parseHideRules(text: string): RegExp[]`、`isHidden(path: string, rules: readonly RegExp[]): boolean`
  - `storage.ts`：`readJSON<T>(key, fallback: T, store = localStorage): T`、`writeJSON(key, value, store = localStorage): void`（解析失败返回 fallback，写入失败静默）

- [ ] **Step 1: 写失败测试（关键断言）**

```ts
// path.test.ts
expect(encodePath('/本地/a b#c?.mkv')).toBe('/%E6%9C%AC%E5%9C%B0/a%20b%23c%3F.mkv')
expect(decodePath('/a/100%')).toBe('/a/100%')
it('roundtrips awkward names', () => {
  for (const n of ['a b#c?d%e+f&g.txt', ' lead and trail ', 'emoji 🎬.txt', '中文 名.md', '%E4%B8%AD'])
    expect(decodePath(encodePath('/x/' + n))).toBe('/x/' + n)
})
expect(joinPath('/a/', '/b', 'c')).toBe('/a/b/c'); expect(joinPath('/', '')).toBe('/')
expect(dirname('/a/b.mkv')).toBe('/a'); expect(dirname('/a')).toBe('/'); expect(dirname('/')).toBe('/')
expect(basename('/a/b.mkv')).toBe('b.mkv'); expect(extname('x.TAR.GZ')).toBe('gz'); expect(extname('.bashrc')).toBe('')
expect(isAncestor('/a', '/a/b')).toBe(true); expect(isAncestor('/a', '/ab')).toBe(false); expect(isAncestor('/', '/x')).toBe(true)

// links.test.ts
expect(directUrl({ apiBase: 'http://h', userBasePath: '/' }, '/影视/a b.mkv', 's1')).toBe('http://h/d/%E5%BD%B1%E8%A7%86/a%20b.mkv?sign=s1')
expect(directUrl({ apiBase: 'http://h/list', userBasePath: '/user' }, '/a.txt', '')).toBe('http://h/list/d/user/a.txt')
expect(proxyUrl({ apiBase: 'http://h', userBasePath: '/' }, '/a.txt', 's')).toBe('http://h/p/a.txt?sign=s')
expect(fillUrlTemplate('iina://weblink?url=$edurl', { url: 'u', durl: 'http://h/d/a?sign=1', name: 'a' })).toBe('iina://weblink?url=http%3A%2F%2Fh%2Fd%2Fa%3Fsign%3D1')
expect(fillUrlTemplate('https://v/?src=$e_url&n=$name', { url: 'http://h/p/x.docx', durl: '', name: 'x.docx' })).toBe('https://v/?src=http%3A%2F%2Fh%2Fp%2Fx.docx&n=x.docx')
expect(fillUrlTemplate('$b_url', { url: 'http://h/a', durl: '', name: '' })).toBe(btoa('http://h/a'))

// format.test.ts（TZ=UTC）
expect(formatSize(0)).toBe('0 B'); expect(formatSize(1023)).toBe('1023 B'); expect(formatSize(1536)).toBe('1.5 KB')
expect(formatSize(880640)).toBe('860 KB'); expect(formatSize(1258291)).toBe('1.2 MB')
expect(formatSize(4520452079)).toBe('4.21 GB'); expect(formatSize(4002266349568)).toBe('3.64 TB')
expect(formatDate('2024-11-02T20:55:00+08:00')).toBe('2024-11-02 12:55')
expect(formatDate('0001-01-01T00:00:00Z')).toBe('')
expect(formatClock(723)).toBe('12:03'); expect(formatClock(3723)).toBe('1:02:03')

// filetype.test.ts（t 用一个返回中文的假函数）
expect(fileKind({ is_dir: true, type: 1, name: 'x' })).toBe('folder')
expect(fileKind({ is_dir: false, type: 2, name: 'a.mkv' })).toBe('video')
expect(fileKind({ is_dir: false, type: 0, name: 'a.7z' })).toBe('archive')
expect(fileKind({ is_dir: false, type: 0, name: 'a.iso' })).toBe('archive')
expect(fileKind({ is_dir: false, type: 4, name: 'README.md' })).toBe('doc')
expect(fileKind({ is_dir: false, type: 0, name: 'tvshow.nfo' })).toBe('text')
expect(typeLabel({ is_dir: false, type: 2, name: 'a.mkv' }, zhT)).toBe('MKV 视频')
expect(typeLabel({ is_dir: false, type: 4, name: 'README.md' }, zhT)).toBe('Markdown 文档')
expect(typeLabel({ is_dir: false, type: 0, name: 'Makefile' }, zhT)).toBe('文件')

// sort.test.ts
const names = (xs: Obj[]) => xs.map(x => x.name)
expect(names(sortObjs([f('a10'), f('a2'), f('A1'), d('zdir')], { key: 'name', dir: 'asc' }, 'zh-CN', l))).toEqual(['zdir', 'A1', 'a2', 'a10'])
expect(names(sortObjs([f('a', 10), f('b', 30), d('c')], { key: 'size', dir: 'desc' }, 'en', l))).toEqual(['c', 'b', 'a'])
expect(names(sortObjs([f('b'), d('a')], { key: null, dir: 'asc' }, 'en', l))).toEqual(['b', 'a'])  // 后端原顺序
expect(nextSort({ key: 'name', dir: 'asc' }, 'name')).toEqual({ key: 'name', dir: 'desc' })
expect(nextSort({ key: 'name', dir: 'desc' }, 'name')).toEqual({ key: null, dir: 'asc' })
expect(nextSort({ key: 'name', dir: 'asc' }, 'size')).toEqual({ key: 'size', dir: 'asc' })

// hide.test.ts
const rules = parseHideRules('/\\/README.md/i\n\n  \n/^\\/tmp\\//\nplain.txt\n/[/')
expect(rules).toHaveLength(3)                      // 坏正则 /[/ 被忽略；plain.txt 按字面量
expect(isHidden('/x/readme.md', rules)).toBe(true)
expect(isHidden('/tmp/a', rules)).toBe(true)
expect(isHidden('/a/plain.txt', rules)).toBe(true)
expect(isHidden('/a/b.txt', rules)).toBe(false)
```

`f(name, size?)` / `d(name)` 是测试里造 `Obj` 的小工具，`l` 返回固定类型名。

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/lib`
Expected: FAIL

- [ ] **Step 3: 实现上述函数**

要点：`formatSize` 用 1024 进制，B 取整数，KB 和 MB 最多 1 位小数并去掉 `.0`，GB 及以上固定 2 位小数；`formatDate` 年份 ≤ 1 视为空；`fillUrlTemplate` 照搬旧前端 `src/utils/str.ts` 的 `convertURL` 语义（`$[eb_]*url` 与 `$[eb_]*durl` 中的 `e` / `b` 按出现顺序的逆序依次做 `encodeURIComponent` / `btoa`），先替换 `$name`；`fileKind` 顺序：文件夹 → 后端 `type` 为 2/3/5 → 扩展名命中压缩包（`zip rar 7z tar gz tgz bz2 xz zst iso dmg`）、`pdf`、文档（`md markdown doc docx xls xlsx ppt pptx odt rtf epub`）→ `type === 4` 或扩展名在 `TEXT_EXTS` → 其他；`sortObjs` 在 `key` 非空时文件夹永远排前面，名称比较用 `Intl.Collator(locale, { numeric: true, sensitivity: 'base' })`，稳定排序；`parseHideRules` 对 `/…/flags` 形式用 `new RegExp`（失败忽略），其他非空行转义后当字面量。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test -- tests/lib`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/lib tests/lib
git commit -m "feat(lib): add path, link, format, filetype, sort and hide utilities"
```

---

### Task 4: i18n、路由、会话、主题

**Files:**
- Create: `src/i18n/index.ts`、`src/i18n/zh-CN.ts`、`src/i18n/en.ts`
- Create: `src/state/router.ts`、`src/state/session.ts`、`src/state/theme.ts`、`src/api/auth.ts`
- Test: `tests/i18n.test.ts`、`tests/state/router.test.ts`、`tests/state/session.test.ts`、`tests/state/theme.test.ts`

**Interfaces:**
- Consumes: `request/get/post`、`Resp`、`User`（Task 2）；`normalizePath`、`encodePath`、`decodePath`、`readJSON/writeJSON`（Task 3）
- Produces:
  - i18n：`type Locale = 'zh-CN' | 'en'`；`zh` 字典（`as const`），`en: Record<keyof typeof zh, string>`；`type DictKey = keyof typeof zh`；`detectLocale(navLang: string, saved: string | null): Locale`；`locale: Accessor<Locale>`；`setLocale(l: Locale): Promise<void>`（动态 import 字典、写 `olw.locale`、设置 `<html lang>`）；`t(key: DictKey, params?: Record<string, string | number>): string`（`{name}` 插值，缺键返回键名）。
  - router：`interface Loc { path: string; query: URLSearchParams }`；`type RouteName = 'login' | 'init' | 'files' | 'share' | 'transfer' | 'manage' | 'dev'`；`interface Route { name: RouteName; params: Record<string, string> }`；`parseLocation(basePath, pathname, search): Loc`；`matchRoute(path): Route`（`files` 的 `params.path`；`share` 的 `params.sid`、`params.path`；`transfer`、`manage` 的 `params.sub`）；`hrefFor(basePath, path, query?): string`；`initRouter(basePath): void`；`loc: Accessor<Loc>`；`route: Accessor<Route>`；`navigate(path, o?: { replace?: boolean; query?: Record<string, string | undefined> }): void`；`back(): void`。
  - auth API（`src/api/auth.ts`）：`fetchPublicSettings()`、`fetchInitStatus()`、`initSetup(b: { username; password; site_title })`、`fetchMe()`、`loginHash(b: { username; password; otp_code })`、`loginLdap(同)`、`logoutApi()`、`webauthnBeginLogin(username)`、`webauthnFinishLogin(username, session, credentialJSON)`，都返回 `Promise<Resp<…>>`。
  - session：`enum Perm { SeeHides = 0, AccessWithoutPassword, OfflineDownload, Write, Rename, Move, Copy, Remove, WebdavRead, WebdavManage, FtpRead, FtpManage, ReadArchives, Decompress, Share, CustomShareId }`；`hasPerm(u: Pick<User, 'role' | 'permission'>, p: Perm): boolean`（`role === 2` 恒真）；`settings`、`me` 两个 Accessor；`setting(key): string`、`settingBool(key): boolean`、`settingNum(key, fallback): number`；`token()`、`setToken(t)`、`clearToken()`；`isAdmin()`、`isGuest()`、`can(p)`；`boot(): Promise<{ initialized: boolean; meStatus: 'ok' | 'unauthorized' | 'error'; error?: string }>`；`logout(): Promise<void>`。
  - theme：`type ThemeMode = 'system' | 'light' | 'dark'`；`resolveTheme(mode, prefersDark: boolean): 'light' | 'dark'`；`themeMode: Accessor<ThemeMode>`；`setThemeMode(m)`（写 `olw.theme`，在 `<html>` 上设 `data-theme`）。

- [ ] **Step 1: 写失败测试**

```ts
// i18n.test.ts
expect(detectLocale('zh-TW', null)).toBe('zh-CN'); expect(detectLocale('en-US', null)).toBe('en')
expect(detectLocale('en-US', 'zh-CN')).toBe('zh-CN'); expect(detectLocale('fr', 'xx')).toBe('en')
await setLocale('zh-CN'); expect(t('status.total', { n: 12 })).toBe('共 12 个项目')
expect(t('no.such.key' as DictKey)).toBe('no.such.key')

// router.test.ts
const l = parseLocation('/list', '/list/%E5%BD%B1%E8%A7%86/a%20b', '?q=x')
expect(l.path).toBe('/影视/a b'); expect(l.query.get('q')).toBe('x')
expect(parseLocation('/list', '/list', '').path).toBe('/'); expect(parseLocation('/', '/', '').path).toBe('/')
it('parses and builds awkward paths', () => {
  const p = '/特殊字符/a b#c?d%e+f&g.txt'
  expect(parseLocation('/', hrefFor('/', p), '').path).toBe(p)
})
expect(matchRoute('/@s/abc/d/e')).toEqual({ name: 'share', params: { sid: 'abc', path: '/d/e' } })
expect(matchRoute('/@s/abc')).toEqual({ name: 'share', params: { sid: 'abc', path: '/' } })
expect(matchRoute('/@sx').name).toBe('files')
expect(matchRoute('/@login').name).toBe('login'); expect(matchRoute('/@init').name).toBe('init')
expect(matchRoute('/@manage/storages/3')).toEqual({ name: 'manage', params: { sub: 'storages/3' } })
expect(matchRoute('/影视')).toEqual({ name: 'files', params: { path: '/影视' } })
expect(hrefFor('/list', '/a#b', { q: '1', x: undefined })).toBe('/list/a%23b?q=1')
expect(hrefFor('/', '/')).toBe('/')

// session.test.ts
expect(hasPerm({ role: 2, permission: 0 }, Perm.Remove)).toBe(true)
expect(hasPerm({ role: 0, permission: 1 << 7 }, Perm.Remove)).toBe(true)
expect(hasPerm({ role: 0, permission: 0 }, Perm.Remove)).toBe(false)
// boot()（mock fetch）：settings 返回 503 时不算错误；init_status false → initialized false；
// 无 token 时 /me 返回 401 → meStatus 'unauthorized'；/me 返回访客 → meStatus 'ok' 且 isGuest()

// theme.test.ts
expect(resolveTheme('system', true)).toBe('dark'); expect(resolveTheme('light', true)).toBe('light')
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/i18n.test.ts tests/state`
Expected: FAIL

- [ ] **Step 3: 实现**

`zh-CN.ts` 本步只放这些测试和 Task 5–7 要用到的词条（`status.total: '共 {n} 个项目'` 等），后续任务往里加；`en.ts` 同步加英文。`boot()` 并行请求 settings、init_status、（有 token 时）me；无 token 时也请求 `/me`（后端返回访客）。`configureHttp` 的 `onUnauthorized` 在 `session.ts` 里接上：清 token，若当前路由不是 `login`、`init`、`share`，`navigate('/@login', { query: { redirect: 当前 path+search } })`。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test -- tests/i18n.test.ts tests/state`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/i18n src/state src/api/auth.ts tests/i18n.test.ts tests/state
git commit -m "feat(core): add i18n, router, session and theme state"
```

---

### Task 5: 设计令牌与基础组件

**Files:**
- Create: `src/styles/tokens.css`、`src/styles/base.css`、`src/styles/components.css`
- Create: `src/ui/Icon.tsx`、`src/ui/FileIcon.tsx`、`src/ui/Button.tsx`、`src/ui/Field.tsx`、`src/ui/Segmented.tsx`、`src/ui/Feedback.tsx`
- Create: `src/pages/dev/UiGallery.tsx`；Modify: `src/main.tsx`（挂载样式；开发模式下 `/@dev/ui` 显示画廊）
- Test: `tests/ui/basic.test.tsx`

**Interfaces:**
- Consumes: `FileKind`（Task 3）、`t`（Task 4）
- Produces:
  - `type IconName = 'back' | 'forward' | 'up' | 'refresh' | 'search' | 'chevron-down' | 'chevron-right' | 'upload' | 'plus' | 'download' | 'edit' | 'copy' | 'move' | 'delete' | 'share' | 'list' | 'grid' | 'moon' | 'sun' | 'close' | 'more' | 'retry' | 'stop' | 'broom' | 'gear' | 'link' | 'info' | 'folder-tree' | 'check' | 'warning' | 'play' | 'pause' | 'zoom-in' | 'zoom-out' | 'rotate' | 'subtitle' | 'external' | 'logout' | 'user' | 'lock'`；`<Icon name size? />`（16px 默认，1.5px 线框，currentColor）。
  - `<FileIcon kind: FileKind | 'nas' | 'cloud'; size?: 16 | 48 />`（颜色照规格 §6.1 文件图标表，照抄 `synology.html` 里 `f-*` 符号的路径）。
  - `<Button variant?: 'default' | 'primary' | 'danger' | 'ghost'; icon?: IconName; caret?: boolean; disabled?; onClick?; title? />`、`<IconButton icon label variant? />`。
  - `Field.tsx`：`<TextInput value onInput placeholder? autofocus? mono? />`、`<Select value options={{ value; label }[]} onChange />`、`<Checkbox checked indeterminate? onChange label? />`、`<Radio checked onChange label />`、`<Switch checked onChange />`。
  - `<Segmented value items={{ value; label?; icon? }[]} onChange />`。
  - `Feedback.tsx`：`<Spinner delay?: number />`（默认 300ms 后才显示）、`<Badge n />`、`<ProgressBar value tone?: 'blue' | 'teal' | 'green' />`、`<InfoBar onClose?>`、`<StatusDot on />`。

- [ ] **Step 1: 写失败测试 `tests/ui/basic.test.tsx`**

```tsx
it('Spinner stays hidden for the first 300ms', async () => {
  vi.useFakeTimers(); const { container } = render(() => <Spinner />)
  expect(container.querySelector('.spinner')).toBeNull()
  vi.advanceTimersByTime(300); await Promise.resolve()
  expect(container.querySelector('.spinner')).not.toBeNull()
})
it('Segmented reports the clicked value', () => {
  const onChange = vi.fn()
  const { getByText } = render(() => <Segmented value="list" items={[{ value: 'list', label: '列表' }, { value: 'grid', label: '网格' }]} onChange={onChange} />)
  fireEvent.click(getByText('网格')); expect(onChange).toHaveBeenCalledWith('grid')
})
it('disabled Button does not fire', () => {
  const onClick = vi.fn(); const { getByRole } = render(() => <Button disabled onClick={onClick}>删除</Button>)
  fireEvent.click(getByRole('button')); expect(onClick).not.toHaveBeenCalled()
})
it('FileIcon renders the folder colours', () => {
  const { container } = render(() => <FileIcon kind="folder" />)
  expect(container.innerHTML).toContain('#ffc64a')
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/ui/basic.test.tsx`
Expected: FAIL

- [ ] **Step 3: 实现样式和组件**

`tokens.css`：`:root` 写规格 §6.1 亮色变量，`[data-theme="dark"]` 写暗色变量；尺寸变量 `--h-top: 46px; --h-addr: 44px; --h-tool: 42px; --h-row: 28px; --radius: 3px`。`base.css`：盒模型、系统字体栈（规格 §6.2）、13px 基础字号、滚动条、`:focus-visible` 2px 蓝色描边、`@media (prefers-reduced-motion: reduce) { * { transition: none !important } }`。组件样式照 `synology.html` 的 `.btn`、`.seg2`、`.badge`、`.pb`、`.dot` 等写成 `components.css`。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test -- tests/ui/basic.test.tsx`
Expected: PASS

- [ ] **Step 5: 目视检查**

Run: `npm run dev`，浏览器打开 `http://localhost:5173/@dev/ui`
Expected: 画廊里的按钮、分段控件、勾选框、单选、开关、进度条、角标、10 种文件图标与 `docs/superpowers/specs/2026-11-28-mockups/synology.html` 的对应元素一致；切换 `data-theme="dark"` 后颜色变暗且文字可读。

- [ ] **Step 6: 提交**

```bash
git add src/styles src/ui src/pages/dev src/main.tsx tests/ui/basic.test.tsx
git commit -m "feat(ui): add Synology-style tokens and basic components"
```

---

### Task 6: 浮层组件、虚拟列表、Markdown

**Files:**
- Create: `src/ui/Dialog.tsx`、`src/ui/Menu.tsx`、`src/ui/Toast.tsx`、`src/ui/VirtualList.tsx`、`src/ui/Markdown.tsx`、`src/lib/virtual.ts`、`src/lib/menu-position.ts`
- Modify: `src/pages/dev/UiGallery.tsx`（加演示）
- Test: `tests/lib/virtual.test.ts`、`tests/lib/menu-position.test.ts`、`tests/ui/overlay.test.tsx`

**Interfaces:**
- Consumes: Task 5 组件、`t`
- Produces:
  - `visibleRange(scrollTop, viewportH, rowH, count, overscan = 10): { start: number; end: number }`（`end` 不含）
  - `clampMenuPosition(x, y, w, h, vw, vh, margin = 4): { x: number; y: number }`
  - `<Dialog open title width? onClose onConfirm? footer? danger?>`；`confirmDialog(o: { title: string; message: string; okText?: string; danger?: boolean }): Promise<boolean>`；`promptDialog(o: { title: string; label?: string; initial?: string; selectBase?: boolean; validate?: (v: string) => string | null }): Promise<string | null>`（`selectBase` 时默认选中不含扩展名的部分）。
  - `type MenuItem = { id: string; label: string; icon?: IconName; shortcut?: string; disabled?: boolean; danger?: boolean; onSelect: () => void } | { separator: true }`；`openMenu(anchor: { x: number; y: number } | DOMRect, items: MenuItem[]): void`；`closeMenu(): void`。
  - `toast: { info(msg: string, action?: { label: string; onClick: () => void }): void; success(…); error(…) }`，最多同时 3 条，4 秒后消失，错误 6 秒。
  - `<VirtualList count rowHeight overscan? class? renderRow={(i: number) => JSX.Element} before? after? ref?={(api: { scrollToIndex(i: number): void; scrollTop(): number }) => void} />`：滚动容器内依次是 `before`、虚拟行区、`after`。
  - `<Markdown source: string />`：首次渲染时 `await import('marked')` 和 `import('dompurify')`，加载中显示 `<Spinner />`。

- [ ] **Step 1: 写失败测试**

```ts
expect(visibleRange(0, 280, 28, 1000)).toEqual({ start: 0, end: 20 })
expect(visibleRange(2800, 280, 28, 1000)).toEqual({ start: 90, end: 120 })
expect(visibleRange(0, 280, 28, 5)).toEqual({ start: 0, end: 5 })
expect(visibleRange(-50, 280, 28, 1000)).toEqual({ start: 0, end: 20 })
expect(clampMenuPosition(1190, 700, 200, 300, 1200, 800)).toEqual({ x: 996, y: 496 })
expect(clampMenuPosition(10, 10, 200, 300, 1200, 800)).toEqual({ x: 10, y: 10 })
```

`tests/ui/overlay.test.tsx`：
- `Dialog closes on Escape and confirms on Enter`：Esc 调 `onClose`，在输入框里按 Enter 调 `onConfirm`。
- `confirmDialog resolves false when cancelled`。
- `VirtualList renders only visible rows for 10000 items`：容器高度 280（给 jsdom 设 `clientHeight`），`rowHeight 28` → 渲染的行数 ≤ 30。
- `menu items are keyboard navigable`：打开菜单后 ↓ ↓ Enter 触发第二个可用项（跳过 separator 和 disabled）。

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/lib/virtual.test.ts tests/lib/menu-position.test.ts tests/ui/overlay.test.tsx`
Expected: FAIL

- [ ] **Step 3: 实现**

浮层统一挂在 `document.body` 下的一个 portal；Dialog 打开时焦点落在第一个输入框或主按钮上，Tab 在对话框内循环，关闭后焦点回到打开前的元素；遮罩 `rgba(30,40,50,.45)`；样式照 `synology.html` 的 `.dlg`。Menu 点击外部、Esc、滚动、窗口失焦都关闭。Toast 深石板灰底 `#2b3542`、白字、左下角。

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/ui src/lib/virtual.ts src/lib/menu-position.ts src/pages/dev tests
git commit -m "feat(ui): add dialog, menu, toast, virtual list and markdown"
```

---

### Task 7: 应用框架、顶栏、登录与初始化

**Files:**
- Create: `src/App.tsx`、`src/shell/TopBar.tsx`、`src/shell/UserMenu.tsx`
- Create: `src/pages/login/LoginPage.tsx`、`src/pages/login/InitPage.tsx`、`src/pages/login/flow.ts`、`src/pages/login/passkey.ts`
- Modify: `src/main.tsx`（`initRouter`、`setLocale(detectLocale(...))`、`boot()` 后渲染 `<App />`）
- Test: `tests/pages/login-flow.test.ts`

**Interfaces:**
- Consumes: router、session、auth API、i18n、theme（Task 4）；UI（Task 5、6）
- Produces:
  - `hashPassword(pwd: string): Promise<string>`
  - `type LoginOutcome = { kind: 'ok'; token: string } | { kind: 'need-otp' } | { kind: 'too-many' } | { kind: 'error'; message: string }`；`interpretLogin(r: Resp<{ token: string } | null>): LoginOutcome`
  - `acceptSsoMessage(e: { origin: string; data: unknown }, apiOrigin: string): string | null`
  - `redirectTarget(query: URLSearchParams): string`（只接受以单个 `/` 开头的站内路径，否则 `'/'`）
  - `<TopBar items={{ id: 'files' | 'transfer' | 'manage'; label: string; href: string; badge?: number }[]} active />`（本期只传 `files`）；`<UserMenu />`（语言、主题、退出登录；访客时显示「登录」按钮）
  - `<App />`：按 `route().name` 渲染页面；`initialized === false` 时跳 `/@init`；`files` 路由在本任务先渲染占位（Task 8 替换）。

- [ ] **Step 1: 写失败测试**

```ts
expect(await hashPassword('admin')).toBe('6fcb57cd10b2c11d765dcf16148d99130afd895082af83725ee8bb181b1d2b0f')
expect(interpretLogin({ code: 200, message: 'success', data: { token: 't' } })).toEqual({ kind: 'ok', token: 't' })
expect(interpretLogin({ code: 402, message: 'Invalid 2FA code', data: null })).toEqual({ kind: 'need-otp' })
expect(interpretLogin({ code: 429, message: 'too many', data: null })).toEqual({ kind: 'too-many' })
expect(interpretLogin({ code: 401, message: 'invalid username or password', data: null })).toEqual({ kind: 'error', message: 'invalid username or password' })
expect(acceptSsoMessage({ origin: 'http://h', data: { token: 'x' } }, 'http://h')).toBe('x')
expect(acceptSsoMessage({ origin: 'http://evil', data: { token: 'x' } }, 'http://h')).toBeNull()
expect(acceptSsoMessage({ origin: 'http://h', data: 'nope' }, 'http://h')).toBeNull()
const q = (s: string) => new URLSearchParams(s)
expect(redirectTarget(q('redirect=%2F%E5%BD%B1%E8%A7%86%3Fq%3D1'))).toBe('/影视?q=1')
expect(redirectTarget(q('redirect=%2F%2Fevil.com'))).toBe('/')
expect(redirectTarget(q('redirect=https%3A%2F%2Fevil.com'))).toBe('/')
expect(redirectTarget(q(''))).toBe('/')
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/pages/login-flow.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现 `flow.ts`，再写页面**

- `hashPassword`：`crypto.subtle.digest('SHA-256', new TextEncoder().encode(pwd + '-https://github.com/alist-org/alist'))` 转小写十六进制。
- `LoginPage`（规格 §12.1）：浅灰蓝底 `#eef2f6` + 居中白卡片 360px；用户名、密码、（`need-otp` 后出现并聚焦的）验证码、「记住用户名」（只写 `olw.username`）、通栏蓝色「登录」；`ldap_login_enabled` 时出现 LDAP 开关（提示语 `ldap_login_tips`，走 `loginLdap`，明文密码）；`sso_login_enabled` 时 SSO 按钮：`sso_compatibility_mode` 为 true 时 `location.href = apiBase + '/api/auth/sso?method=sso_get_token'`，否则 `window.open(同地址, 'authPopup', 'width=500,height=600')` 并用 `acceptSsoMessage` 过滤 `message` 事件；地址带 `?token=` 时直接 `setToken` 并跳 `redirectTarget`；`webauthn_login_enabled` 时「用通行密钥登录」按钮并尝试 conditional mediation（`passkey.ts`：`webauthnBeginLogin` → `PublicKeyCredential.parseRequestOptionsFromJSON(data.options.publicKey)` → `navigator.credentials.get` → `webauthnFinishLogin(username, data.session, JSON.stringify(cred.toJSON()))`）；访客可用时显示「以访客身份浏览」；`too-many` 显示"尝试次数过多，请稍后再试"。
- `InitPage`（规格 §12.2）：同样的卡片；站点标题、管理员用户名、密码、确认密码（不一致时禁用提交）→ `initSetup` → 自动 `loginHash` → `setToken` → 跳 `/`；已初始化时直接跳 `/`。
- `TopBar`、`UserMenu`：照 `synology.html` 的 `.top.light`；退出登录调 `logout()`（`GET /api/auth/logout` 后清 token，跳 `/@login`）。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test -- tests/pages/login-flow.test.ts`
Expected: PASS

- [ ] **Step 5: 对接后端验证**

Run: `scripts/dev-backend.sh reset && INIT_WIZARD=1 scripts/dev-backend.sh start && npm run dev`，浏览器打开 `http://localhost:5173/`
Expected: 自动跳到 `/@init`；填写后进入首页（占位页）；退出后到 `/@login`；错误密码提示后端的错误文字；用 `admin` 登录后回到首页。然后 `scripts/dev-backend.sh stop && scripts/dev-backend.sh reset && scripts/dev-backend.sh start`（恢复带管理员和样例数据的状态）。

- [ ] **Step 6: 提交**

```bash
git add src/App.tsx src/shell src/pages/login src/main.tsx tests/pages/login-flow.test.ts
git commit -m "feat(auth): add app shell, top bar, login and init pages"
```

---

### Task 8: 文件数据层、文件夹树、文件页骨架

**Files:**
- Create: `src/api/fs.ts`、`src/state/files.ts`、`src/state/prefs.ts`
- Create: `src/ui/FolderTree.tsx`、`src/ui/FolderPicker.tsx`
- Create: `src/pages/files/FilePage.tsx`、`AddressBar.tsx`、`StatusBar.tsx`、`EmptyState.tsx`、`PasswordPrompt.tsx`
- Modify: `src/App.tsx`（`files` 路由渲染 `FilePage`）
- Test: `tests/api/fs.test.ts`、`tests/state/files.test.ts`、`tests/pages/address.test.ts`

**Interfaces:**
- Consumes: http、types（Task 2）；path、hide、storage（Task 3）；session、router（Task 4）；UI（Task 5、6）
- Produces:
  - `fs.ts`：`fsList(p: { path: string; password?: string; page?: number; perPage?: number; refresh?: boolean }, signal?: AbortSignal): Promise<Resp<FsListData>>`、`fsGet(path, password?)`、`fsDirs(path, password?)`、`fsMkdir(path)`、`fsRename(path, name)`、`fsBatchRename(srcDir, pairs: { src_name: string; new_name: string }[])`、`fsCopy(o: { srcDir; dstDir; names: string[]; conflict: 'skip' | 'overwrite' | 'merge' })`、`fsMove(o: { srcDir; dstDir; names; conflict: 'skip' | 'overwrite' })`、`fsRemove(dir, names)`、`fsRemoveEmptyDirs(srcDir)`、`fsSearch(o: { parent; keywords; page; perPage; password? })`、`fsDecompress(o: { srcDir; dstDir; names; archivePass: string; putIntoNewDir: boolean; overwrite: boolean })`、`fsPutText(path, text, o: { overwrite: boolean; password?: string })`。
  - `prefs.ts`：`interface Prefs { sort: SortState; rowHeight: 24 | 28 | 36; view: 'list' | 'grid'; treeWidth: number; treeCollapsed: boolean; colWidths: { size: number; type: number; modified: number; created: number }; showCreated: boolean; uploadOverwrite: boolean; uploadAsTask: boolean; expanded: string[]; readmeCollapsed: boolean }`；`prefs: Prefs`（Solid store）；`setPref<K extends keyof Prefs>(k: K, v: Prefs[K]): void`（持久化到 `olw.prefs`）；默认值：`{ key: 'name', dir: 'asc' }`、28、`'list'`、220、false、`{ size: 92, type: 124, modified: 148, created: 148 }`、false、false、false、[]、false。
  - `files.ts`：`type DirState = { kind: 'loading' } | { kind: 'ready' } | { kind: 'need-password' } | { kind: 'no-storage' } | { kind: 'error'; message: string; code: number }`；`interface DirData { path: string; objs: Obj[]; allObjs: Obj[]; total: number; readme: string; header: string; write: boolean; provider: string; page: number; hasMore: boolean }`（`objs` 是套用 `hide_files` 之后的列表，`allObjs` 是原始列表，Task 11 找 readme 时用）；`createDirStore(deps: { list: typeof fsList; hideRules: () => RegExp[]; pageSize: () => number })` 返回 `{ state; data; open(path, o?: { page?: number; refresh?: boolean }): Promise<void>; loadMore(): Promise<void>; retry(): Promise<void>; submitPassword(pwd: string): Promise<void>; invalidate(...paths: string[]): void }`；`passwordFor(path, map: Record<string, string>): string`；单例 `dir`。
  - `<FolderTree current: string; onSelect(path: string): void; rootIconFor?(name: string): 'nas' | 'cloud' />`；`pickFolder(o: { title: string; initial: string }): Promise<string | null>`。
  - `parseTypedPath(input: string): string`（地址栏手输路径：去掉首尾空白、合并斜杠、补前导 `/`、去末尾 `/`）。

- [ ] **Step 1: 写失败测试**

`tests/api/fs.test.ts`（mock `request`，断言方法、路径和请求体）：
- `fsCopy({ srcDir: '/a', dstDir: '/b', names: ['x'], conflict: 'merge' })` → `POST /fs/copy`，`{ src_dir: '/a', dst_dir: '/b', names: ['x'], overwrite: false, skip_existing: false, merge: true }`
- `fsMove(…, conflict: 'skip')` → `/fs/move`，`skip_existing: true, overwrite: false, merge: false`
- `fsList({ path: '/a', perPage: 0 })` → `/fs/list`，`{ path: '/a', password: '', page: 1, per_page: 0, refresh: false }`
- `fsDecompress(…)` → `/fs/archive/decompress`，含 `name: [...]`、`inner_path: '/'`、`cache_full: true`
- `fsSearch(…)` → `/fs/search`，`scope: 0`
- `fsPutText('/a/新 建.txt', 'hi', { overwrite: true })` → `PUT /fs/put`，请求头 `File-Path: '%2Fa%2F%E6%96%B0%20%E5%BB%BA.txt'`、`Overwrite: 'true'`，请求体 `'hi'`

`tests/state/files.test.ts`（用假的 `list`）：
- `serves cached listing immediately then revalidates`：第二次 `open('/a')` 时 `data()` 立刻有值、`state().kind === 'ready'`，后台请求返回新内容后 `data().objs` 被替换
- `aborts the previous request when opening another path`：第一次请求的 signal 变成 aborted
- `maps 403 password error to need-password and retries with the stored password`：`submitPassword('p')` 后再次请求带 `password: 'p'`，子路径 `/a/b` 也带上
- `maps storage-not-found to no-storage`：message 含 `please add a storage` 或 `storage not found`
- `maps network error to error state; retry reloads`：`code 0` → `kind 'error'`；`retry()` 再请求一次并恢复 `ready`
- `applies hide_files rules`：`hideRules` 返回 `[/\/README.md/i]` 时 `objs` 不含 `README.md`，`allObjs` 仍含
- `load_more appends the next page`：`pageSize` 为 2、`total` 5 → `loadMore()` 后 4 条、`hasMore true`，再一次 5 条、`hasMore false`
- `passwordFor('/a/b/c', { '/a': 'x', '/a/b': 'y' })` → `'y'`；`passwordFor('/z', {...})` → `''`

`tests/pages/address.test.ts`：`parseTypedPath('  本地存储//影视/ ')` → `'/本地存储/影视'`；`parseTypedPath('')` → `'/'`。

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/api/fs.test.ts tests/state/files.test.ts tests/pages/address.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现**

- `files.ts`：缓存是最多 20 个目录的 LRU（`Map` 维护顺序）；`open` 先中止上一个请求；分页：`settings('pagination_type') === 'all'` 时 `perPage 0`，否则用 `default_page_size`；`pagination` 模式由 `open(path, { page })` 直接换页；密码表存 `sessionStorage['olw.pwd']`；`?pwd=` 参数在 `FilePage` 里预先写入密码表。
- `FilePage` 布局：地址行（后退、前进、地址栏、刷新、右侧留给 Task 11 的搜索框）、工具栏占位（Task 10）、左侧 `FolderTree`（宽度和收起状态来自 `prefs`，可拖动调宽 160–400px）、右侧内容区（本任务先用简单列表显示名字，Task 9 换成表格）、`StatusBar`（`共 N 个项目`；`mount_details` 存在时显示可用空间和用量条）。状态：`loading` 显示 Spinner；`need-password` 显示 `PasswordPrompt`；`no-storage` 和空目录显示 `EmptyState`（管理员有「添加存储」按钮，第三期接上路由，本期链接到 `/@manage/storages`）；`error` 显示信息和「重试」。
- `FolderTree`：根为 `/`，子节点用 `fsDirs` 按需加载，展开状态存 `prefs.expanded`；当前路径的祖先自动展开；第一级节点图标：管理员能拿到存储列表前一律 `nas`（第三期再接驱动名判断云朵）。
- `AddressBar`：路径分段用 `›` 分隔、最后一段加粗；点空白处变成输入框，回车 `navigate(parseTypedPath(v))`，Esc 取消。

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2
Expected: PASS

- [ ] **Step 5: 对接后端验证**

Run: `scripts/dev-backend.sh start && npm run dev`，登录后打开 `http://localhost:5173/`
Expected: 看到「本地存储」；树能逐级展开到 `影视/剧集/某剧 第一季`；点树节点和地址栏分段都能跳转；在地址栏手输 `/本地存储/文档` 回车跳转；浏览器后退前进正常；刷新 `http://localhost:5173/本地存储/特殊字符` 能直接打开；`README.md` 默认被隐藏（`hide_files` 默认规则）。

- [ ] **Step 6: 提交**

```bash
git add src/api/fs.ts src/state/files.ts src/state/prefs.ts src/ui/FolderTree.tsx src/ui/FolderPicker.tsx src/pages/files src/App.tsx tests
git commit -m "feat(files): add directory store, folder tree and file page skeleton"
```

---

### Task 9: 文件表格、网格、选择与键盘

**Files:**
- Create: `src/lib/selection.ts`、`src/lib/typeahead.ts`、`src/state/selection.ts`
- Create: `src/pages/files/FileTable.tsx`、`src/pages/files/FileGrid.tsx`、`src/pages/files/keyboard.ts`
- Modify: `src/pages/files/FilePage.tsx`、`StatusBar.tsx`
- Test: `tests/lib/selection.test.ts`、`tests/lib/typeahead.test.ts`、`tests/lib/sort-perf.test.ts`

**Interfaces:**
- Consumes: `sortObjs`、`nextSort`、`fileKind`、`typeLabel`、`formatSize`、`formatDate`（Task 3）；`VirtualList`、`FileIcon`、`Checkbox`（Task 5、6）；`dir`、`prefs`（Task 8）
- Produces:
  - `interface Sel { selected: ReadonlySet<string>; anchor: string | null; cursor: string | null }`；`emptySel: Sel`
  - `type SelAction = { t: 'click'; name: string } | { t: 'toggle'; name: string } | { t: 'range'; name: string } | { t: 'move'; delta: number; extend?: boolean; keep?: boolean } | { t: 'home' | 'end'; extend?: boolean } | { t: 'space' } | { t: 'all' } | { t: 'clear' } | { t: 'prune' }`
  - `reduceSel(s: Sel, a: SelAction, order: readonly string[]): Sel`
  - `createTypeahead(timeoutMs = 500, now = () => Date.now()): (ch: string) => string`；`findByPrefix(order: readonly string[], prefix: string, from: string | null): string | null`
  - `state/selection.ts`：`sel: Accessor<Sel>`、`dispatchSel(a: SelAction): void`、`visibleOrder: Accessor<string[]>`（当前排序 + 过滤后的名字顺序）、`selectedObjs: Accessor<Obj[]>`；切换目录时自动 `clear`，列表刷新时 `prune`。
  - `keyboard.ts`：`fileKeymap(e: KeyboardEvent): { action: SelAction } | { command: 'open' | 'up' | 'delete' | 'rename' | 'copy' | 'cut' | 'paste' | 'selectAll' } | { type: string } | null`

- [ ] **Step 1: 写失败测试**

```ts
const O = ['a', 'b', 'c', 'd', 'e']
let s = reduceSel(emptySel, { t: 'click', name: 'b' }, O)
expect([...s.selected]).toEqual(['b']); expect(s.anchor).toBe('b'); expect(s.cursor).toBe('b')
s = reduceSel(s, { t: 'range', name: 'd' }, O); expect([...s.selected].sort()).toEqual(['b', 'c', 'd']); expect(s.anchor).toBe('b')
s = reduceSel(s, { t: 'toggle', name: 'a' }, O); expect(s.selected.has('a')).toBe(true); expect(s.anchor).toBe('a')
s = reduceSel(reduceSel(emptySel, { t: 'click', name: 'd' }, O), { t: 'move', delta: 1 }, O); expect([...s.selected]).toEqual(['e'])
s = reduceSel(reduceSel(emptySel, { t: 'click', name: 'b' }, O), { t: 'move', delta: 2, extend: true }, O); expect([...s.selected].sort()).toEqual(['b', 'c', 'd'])
s = reduceSel(reduceSel(emptySel, { t: 'click', name: 'b' }, O), { t: 'move', delta: 1, keep: true }, O); expect([...s.selected]).toEqual(['b']); expect(s.cursor).toBe('c')
s = reduceSel(s, { t: 'space' }, O); expect([...s.selected].sort()).toEqual(['b', 'c'])
expect(reduceSel(reduceSel(emptySel, { t: 'click', name: 'e' }, O), { t: 'move', delta: 5 }, O).cursor).toBe('e')  // 到底不越界
expect(reduceSel(emptySel, { t: 'move', delta: 1 }, O).cursor).toBe('a')                                         // 没有光标时从第一项开始
expect(reduceSel(emptySel, { t: 'all' }, O).selected.size).toBe(5)
expect([...reduceSel({ selected: new Set(['a', 'x']), anchor: 'x', cursor: 'x' }, { t: 'prune' }, O).selected]).toEqual(['a'])

let now = 0; const ta = createTypeahead(500, () => now)
expect(ta('s')).toBe('s'); now = 100; expect(ta('h')).toBe('sh'); now = 700; expect(ta('x')).toBe('x')
expect(findByPrefix(['Apple', 'banana', 'Bob'], 'b', 'banana')).toBe('Bob')
expect(findByPrefix(['Apple', 'banana', 'Bob'], 'b', 'Bob')).toBe('banana')   // 回绕
expect(findByPrefix(['Apple'], 'z', null)).toBeNull()

it('sorts 20000 objects quickly', () => {
  const objs = Array.from({ length: 20000 }, (_, i) => mk(`file-${(i * 7919) % 20000}.txt`))
  const t0 = performance.now(); sortObjs(objs, { key: 'name', dir: 'asc' }, 'zh-CN', () => '')
  expect(performance.now() - t0).toBeLessThan(500)
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/lib/selection.test.ts tests/lib/typeahead.test.ts tests/lib/sort-perf.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现选择模型，再写表格和网格**

- `FileTable`（规格 §8.3，样式照 `synology.html`）：列为勾选框 32px · 名称（弹性）· 大小（右对齐，文件夹空）· 文件类型 · 修改日期（· 可选的创建日期）；表头 `--head` 底、列间短竖线、蓝色 ▲▼；表头右边缘可拖动调宽（48–480px，存 `prefs.colWidths`）；表头右键菜单切换「创建日期」；点表头 `setPref('sort', nextSort(...))`；行高取 `prefs.rowHeight`；名称是 `<a href={hrefFor(...)}>`，左键 `preventDefault`；鼠标：单击 `click`、Ctrl/⌘ 单击 `toggle`、Shift 单击 `range`、勾选框 `toggle`、双击打开（文件夹 `navigate`，文件交给 Task 13 的查看器，本任务先 `toast.info` 占位）、点空白处 `clear`；用 `VirtualList` 渲染；光标行有 1px 蓝色内描边。
- `FileGrid`：方块 120×132（48px 图标或 `obj.thumb` 缩略图 + 两行文件名），按容器宽度算每行个数，按行虚拟滚动；选择规则同表格（←→ 移动 1，↑↓ 移动一行）。
- `keyboard.ts`：↑↓ PageUp PageDown Home End（带 Shift 扩展、Ctrl/⌘ 只移光标）、Space、Ctrl/⌘+A、Esc、Enter、Backspace / Alt+↑、Delete、F2、Ctrl/⌘+C/X/V、可打印字符交给打字跳转；输入框内不处理。命令型结果在 Task 10 接上，本任务先处理选择、打开、上一级。
- 状态栏：`已选择 M 个项目（X）`，选中项含文件夹时追加"含 K 个文件夹"。
- 分页（设置 `pagination_type`）：`pagination` 时状态栏右侧显示翻页器（上一页、`第 p / P 页`、下一页），翻页改地址的 `?page=`；`load_more` 时在 `VirtualList` 的 `after` 放「加载更多」按钮调 `dir.loadMore()`；`auto_load_more` 时滚到距底部 5 行以内自动 `dir.loadMore()`；`all` 时什么都不显示。

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2
Expected: PASS

- [ ] **Step 5: 对接后端验证**

Run: `npm run dev`，打开 `/本地存储/大目录`
Expected: 3000 行滚动流畅，开发者工具里表格行 DOM 少于 60 个；Shift、Ctrl/⌘ 多选和全选正确；方向键、PageDown、Home、End 移动光标且保持在可视区；输入 `file-12` 跳到 `file-0012.txt`；点「大小」表头两次后恢复原顺序；拖动列宽后刷新页面仍保持；切到网格视图后选择规则一致；行高三档切换生效（暂时在开发者工具里改 `olw.prefs` 验证，Task 10 加入视图菜单）。

- [ ] **Step 6: 提交**

```bash
git add src/lib/selection.ts src/lib/typeahead.ts src/state/selection.ts src/pages/files tests/lib
git commit -m "feat(files): add virtualized table and grid with explorer-style selection"
```

---

### Task 10: 工具栏、右键菜单、文件操作、复制粘贴

**Files:**
- Create: `src/lib/rename.ts`、`src/state/clipboard.ts`、`src/pages/files/actions.ts`、`src/pages/files/Toolbar.tsx`
- Create: `src/pages/files/dialogs/BatchRenameDialog.tsx`、`CopyMoveDialog.tsx`、`DeleteDialog.tsx`、`DecompressDialog.tsx`、`DetailsDialog.tsx`、`PasteDialog.tsx`
- Modify: `FilePage.tsx`、`FileTable.tsx`、`FileGrid.tsx`、`keyboard.ts`
- Test: `tests/lib/rename.test.ts`、`tests/pages/actions.test.ts`

**Interfaces:**
- Consumes: `fs.ts`（Task 8）、`dir`、`selectedObjs`、`dispatchSel`（Task 8、9）、`confirmDialog`、`promptDialog`、`openMenu`、`toast`、`pickFolder`（Task 6、8）、`can`、`Perm`、`setting`（Task 4）、`directUrl`（Task 3）
- Produces:
  - `type RenameRule = { kind: 'replace'; find: string; replace: string; regex: boolean; caseSensitive: boolean } | { kind: 'affix'; prefix: string; suffix: string } | { kind: 'sequence'; template: string; start: number; step: number }`；`interface RenamePreview { from: string; to: string; conflict: boolean; unchanged: boolean }`；`previewRename(names: readonly string[], rule: RenameRule, existing: readonly string[]): RenamePreview[]`（`affix` 的后缀插在扩展名前；`sequence` 模板变量 `{n}`、`{n:W}`（补零到 W 位）、`{name}`（不含扩展名）、`{ext}`（含点））
  - `clipboard.ts`：`clip: Accessor<{ mode: 'copy' | 'cut'; dir: string; names: string[] } | null>`、`setClip(v)`、`clearClip()`
  - `actions.ts`：`interface ActionCtx { dir: string; selection: Obj[]; write: boolean; can: (p: Perm) => boolean; clip: ReturnType<typeof clip>; target: 'file' | 'folder' | 'multi' | 'blank' }`；`type ActionId = 'open' | 'openNewTab' | 'download' | 'copyLink' | 'copyPath' | 'rename' | 'batchRename' | 'copyTo' | 'moveTo' | 'cut' | 'copy' | 'paste' | 'delete' | 'decompress' | 'details' | 'mkdir' | 'newFile' | 'upload' | 'uploadFolder' | 'removeEmptyDirs' | 'refresh' | 'selectAll'`；`interface FileAction { id: ActionId; label: DictKey; icon?: IconName; shortcut?: string; when(c: ActionCtx): boolean; run(c: ActionCtx): void | Promise<void> }`；`actionsFor(c: ActionCtx): FileAction[]`（按规格 §8.5 的顺序）；`runAction(id: ActionId, c: ActionCtx): Promise<void>`。`upload` / `uploadFolder` 的 `run` 在 Task 12 接上。

- [ ] **Step 1: 写失败测试**

```ts
// rename.test.ts
const r = (names: string[], rule: RenameRule, existing = names) => previewRename(names, rule, existing).map(p => p.to)
expect(r(['S1E1.mkv'], { kind: 'replace', find: 'S(\\d)E', replace: 'S0$1E', regex: true, caseSensitive: true })).toEqual(['S01E1.mkv'])
expect(r(['a.mkv', 'b'], { kind: 'affix', prefix: '[x]', suffix: '_v2' })).toEqual(['[x]a_v2.mkv', '[x]b_v2'])
expect(r(['x.mkv', 'y.mkv'], { kind: 'sequence', template: 'S01E{n:2}{ext}', start: 1, step: 1 })).toEqual(['S01E01.mkv', 'S01E02.mkv'])
expect(r(['x.mkv'], { kind: 'sequence', template: '{name}-{n}', start: 7, step: 1 })).toEqual(['x-7'])
const p = previewRename(['a.txt', 'b.txt'], { kind: 'replace', find: 'a', replace: 'b', regex: false, caseSensitive: true }, ['a.txt', 'b.txt'])
expect(p[0]).toMatchObject({ to: 'b.txt', conflict: true })     // 与未改名的现有文件撞名
expect(p[1]).toMatchObject({ unchanged: true, conflict: false })
expect(previewRename(['a', 'b'], { kind: 'sequence', template: 'same', start: 1, step: 1 }, ['a', 'b']).every(x => x.conflict)).toBe(true)  // 新名字互相重复
expect(previewRename(['a'], { kind: 'replace', find: 'a', replace: 'x/y', regex: false, caseSensitive: true }, ['a'])[0].conflict).toBe(true)  // 含 /

// actions.test.ts
const ids = (c: Partial<ActionCtx>) => actionsFor({ ...base, ...c }).map(a => a.id)
// 访客，无任何权限，选中一个文件
expect(ids({ target: 'file', can: () => false, write: false })).toEqual(['open', 'openNewTab', 'download', 'copyLink', 'details'])
// 管理员，选中一个压缩包
expect(ids({ target: 'file', can: () => true, write: true, selection: [zip] })).toEqual(['open', 'openNewTab', 'download', 'copyLink', 'rename', 'copyTo', 'moveTo', 'cut', 'copy', 'delete', 'decompress', 'details'])
// 空白处：meta 允许写入但用户没有写权限位（只有复制权限）→ 仍可新建和上传；剪贴板里是复制的内容 → 出现粘贴
expect(ids({ target: 'blank', can: p => p === Perm.Copy, write: true, clip: { mode: 'copy', dir: '/x', names: ['a'] } })).toEqual(['mkdir', 'newFile', 'upload', 'uploadFolder', 'paste', 'refresh', 'selectAll'])
// 剪切的内容需要移动权限才能粘贴
expect(ids({ target: 'blank', can: p => p === Perm.Copy, write: true, clip: { mode: 'cut', dir: '/x', names: ['a'] } })).not.toContain('paste')
```

`base` 是测试里的默认上下文（`dir: '/a'`、空选择、`clip: null`）。

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/lib/rename.test.ts tests/pages/actions.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现**

- 权限规则：新建、新建文本、上传要 `can(Write) || write`；重命名、批量重命名要 `Rename`；移动、剪切要 `Move`；复制到、复制要 `Copy`；删除、删除空文件夹要 `Remove`；解压要 `Decompress` 且单选压缩包（`fileKind === 'archive'`）；粘贴要剪贴板非空、可写、并按 `mode` 要 `Move` 或 `Copy`。下载、复制直链只对文件；打包下载、分享、离线下载第二期再加。
- `Toolbar`（规格 §8.1，照 `synology.html`）：`[上传 ▾]` 蓝色、`[新增 ▾]`（新建文件夹、新建文本文件）| 下载 · 重命名 · 复制到 · 移动到 · 删除 · 更多 ▾（解压、批量重命名、复制直链、删除空文件夹、详细信息）……最右是 `Segmented` 视图切换，再右是视图菜单（行高三档、显示创建日期）；用 `ResizeObserver` 把放不下的按钮依次挪进「更多」。
- 各对话框和接口照规格 §8.8：新建文件夹和重命名用 `promptDialog`（重命名 `selectBase: true`）；新建文本文件建好后打开查看器编辑模式（Task 13 接上，本任务先刷新列表）；复制到 / 移动到用 `pickFolder` + 同名策略单选（跳过 / 覆盖 / 合并，合并仅复制）；删除用 `confirmDialog({ danger: true })`；跨存储操作成功后 `toast.info(t('ops.taskCreated'))`；每个操作成功后 `dir.invalidate(相关目录)` 并重新打开当前目录。
- 复制粘贴：Ctrl/⌘+C、X 写入 `clip`；在另一目录 Ctrl/⌘+V 打开 `PasteDialog`（"复制 3 项到 当前文件夹"，同名：跳过 / 覆盖，Enter 确认），剪切粘贴成功后 `clearClip()`；在同一目录粘贴给出提示不执行。
- 右键：行上右键时若该行未选中先 `click` 它，再 `openMenu(e, actionsFor(...) 映射成 MenuItem)`；空白处右键用 `target: 'blank'`。

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2
Expected: PASS

- [ ] **Step 5: 对接后端验证**

Run: `npm run dev`，在 `/本地存储/文档` 里逐项操作
Expected: 新建文件夹、新建文本文件、重命名（F2）、批量重命名预览和执行、复制到 / 移动到（含跳过和覆盖）、删除（Delete 键）、解压 `Extras.zip`、详细信息、复制直链（粘贴到新标签页能下载）、Ctrl/⌘+C 后到另一文件夹 Ctrl/⌘+V 都成功，列表即时刷新；对 `特殊字符/a b#c?d%e+f&g.txt` 重命名和复制直链都正确；以无权限的访客身份（先在后端把访客启用，或用 `curl` 改访客权限）只看到浏览类菜单项。

- [ ] **Step 6: 提交**

```bash
git add src/lib/rename.ts src/state/clipboard.ts src/pages/files tests
git commit -m "feat(files): add toolbar, context menu, file operations and clipboard"
```

---

### Task 11: 搜索、说明文档、公告

**Files:**
- Create: `src/pages/files/SearchBox.tsx`、`src/pages/files/ReadmePanel.tsx`、`src/pages/files/Announcement.tsx`
- Modify: `FilePage.tsx`、`FileTable.tsx`（搜索模式多一列「位置」）、`src/state/selection.ts`（`visibleOrder` 套用过滤）
- Test: `tests/pages/search.test.ts`

**Interfaces:**
- Consumes: `fsSearch`、`dir`、`Markdown`、`InfoBar`、`setting`、`settingBool`、`readJSON/writeJSON`
- Produces:
  - `filterByName<T extends { name: string }>(objs: readonly T[], q: string): T[]`（不区分大小写的子串匹配，空串返回原数组）
  - `announcementKey(text: string): string`（内容的简单哈希，作为 `olw.announcement.dismissed` 的值）
  - `readmeSource(d: DirData, objs: Obj[], autorender: boolean): { kind: 'inline'; text: string } | { kind: 'file'; obj: Obj } | null`（优先接口的 `readme`，其次在 `autorender` 为真时找 `readme.md` / `README.md`，**从原始未过滤的列表里找**，因为默认会被 `hide_files` 隐藏）
  - 搜索模式：地址 `?q=关键词` 时内容区显示搜索结果（每页 100 条，滚到底自动加载下一页）。

- [ ] **Step 1: 写失败测试**

```ts
expect(filterByName([{ name: 'Show.S01E01.mkv' }, { name: 'poster.jpg' }], 's01').map(o => o.name)).toEqual(['Show.S01E01.mkv'])
expect(filterByName([{ name: 'a' }], '')).toHaveLength(1)
expect(announcementKey('hello')).toBe(announcementKey('hello'))
expect(announcementKey('hello')).not.toBe(announcementKey('hello!'))
expect(readmeSource(dirWith({ readme: '# hi' }), [], true)).toEqual({ kind: 'inline', text: '# hi' })
expect(readmeSource(dirWith({ readme: '' }), [mk('README.md')], true)).toMatchObject({ kind: 'file' })
expect(readmeSource(dirWith({ readme: '' }), [mk('README.md')], false)).toBeNull()
```

`readmeSource` 的第二个参数传 `dir.data().allObjs`（Task 8 定义的未过滤列表）。

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/pages/search.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现**

- `SearchBox`（地址行右侧 220px，规格 §8.7）：输入即过滤当前列表；`search_index` 设置不为 `none` 时下拉出现「在 {当前目录} 及子文件夹中搜索」，回车或点击后 `navigate(当前目录, { query: { q } })`；Esc 清空。搜索结果用同一个 `FileTable`，多一列「位置」（父目录，可点击跳转），双击文件夹进入、双击文件打开其目录并开启查看器。
- `ReadmePanel`：接口 `header` 在列表前（`VirtualList` 的 `before`），readme 在列表后（`after`），可折叠（`prefs.readmeCollapsed`）；`kind: 'file'` 时用 `directUrl` 拉取文本。
- `Announcement`：文件页顶部淡蓝信息条，Markdown 渲染，× 关闭后写 `announcementKey`。

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2
Expected: PASS

- [ ] **Step 5: 对接后端验证**

Run: `npm run dev`
Expected: 根目录顶部显示默认公告，关闭后刷新不再出现；`影视/剧集/某剧 第一季` 列表下方渲染 `README.md`、可折叠；搜索框输入 `S01` 即时过滤；`search_index` 为 `none` 时没有全盘搜索项（在后端把设置改成 `database` 并构建索引后，`?q=` 搜索能返回结果）。

- [ ] **Step 6: 提交**

```bash
git add src/pages/files src/state tests
git commit -m "feat(files): add folder search, readme panel and announcement"
```

---

### Task 12: 上传

**Files:**
- Create: `src/api/upload.ts`、`src/api/multipart.ts`、`src/state/uploads.ts`
- Create: `src/pages/files/upload/UploadPanel.tsx`、`DropZone.tsx`、`pick.ts`
- Modify: `actions.ts`（接上 `upload`、`uploadFolder`）、`FilePage.tsx`、`src/App.tsx`（上传面板全局挂载）
- Test: `tests/api/upload.test.ts`、`tests/api/multipart.test.ts`、`tests/state/uploads.test.ts`、`tests/pages/pick.test.ts`

**Interfaces:**
- Consumes: `appConfig`、`token`、`settingBool`、`settingNum`、`passwordFor`、`joinPath`、`dir.invalidate`
- Produces:
  - `interface UploadHooks { onProgress(percent: number, bytesPerSec: number): void; onStatus(s: 'uploading' | 'backending'): void; signal: AbortSignal }`
  - `interface UploadOpts { overwrite: boolean; asTask: boolean; password: string }`
  - `xhrSend(o: { method: 'PUT' | 'POST'; url: string; headers: Record<string, string>; body?: Blob | null; signal: AbortSignal; onUploadProgress?(loaded: number, total: number): void }): Promise<{ status: number; body: unknown }>`
  - `streamUpload(file: File, dstPath: string, o: UploadOpts, h: UploadHooks): Promise<void>`：`PUT {apiBase}/api/fs/put`，请求头 `Authorization`、`File-Path: encodeURIComponent(dstPath)`、`As-Task: String(o.asTask)`、`Content-Type: file.type || 'application/octet-stream'`、`Last-Modified: String(file.lastModified)`、`Password`、`Overwrite: String(o.overwrite)`；进度 100% 后 `onStatus('backending')`；响应 `code !== 200` 抛错。
  - `interface MpIo { post(path: string, headers: Record<string, string>): Promise<Resp<any> | undefined>; put(path: string, headers: Record<string, string>, body: Blob, onProgress: (loaded: number) => void): Promise<Resp<any> | undefined>; get(path: string): Promise<Resp<any> | undefined>; sleep(ms: number): Promise<void> }`（`undefined` 表示传输层失败）
  - `multipartUpload(file: File, dstPath: string, o: UploadOpts & { chunkMB: number }, h: UploadHooks, io?: MpIo, fallback: typeof streamUpload = streamUpload): Promise<void>`（所有"退回流式上传"都调用 `fallback`，测试里注入假的）：**照搬旧前端 `src/pages/home/uploads/multipart.ts` 的协议与重试逻辑**（文件 ≤ chunkMB 直接 `streamUpload`；`init` 带 `X-File-Size`、`X-Chunk-Size`、`File-Path` 等请求头，最多重试 3 次；`data: null` 退回 `streamUpload`；按 `received` 区间跳过已有分片；同时 3 个分片；429 / 409 和传输层失败时退避重试，最多 400 次；`failed_retriable` 时先单独发第 0 片；`complete` 断开后每 2 秒轮询 `status`，404 或 `completed` 视为成功）。
  - `uploadFile(file, dstPath, o: UploadOpts, h: UploadHooks): Promise<void>`：`multipart_enabled` 为 true 时走 `multipartUpload`（`chunkMB = settingNum('multipart_chunk_size', 10)`），否则 `streamUpload`。
  - `uploads.ts`：`interface UploadItem { id: string; name: string; relPath: string; dir: string; size: number; status: 'pending' | 'uploading' | 'backending' | 'done' | 'error' | 'canceled'; progress: number; speed: number; error?: string }`；`MAX_CONCURRENT = 2`；`uploads: Accessor<UploadItem[]>`；`activeCount: Accessor<number>`；`enqueue(files: { file: File; relPath: string }[], targetDir: string, o: { overwrite: boolean; asTask: boolean }): void`；`cancel(id)`、`retry(id)`、`clearFinished()`。实现为工厂 `createUploadQueue(deps: { uploadFn: (file: File, dstPath: string, o: UploadOpts, h: UploadHooks) => Promise<void>; onFinished: (dir: string) => void; passwordFor: (dir: string) => string; max?: number })`，返回上面这些成员；模块默认导出一个用 `uploadFile`、`dir.invalidate`、`passwordFor` 接好的实例（测试用工厂注入假的 `uploadFn` 和 `onFinished`）。
  - `pick.ts`：`filesFromInput(list: FileList | File[]): { file: File; relPath: string }[]`（有 `webkitRelativePath` 用它，否则用文件名）；`filesFromDrop(items: DataTransferItemList | { webkitGetAsEntry(): FileSystemEntry | null }[]): Promise<{ file: File; relPath: string }[]>`（递归目录，`readEntries` 反复调用直到返回空数组）。

- [ ] **Step 1: 写失败测试**

`tests/api/upload.test.ts`（用假的 `XMLHttpRequest`）：
- `streamUpload sends the expected headers`：`dstPath '/本地存储/a b#.txt'` → `File-Path` 为 `%2F%E6%9C%AC%E5%9C%B0%E5%AD%98%E5%82%A8%2Fa%20b%23.txt`，`Overwrite 'false'`、`As-Task 'true'`、`Authorization` 为 token
- `streamUpload throws the backend message`：响应 `{"code":500,"message":"no space"}` → reject 且 message 为 `no space`

`tests/api/multipart.test.ts`（内存里的假 `MpIo`，`sleep` 立即返回，文件用 `new File([new Uint8Array(25 * MB)], 'big.bin')`，`chunkMB 10`）：
- `falls back to stream when init returns data null`
- `uploads only the missing chunks on resume`：`init` 返回 `received: [[0, 0]]`、`total_chunks 3` → 只 PUT 第 1、2 片
- `retries a chunk after 429 flow control`：第 1 片第一次返回 `code 429`，第二次 200 → 成功
- `sends chunk 0 alone first when the session is failed_retriable`：第 0 片的请求完成之前，没有其他分片请求发出
- `resumes an interrupted multipart session`：`complete` 返回 `undefined`（连接断开）→ 轮询 `status`，第二次返回 `completed` → resolve
- `small files go straight to stream`：5MB 文件不调用 `init`

`tests/state/uploads.test.ts`（注入可控的 `uploadFn`）：
- `runs at most two uploads at once`：入队 5 个，同时处于 `uploading` 的 ≤ 2
- `cancel aborts the signal and marks canceled`
- `retry re-queues a failed item`
- `builds the destination path from targetDir and relPath`：`enqueue([{ file, relPath: 'A/b.txt' }], '/本地存储')` → `uploadFn` 收到 `'/本地存储/A/b.txt'`
- `invalidates the target directory when an upload finishes`

`tests/pages/pick.test.ts`：目录 `A` 含 `b.txt` 和子目录 `C/d.txt`，`readEntries` 第一次返回 1 项、第二次 1 项、第三次空 → 结果 `relPath` 为 `['A/b.txt', 'A/C/d.txt']`；`filesFromInput` 对带 `webkitRelativePath: 'X/y.txt'` 的文件返回 `'X/y.txt'`。

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/api/upload.test.ts tests/api/multipart.test.ts tests/state/uploads.test.ts tests/pages/pick.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现**

速度用 1 秒窗口算、指数平滑（α = 0.3）；进度取历史最大值，不回退。`UploadPanel`（规格 §8.9）：有上传时出现在右下角，标题行"上传中 3/10 · 12.4 MB/s"，可折叠，每行显示名字、进度条、速度、状态、重试 / 取消，底部「清除已完成」；`activeCount() > 0` 时注册 `beforeunload` 提示。`DropZone`：文件页上 `dragenter` 含文件时显示整页放置提示层，`drop` 后 `filesFromDrop` → `enqueue(..., 当前目录, { overwrite: prefs.uploadOverwrite, asTask: prefs.uploadAsTask })`。上传菜单底部两个勾选项写 `prefs.uploadOverwrite`、`prefs.uploadAsTask`。

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2
Expected: PASS

- [ ] **Step 5: 对接后端验证**

Run: `npm run dev`；先生成测试文件 `mkfile -n 60m /tmp/olw-60m.bin`（macOS）
Expected: 上传小文件、60MB 文件（后端 `multipart_enabled` 打开时走分片，面板显示进度和速度）、拖入一个含子文件夹的文件夹，都出现在列表里且层级正确；上传中刷新页面会弹确认；勾选"覆盖同名"后重复上传同名文件成功；在浏览器开发者工具把网络切成 Offline 再恢复，分片上传能继续完成。

- [ ] **Step 6: 提交**

```bash
git add src/api/upload.ts src/api/multipart.ts src/state/uploads.ts src/pages/files src/App.tsx tests
git commit -m "feat(upload): add stream and resumable multipart uploads with queue panel"
```

---

### Task 13: 全屏查看器（图片、文本、Markdown、PDF、自定义预览）

**Files:**
- Create: `src/lib/encoding.ts`、`src/pages/viewer/kind.ts`、`Viewer.tsx`、`ImageView.tsx`、`TextView.tsx`、`MarkdownView.tsx`、`PdfView.tsx`、`IframeView.tsx`、`Unsupported.tsx`
- Modify: `src/pages/files/FilePage.tsx`（路径是文件时叠加查看器）、`FileTable.tsx` / `FileGrid.tsx`（双击文件打开）、`actions.ts`（`open`、`newFile` 后进入编辑）
- Test: `tests/lib/encoding.test.ts`、`tests/pages/viewer-kind.test.ts`

**Interfaces:**
- Consumes: `fsGet`、`fsPutText`、`directUrl`、`fillUrlTemplate`、`extname`、`TEXT_EXTS`、`Markdown`、`navigate`、`hrefFor`、`dir`、`sel`
- Produces:
  - `decodeBytes(buf: ArrayBuffer, enc?: string): { text: string; encoding: string }`（不指定时：`FF FE` 开头按 `utf-16le`；否则先 UTF-8 严格解码，失败改 `gb18030`）
  - `type ViewKind = 'image' | 'video' | 'audio' | 'markdown' | 'text' | 'pdf' | 'iframe' | 'none'`
  - `interface IframePreview { name: string; template: string }`；`parseIframePreviews(json: string, filename: string): IframePreview[]`（设置格式 `{"doc,docx": {"Microsoft": "https://…$e_url"}}`，坏 JSON 返回 `[]`）
  - `viewKindOf(o: Obj, iframes: IframePreview[]): ViewKind`（`type` 5/2/3 → image/video/audio；`md`、`markdown` → markdown；`pdf` → pdf；`type 4` 或 `TEXT_EXTS` → text（`html` 也算 text）；有自定义预览 → iframe；否则 none）
  - `neighbor(objs: readonly Obj[], current: string, delta: 1 | -1): Obj | null`（跳过文件夹，到头返回 null）
  - `<Viewer path: string; onClose(): void />`；文件页状态 `viewerPath: Accessor<string | null>`

- [ ] **Step 1: 写失败测试**

```ts
const enc = (a: number[]) => new Uint8Array(a).buffer
expect(decodeBytes(new TextEncoder().encode('你好').buffer)).toEqual({ text: '你好', encoding: 'utf-8' })
expect(decodeBytes(enc([0xd6, 0xd0, 0xce, 0xc4]))).toEqual({ text: '中文', encoding: 'gb18030' })
expect(decodeBytes(enc([0xff, 0xfe, 0x2d, 0x4e]))).toEqual({ text: '中', encoding: 'utf-16le' })
expect(decodeBytes(enc([0xd6, 0xd0]), 'big5').encoding).toBe('big5')

const ifr = parseIframePreviews('{"doc,docx":{"Microsoft":"https://v/?src=$e_url","Google":"https://g/?u=$e_url"}}', 'a.DOCX')
expect(ifr.map(i => i.name)).toEqual(['Microsoft', 'Google'])
expect(parseIframePreviews('not json', 'a.docx')).toEqual([])
expect(viewKindOf(o('a.mkv', 2), [])).toBe('video'); expect(viewKindOf(o('a.jpg', 5), [])).toBe('image')
expect(viewKindOf(o('README.md', 4), [])).toBe('markdown'); expect(viewKindOf(o('tvshow.nfo', 0), [])).toBe('text')
expect(viewKindOf(o('page.html', 0), [])).toBe('text'); expect(viewKindOf(o('a.pdf', 0), [])).toBe('pdf')
expect(viewKindOf(o('a.docx', 0), ifr)).toBe('iframe'); expect(viewKindOf(o('a.bin', 0), [])).toBe('none')
const list = [dirObj('sub'), o('a.mkv', 2), o('b.txt', 4), o('c.jpg', 5)]
expect(neighbor(list, 'a.mkv', 1)?.name).toBe('b.txt'); expect(neighbor(list, 'a.mkv', -1)).toBeNull()
expect(neighbor(list, 'c.jpg', 1)).toBeNull()
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/lib/encoding.test.ts tests/pages/viewer-kind.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现**

- 路由衔接（规格 §9.1）：在应用内双击文件 → `navigate(文件路径)`，`FilePage` 发现 `dirname(path)` 等于当前目录、且列表里有这个文件 → 设 `viewerPath`，列表保持渲染；直接访问文件地址时 → `fsGet(path)`：`is_dir` 就按目录打开，否则 `dir.open(dirname(path))` 后设 `viewerPath`。关闭：上一条历史就是该目录时 `history.back()`，否则 `navigate(目录, { replace: true })`；关闭后把光标设到这个文件并 `scrollToIndex`。左右键切换用 `neighbor` + `navigate(新路径, { replace: true })`。
- `Viewer` 外壳（规格 §9.1，群晖式）：`position: fixed; inset: 0`；顶栏 48px `#11161c`：左侧文件名和 `序号 / 总数`，右侧半透明白底小按钮（复制链接、下载、按类型的额外按钮、更多：详细信息、在新标签页打开），最右是 ×；两侧圆形上一个 / 下一个按钮；底部一行大小、类型、修改时间；图片和视频的背景 `rgba(15,20,26,.92)`，文本、Markdown、PDF 用白色内容面板。各视图组件 `lazy()` 加载。
- `ImageView`：适应窗口；滚轮和 `+` `-` 缩放（0.1–10 倍）；双击在 1:1 和适应之间切换；放大后拖动；`R` 旋转 90°。
- `TextView`：`fetch(raw_url)` 取 `ArrayBuffer` → `decodeBytes`；顶栏有编码下拉（UTF-8、GB18030、Big5、Shift_JIS、UTF-16LE）；> 2MB 先显示"文件较大，仍要打开？"；有写权限时可编辑，Ctrl/⌘+S 调 `fsPutText(path, text, { overwrite: true, password })`，有未保存修改时关闭前 `confirmDialog`。
- `MarkdownView`：渲染视图，有写权限时可切到 `TextView` 编辑。
- `PdfView`：`<iframe src={raw_url}>`；8 秒内 iframe 没加载出内容时提示"该存储不支持在线预览 PDF"并给下载按钮。
- `IframeView`：`fillUrlTemplate(template, { url: raw_url, durl: directUrl(...), name: encodeURIComponent(name) })`，多个时顶栏下拉切换。
- `Unsupported`：大号 `FileIcon`、大小、下载、复制链接，以及可用的自定义预览。

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2
Expected: PASS

- [ ] **Step 5: 对接后端验证**

Run: `npm run dev`
Expected: 双击 `poster.jpg` 打开深色查看器，缩放、拖动、旋转正常；←→ 切到相邻文件（地址栏跟着变）；Esc 回到列表、滚动位置和光标还在；直接打开 `http://localhost:5173/本地存储/文档/中文 GBK.txt` 显示正确中文、编码显示 GB18030；编辑 `config.json` 后 Ctrl/⌘+S 保存，重新打开内容已更新；`说明.md` 渲染正确；PDF 能看；`特殊字符/a b#c?d%e+f&g.txt` 能打开且地址栏可复制分享。

- [ ] **Step 6: 提交**

```bash
git add src/lib/encoding.ts src/pages/viewer src/pages/files tests
git commit -m "feat(viewer): add full-screen viewer for images, text, markdown, pdf and iframe previews"
```

---

### Task 14: 视频和音频

**Files:**
- Create: `src/lib/subtitle.ts`、`src/lib/resume.ts`、`src/lib/players.ts`、`src/pages/viewer/VideoView.tsx`、`src/pages/viewer/AudioView.tsx`
- Modify: `src/pages/viewer/Viewer.tsx`（视频、音频的顶栏额外按钮）
- Test: `tests/lib/subtitle.test.ts`、`tests/lib/resume.test.ts`、`tests/lib/players.test.ts`

**Interfaces:**
- Consumes: `fsGet` 返回的 `raw_url`、`related`；`fillUrlTemplate`、`directUrl`、`extname`、`basename`、`settingBool`、`setting`、`toast`
- Produces:
  - `srtToVtt(srt: string): string`、`assToVtt(ass: string): string`、`subtitleCandidates(videoName: string, related: readonly Obj[]): Obj[]`（扩展名 srt / vtt / ass / ssa，且文件名以视频去扩展名的部分开头）、`defaultSubtitle(c: readonly Obj[]): Obj | null`（优先文件名匹配 `/(chs|sc|zh|简)/i`，否则第一个）
  - `createResumeStore(storage: Storage, key = 'olw.resume', max = 200): { get(path: string): number | null; set(path: string, pos: number, duration: number): void }`（只有 `10 ≤ pos ≤ 0.95 × duration` 时 `get` 返回位置；超过 95% 时 `set` 删除记录；超过 200 条淘汰最旧）
  - `type Platform = 'Windows' | 'MacOS' | 'Linux' | 'Android' | 'iOS'`；`interface ExternalPlayer { id: string; name: string; scheme: string; platforms: Platform[] }`；`externalPlayers: ExternalPlayer[]`（**照搬旧前端 `src/utils/players.ts` 的清单和 scheme**，去掉 `requiresItem` 的条目）；`detectPlatform(ua: string, platform: string, maxTouchPoints: number): Platform`；`playersFor(p: Platform): ExternalPlayer[]`

- [ ] **Step 1: 写失败测试**

```ts
expect(srtToVtt('1\r\n00:00:01,000 --> 00:00:02,500\r\nHello\r\n\r\n2\r\n00:01:00,000 --> 00:01:01,000\r\nBye\r\n'))
  .toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello\n\n00:01:00.000 --> 00:01:01.000\nBye\n')
expect(assToVtt('[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\an8}Hi\\Nthere, friend'))
  .toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHi\nthere, friend\n')
const rel = [o('Show.S01E01.chs.srt'), o('Show.S01E01.eng.ass'), o('Show.S01E01.nfo'), o('Other.srt')]
expect(subtitleCandidates('Show.S01E01.mkv', rel).map(x => x.name)).toEqual(['Show.S01E01.chs.srt', 'Show.S01E01.eng.ass'])
expect(defaultSubtitle(subtitleCandidates('Show.S01E01.mkv', rel))?.name).toBe('Show.S01E01.chs.srt')

const st = createResumeStore(memoryStorage(), 'k', 3)
st.set('/a', 5, 100); expect(st.get('/a')).toBeNull()
st.set('/a', 50, 100); expect(st.get('/a')).toBe(50)
st.set('/a', 96, 100); expect(st.get('/a')).toBeNull()
st.set('/b', 20, 100); st.set('/c', 20, 100); st.set('/d', 20, 100); st.set('/e', 20, 100)
expect(st.get('/b')).toBeNull(); expect(st.get('/e')).toBe(20)

expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe('MacOS')
expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe('iOS')
expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32', 0)).toBe('Windows')
expect(playersFor('MacOS').map(p => p.id)).toContain('iina')
expect(playersFor('MacOS').map(p => p.id)).not.toContain('potplayer')
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/lib/subtitle.test.ts tests/lib/resume.test.ts tests/lib/players.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现**

- `VideoView`（规格 §9.3）：`<video controls preload="metadata" src={raw_url}>`，`video_autoplay` 决定自动播放；字幕候选拉取文本 → 转 VTT → `URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }))` 挂成 `<track>`，顶栏「字幕」下拉选择或关闭；续播：每 5 秒和暂停、关闭时 `set`，加载后 `get` 有值就跳过去并在左下角提示"已从 12:03 继续 · 从头播放"；`error.code` 为 3 或 4 时换成"浏览器无法播放这个格式"面板（外部播放器按钮 + 复制直链 + 下载）；顶栏常驻「用其他播放器打开」下拉。外部播放器 URL：`fillUrlTemplate(scheme, { url: raw_url, durl: directUrl(...), name })`。
- `AudioView`：居中的 `<audio controls>`、文件名、封面（`audio_cover` 设置）；`audio_autoplay`；「自动播放下一首」勾选项（存 `olw.audioNext`），播完后切到 `neighbor` 里下一个音频。

- [ ] **Step 4: 跑测试确认通过**

Run: 同 Step 2
Expected: PASS

- [ ] **Step 5: 对接后端验证**

Run: `npm run dev`，打开 `影视/剧集/某剧 第一季`
Expected: 双击样例 mp4 直接播放，`.chs.srt` 字幕默认显示，可切换或关闭；播到一半关闭再打开，从上次位置继续并有提示；把一个文件改名成 `.mkv` 但内容不可解码（如 `cp tvshow.nfo broken.mkv`）时显示"浏览器无法播放"面板，IINA 按钮链接格式正确；音频（可用 ffmpeg 从样例视频抽一段 mp3 放进存储）能播放、自动下一首生效。

- [ ] **Step 6: 提交**

```bash
git add src/lib/subtitle.ts src/lib/resume.ts src/lib/players.ts src/pages/viewer tests
git commit -m "feat(viewer): add native video and audio playback with subtitles and resume"
```

---

### Task 15: 手机适配、暗色检查、整体验证

**Files:**
- Modify: `src/styles/*.css`、`src/shell/TopBar.tsx`、`src/pages/files/FilePage.tsx`、`Toolbar.tsx`、`FileTable.tsx`、`AddressBar.tsx`、`src/pages/viewer/Viewer.tsx`
- Create: `src/lib/swipe.ts`
- Test: `tests/lib/swipe.test.ts`

**Interfaces:**
- Consumes: 前面所有任务
- Produces: `swipeDirection(start: { x: number; y: number; t: number }, end: { x: number; y: number; t: number }, threshold = 60): 'left' | 'right' | null`（水平位移 ≥ 阈值、且大于竖直位移的 1.5 倍、时长 ≤ 600ms 才算）

- [ ] **Step 1: 写失败测试**

```ts
expect(swipeDirection({ x: 300, y: 100, t: 0 }, { x: 200, y: 110, t: 200 })).toBe('left')
expect(swipeDirection({ x: 100, y: 100, t: 0 }, { x: 180, y: 105, t: 200 })).toBe('right')
expect(swipeDirection({ x: 100, y: 100, t: 0 }, { x: 140, y: 100, t: 200 })).toBeNull()   // 不足 60px
expect(swipeDirection({ x: 100, y: 100, t: 0 }, { x: 200, y: 190, t: 200 })).toBeNull()   // 太斜
expect(swipeDirection({ x: 300, y: 100, t: 0 }, { x: 200, y: 100, t: 900 })).toBeNull()   // 太慢
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npm test -- tests/lib/swipe.test.ts`
Expected: FAIL

- [ ] **Step 3: 实现窄屏规则（规格 §15）**

`@media (max-width: 767px)`：顶栏只留 logo、导航图标和头像；文件夹树变成左侧抽屉（汉堡按钮打开，瞬间出现、无动画，点遮罩关闭）；地址栏只显示最后两段，点开可编辑；表格只留勾选框、名称、大小；工具栏只留「上传」「新增」和「⋯」（其余放进底部操作面板）；触屏（`pointer: coarse`）时勾选框常显、图标按钮 40px、点一下即打开、长按 500ms 进入多选；查看器全屏、用 `swipeDirection` 左右切换。暗色：逐页检查所有文字对比度和边框可见，修正遗漏的硬编码颜色（`grep -rn '#[0-9a-fA-F]\{6\}' src --include=*.tsx` 应只剩文件图标颜色）。

- [ ] **Step 4: 跑测试确认通过**

Run: `npm test`
Expected: 全部 PASS

- [ ] **Step 5: 整体验证**

Run: `npm run typecheck && npm test && npm run build && scripts/dev-backend.sh start`，然后浏览器打开 `http://localhost:5299/`（这次由后端托管 `dist/`）
Expected:
- `npm run build` 打印的首屏 JS ≤ 80KB gz、CSS ≤ 20KB gz；
- 后端托管下刷新任意深层地址正常；页面标题是站点标题；
- 从 Task 7 到 Task 14 的验证项在 `http://localhost:5299/` 上重走一遍全部通过；
- 用浏览器的设备模拟切到 375×812：抽屉树、精简表格、长按多选、查看器滑动切换可用；
- 切换暗色：各页面可读，无刺眼的白块；
- 把后端停掉再操作：显示错误和「重试」，不白屏；启动后点「重试」恢复。

- [ ] **Step 6: 提交**

```bash
git add -A
git commit -m "feat(ui): add mobile layout, swipe navigation and dark mode polish"
```
