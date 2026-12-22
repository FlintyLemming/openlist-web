# OpenList Web：新前端设计文档

- 日期：2026-11-28
- 状态：已确认（2026-11-28）
- 仓库：`/Users/flintylemming/Projects/openlist-web`（新建）
- 对接后端：OpenList v4（`/Users/flintylemming/Projects/OpenList`），**不改后端**
- 被替代的前端：OpenList-Frontend（`/Users/flintylemming/Projects/OpenList-Frontend`，下文称"旧前端"）
- 视觉参考：群晖 DSM 7（File Station、Download Station），白色顶栏；视觉基准草图 `docs/superpowers/specs/2026-11-28-mockups/synology.html`。同目录的 `layout.html`（B 版）、`transfer.html`、`preview.html`（A 版）只作页面结构参考，配色已作废

---

## 1. 为什么做

旧前端（SolidJS + hope-ui，约 5.6 万行 TS/TSX）有四个问题：

1. **太大**：媒体库、重型预览（Monaco、Office、mediabunny 软解、libass、libheif、弹幕）、种子工具都堆在一起；构建时还额外打一整份旧浏览器兼容包。
2. **动画太多**：文件列表每一行都有入场动画（淡入 + 缩放），悬停时还会放大 1%。
3. **文件列表效率低**：行距松、信息少，不适合大量文件的整理。
4. **下载管理位置差**：新建下载在文件页工具栏；aria2、qBittorrent 等下载器的配置混在「设置 → 其他」里，和"重置令牌"放在一起；任务在「管理 → 任务」里拆成「下载」「转存」两张表，看不到速度。

目标是做一个替代品：**小、快、密**。整体视觉采用群晖 DSM 风格；文件列表采用群晖 File Station、Windows 10 资源管理器「详细信息」那种上下紧凑的表格；去掉动画；重新设计下载管理。

使用场景：用户自己部署（不给官方提 PR），构建产物交给 OpenList 后端托管。

## 2. 目标、非目标、反目标

### 目标

1. 覆盖日常使用：文件浏览与整理、上传、下载、分享、预览（含视频在线播放）、离线下载与任务管理、完整后台、所有登录方式、初始化向导。
2. 高效：主要操作都能用键盘完成；几千个文件的目录里滚动、选择、排序不卡；常用操作一两步完成。
3. 小：首屏 JS 压缩后（gzip）≤ 80KB，CSS ≤ 20KB；不用组件库、动画库、CSS-in-JS 运行时；不打旧浏览器兼容包。
4. 后端零改动：只用 OpenList 现有的 HTTP 接口和 index.html 占位符约定。

### 非目标（这一版不做）

- 媒体库（影视、音乐、图片、书籍库）、常驻音乐播放条、EPUB 阅读器，以及媒体库后台（刮削、STRM、扫描路径、专辑、App Key）。
- 重型预览：Monaco、Office 文档渲染、软解播放、ASS 特效字幕、HEIC、弹幕、360 视频、压缩包内容浏览、asciinema、ipa/plist、flash、HTML 渲染。（Office 文档与 HTML 渲染已于 2026-12-22 补上，见 §9.2。）
- 转码播放（后端转码接口要求开启媒体库，与本版范围冲突）。
- 种子、秒传相关的全部工具和任务类型（`seed_*`、`torrent/*`）。
- 插件管理（只有 TS 版后端有）。
- 直传上传（HttpDirect）、表单上传、计算哈希后秒传。
- 框选（拖出矩形选择）、拖拽文件到文件夹来移动。
- 旧浏览器：只支持近两年的 Chrome、Edge、Firefox、Safari（构建目标 ES2022）。
- 中英文以外的语言（结构上可以加）。

### 反目标（技术上做出来了也算失败）

- 又长成"大而全"：每加一个依赖都要说得清值不值它的体积。
- 任何位移、缩放、滑入类动画。
- 列表信息密度下降：行变高、卡片化、默认用大图标视图。
- 常用操作藏进好几层菜单。
- 为了新前端去改后端。

## 3. 后端契约（必须遵守）

### 3.1 index.html 占位符

后端启动时读取 `dist/index.html`，用**只替换第一次出现**的字符串替换注入配置（`server/static/static.go`）。新前端的 `index.html` 必须原样包含下面这些字符串：

| 字符串 | 后端替换成 |
|---|---|
| `cdn: undefined` | `cdn: '<资源前缀>'`。没配 CDN 时是去掉末尾斜杠的 base path（根路径部署时为空串） |
| `base_path: undefined` | `base_path: '<站点子路径>'`（根路径部署时为 `/`） |
| `main_color: undefined` | 主题色设置值（新前端不用，见 §6.1） |
| `Loading...` | 站点标题（写在 `<title>` 里） |
| `https://res.oplist.org/logo/logo.svg` | favicon 设置值（写在 `<link rel="icon">` 里） |
| `https://res.oplist.org/logo/logo.png` | logo 设置值第一行（写在 `<link rel="apple-touch-icon">` 里） |
| `<!-- customize head -->` / `<!-- customize body -->` | 自定义 head / body（`/@manage` 开头的路径不注入） |
| `href="/manifest.json"` | 带 base path 的 manifest 地址 |

旧前端的写法可以照抄：

```html
<script>
  window.OPENLIST_CONFIG = { cdn: undefined, base_path: undefined, api: undefined, main_color: undefined }
</script>
```

### 3.2 静态资源和路径

- 后端在 `{base_path}/assets/`、`/images/`、`/static/`、`/streamer/` 下提供 dist 里的同名目录（配了 CDN 时 302 到 CDN）。构建产物的 JS、CSS 放在 `assets/`，另外三个目录建空目录（放 `.keep`）。
- 其余所有路径都回落到 index.html（`NoRoute`），所以前端路由可以随意定义。
- **资源前缀在运行时才知道**（`OPENLIST_CONFIG.cdn`），因此：
  - Vite 用 `base: './'`，这样 JS 里的动态 import 和 CSS 里的 `url()` 都是相对路径，不受影响；
  - 写一个小 Vite 插件，把构建出来的 index.html 里的入口 `<script type="module">`、`<link rel="stylesheet">`、`<link rel="modulepreload">` 删掉，换成一段内联脚本：按 `(OPENLIST_CONFIG.cdn || '') + '/assets/…'` 动态插入这些标签。
- API 地址：`OPENLIST_CONFIG.api` 有值就用它，否则用 `location.origin + base_path`（去掉末尾斜杠）。所有接口都在 `{api}/api/...` 下。

### 3.3 后端会跳转到的前端路由（必须保留）

| 路由 | 来源 | 处理 |
|---|---|---|
| `/@login?token=…` | SSO 登录回调 | 保存 token，跳到 `redirect` 参数或首页 |
| `/@manage?sso_id=…` | SSO 绑定回调 | 个人资料页拿这个凭证调 `/api/me/update` 绑定 |
| `/@s/{id}` | 分享链接（`share_summary_content` 模板里写死） | 分享浏览页 |

### 3.4 接口约定

- 返回统一是 `{ code, message, data }`。HTTP 状态码可能是 200，也可能和 `code` 一致（例如 401、403、500），两种都要按 `code` 处理。
- 鉴权：请求头 `Authorization: <token>`（不带 `Bearer`）。token 存 `localStorage['token']`（与旧前端相同，换前端后不用重新登录）。
- `code === 401`：清掉 token，跳到 `/@login?redirect=<当前地址>`。登录页、初始化页、分享页除外。
- 密码登录走 `/api/auth/login/hash`，密码先做 `sha256(password + '-https://github.com/alist-org/alist')`（十六进制）。
- 用户角色：`0` 普通用户、`1` 访客、`2` 管理员。权限是 `permission` 的位（见 §13.3），管理员拥有全部权限。
- 对象类型 `type`：`0` 未知、`1` 文件夹、`2` 视频、`3` 音频、`4` 文本、`5` 图片（后端按管理员配置的扩展名判断）。
- 下载直链：`{api}/d{用户 base_path}{目录}/{文件名}?sign={obj.sign}`（`sign` 为空就不带）；代理链接把 `/d` 换成 `/p`。路径要逐段 `encodeURIComponent`。分享里的文件用 `/sd/{sid}/{路径}?pwd={提取码}`。打开单个文件时优先用 `/api/fs/get` 返回的 `raw_url`（已按存储的代理设置算好）。

接口速查见附录 A。

## 4. 方案选择

三个方案都用 Vite + TypeScript，不用组件库、不用动画库，CSS 手写（配色和尺寸做成 CSS 变量），只支持近两年的浏览器。区别是界面框架：

| 方案 | 优点 | 代价 |
|---|---|---|
| **A. SolidJS（已选）** | 和旧前端同一个框架，分片上传、WebAuthn、存储表单等和后端打交道的逻辑可以挑着移植；运行时约 7KB；更新只改变化的那几格，大表格选择、每 2 秒的进度刷新开销最小 | 生态比 React 小（本来就不用组件库，影响不大） |
| B. Preact + Signals | React 写法，运行时约 5KB，生态大 | 大表格频繁更新要额外优化；旧代码基本搬不了 |
| C. Svelte 5 | 编译型，产物小，写起来简洁 | 同样和旧代码不同栈，接口层要重写 |

用户选了 A。

## 5. 与用户确认过的决定

1. **范围**：精简核心（文件管理、全屏查看器、传输中心、完整后台、所有登录方式、初始化向导、分享页），**没有媒体库**。视频只在文件查看器里在线播放。
2. **文件页布局**：顶栏放全局入口（文件 / 传输 / 管理）；左侧只放文件夹树，可以收起；右侧是紧凑表格。见草图 `layout.html` 的 B 版。
3. **表格样式**：28px 行高；灰色表头带列间短竖线；悬停行浅蓝底，选中行淡蓝底加蓝色勾选框；群晖式彩色文件图标；大小、类型、日期几列用灰字；列顺序为群晖的「名称 / 大小 / 文件类型 / 修改日期」；底部状态栏。
4. **下载管理**：基于 OpenList 任务接口做传输中心，不直连 aria2；"下载"和"转存"放进同一张表；速度和剩余时间由前端估算；失败原因就地显示。见 `transfer.html`。
5. **下载器配置**（aria2、qBittorrent、Transmission、115、123、PikPak、迅雷、光鸭云盘）放在传输页里，只有管理员可见，从「设置 → 其他」里搬走。
6. **打开文件**：全屏查看器盖在列表上（`preview.html` 的 A 版）。地址栏改成文件路径；左右键切换同目录文件；Esc 回到列表，滚动位置和选中状态不变。
7. **视频播放**：浏览器原生 `<video>`；同目录 `.srt`、`.vtt` 字幕按文件名自动加载，`.ass` 只显示文字；记住播放位置；播放不了时提供外部播放器、复制直链、下载；不做转码。
8. **技术栈**：SolidJS。
9. **语言**：中文、英文；**暗色模式**和**手机访问**都要支持（我提的，用户没有异议）。
10. **视觉风格**：不再参考 DESIGN-figma.md，改为群晖 DSM 7 风格（File Station、Download Station），用**白色顶栏**。页面结构保持第 2、4、6 条不变。见 `synology.html`。

## 6. 视觉规范（群晖风格）

最初参考 DESIGN-figma.md，看过草图后用户改成群晖风格：参照 DSM 7 的 File Station 和 Download Station，配白色顶栏。视觉基准是草图 `2026-11-28-mockups/synology.html`（B 版顶栏）；`layout.html`、`transfer.html`、`preview.html` 只作为页面结构参考，里面的配色已经作废。

### 6.1 设计令牌（CSS 变量）

亮色：

| 变量 | 值 | 用途 |
|---|---|---|
| `--blue` | `#057feb` | 主按钮、选中导航项、勾选框、链接、进度条 |
| `--blue-hover` / `--blue-active` | `#0470d1` / `#0362b8` | 主按钮悬停 / 按下 |
| `--sel` | `#dcebfc` | 选中行、当前树节点、分段控件的选中段 |
| `--sel-text` | `#0b5cad` | 选中的树节点和侧栏项的文字 |
| `--hover` | `#f0f6fd` | 悬停行 |
| `--t1` | `#2b3542` | 正文 |
| `--t2` | `#5e6a78` | 次要文字：大小、类型、日期、按钮图标、表头 |
| `--t3` | `#8d98a5` | 说明文字、计数、分隔符 |
| `--off` | `#b6bfc9` | 禁用的文字和图标 |
| `--line` | `#d5dce4` | 按钮、输入框边框、表头列间的短竖线 |
| `--line2` | `#e6eaef` | 区块分隔线 |
| `--row-line` | `#f1f3f6` | 表格行之间的细线 |
| `--panel` | `#f5f7fa` | 文件夹树、侧栏 |
| `--head` | `#f7f9fb` | 表头、状态栏、对话框按钮区 |
| `--canvas` | `#ffffff` | 内容区底色 |
| `--ok` / `--danger` / `--warn` / `--teal` | `#26a65b` / `#e5484d` / `#f29b16` / `#0f9f9a` | 成功、危险、警告、转存中 |

文件图标颜色（群晖式彩色扁平图标）：

| 类型 | 颜色 |
|---|---|
| 文件夹 | 正面 `#ffc64a`、背面 `#e9a823` |
| 视频 | `#8a63e6` |
| 图片 | `#27ae6b` |
| 音频 | `#f2784b` |
| 压缩包、光盘镜像 | `#c98a2e` |
| PDF | `#e2453c` |
| 文档（Markdown、Office 等） | `#3a86e8` |
| 文本、代码、其他 | `#7d8b99` |
| 存储根目录 | NAS 图标 `#55687c`；名字像网盘的（驱动不是 Local / SMB / FTP / SFTP / WebDAV 这类）用云朵 `#3a9bf0` |

暗色（群晖 DSM 没有暗色，下面是我们自己定的起点，具体值由实现者调）：`--canvas #1c2129`、`--panel #232a33`、`--head #262d37`、`--line #3a4450`、`--line2 #2f3742`、`--row-line #262d36`、`--t1 #e6ebf0`、`--t2 #a7b2bf`、`--t3 #7f8b98`、`--sel #1d3a5c`、`--sel-text #8cc4ff`、`--hover #242f3c`、`--blue #3a9dfa`。文件图标颜色不变。默认跟随系统，用户菜单里可以切换"跟随系统 / 亮 / 暗"。

`main_color` 设置不用：主色固定为群晖蓝。

### 6.2 字体和尺寸

- 只用系统字体，不打包任何字体文件：`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei", Roboto, system-ui, sans-serif`；等宽字体（链接输入框、令牌）`ui-monospace, "SF Mono", Menlo, Consolas, monospace`。
- 字号：正文、表格、工具栏、树、表单 13px；表头、状态栏、说明文字 12px；对话框标题 15px / 600；页面标题 16–18px / 600。数字列用 `font-variant-numeric: tabular-nums`。
- 高度：顶栏 46px；地址行 44px；工具栏 42px；表头、表格行、状态栏 28px；按钮、输入框 28px（对话框里 30px）。行高可在视图菜单里切换"紧凑 24px / 标准 28px / 宽松 36px"，记在本地。
- 圆角：按钮、输入框、分段控件 3px；树节点、菜单 4px；对话框、卡片 6px。
- 阴影：下拉菜单 `0 4px 14px rgba(20,30,45,.14)`；对话框 `0 10px 36px rgba(20,30,45,.32)`，配 `rgba(30,40,50,.45)` 遮罩。

### 6.3 动效规则

- 不用 transform、scale、slide 类动画，悬停只换颜色。
- 唯一允许的持续动效：加载超过 300ms 才出现的小转圈。
- 弹窗、提示允许不超过 120ms 的透明度过渡；`prefers-reduced-motion` 时完全关闭。
- 进度条宽度直接跳变，不加过渡。

### 6.4 群晖式元素怎么用

- **按钮**：次要按钮白底、1px `--line` 边框、图标在文字左边（图标 `--t2`）；主按钮蓝底白字，每个工具栏最多一个（文件页的「上传」、传输页的「新增下载」、对话框的「确定」）；危险操作的确认按钮红底白字；禁用时文字和图标变成 `--off`。
- **工具栏**：图标 + 文字按钮从左排起，按钮组之间用 1px × 18px 的竖线分隔；视图切换等放最右边。
- **分段控件**（视图切换、任务筛选）：整组带边框，段之间有竖线，选中段 `--sel` 底、蓝字。
- **表格**：表头 `--head` 底、12px `--t2`、字重 500，列与列之间有短竖线，排序箭头是蓝色 ▲▼；行之间有 `--row-line` 细线；悬停行 `--hover`，选中行 `--sel`；勾选框选中时蓝底白勾。
- **侧栏和树**：`--panel` 底；选中项 `--sel` 底、`--sel-text` 字、字重 500；数量右对齐，用 `--t3`。
- **传输状态**：彩色文字加小图标——下载中蓝、转存中青绿、等待中 `--t3`、失败红、已完成绿；进度条 8px 高、圆头，颜色跟着状态（下载蓝、转存青绿、完成绿）。
- **数字角标**：蓝色胶囊、白字（顶栏「传输」）。
- **对话框**：46px 标题栏（标题 + 右侧 ×，下边线）→ 内容（左右内边距 18px）→ 按钮区（`--head` 底、上边线，按钮靠右：「取消」在左、蓝色「确定」在右）。
- **提示条（toast）**：深石板灰底（`#2b3542`）白字，左下角出现，可带一个蓝色操作链接（如「查看」）。
- **公告**：文件页顶部的信息条，淡蓝底 `#eaf4fe`、蓝色信息图标、右侧 × 关闭，内容是 Markdown。
- **空状态**：内容区居中的大号灰色线框插图（空文件夹）+ 一句说明 + 按钮。

### 6.5 基础组件（全部手写）

按钮（主、次、危险、纯图标）、输入框、原生 `<select>`（加样式）、开关、复选框、单选、分段控件、对话框、下拉菜单、右键菜单、提示条、进度条、数字角标、信息条、虚拟滚动表格、文件夹树、地址栏、空状态、转圈。悬停提示一律用原生 `title`，不做自定义 tooltip。界面图标是手写的 1.5px 线框 SVG（约 40 个）；文件类型图标是上面那套彩色扁平 SVG（约 10 个），表格里 16px，网格视图里 48px。

## 7. 应用框架

### 7.1 顶栏（46px，白底）

左起：站点 logo（蓝色圆角方块）和标题 → 导航标签（**文件** / **传输** / **管理**；选中项蓝字加 2px 蓝色下划线，其余灰字）→ 右侧：主题按钮、用户菜单（蓝色圆形头像 + 用户名 + ▾）。顶栏下边一条 `--line2` 分隔线。

- 「传输」后面跟一个蓝色数字角标，显示进行中的任务数（后端任务加本机上传）。
- 「管理」只对管理员显示。普通用户的个人资料、我的分享从用户菜单进入。
- 访客：只有「文件」，右上角是「登录」按钮，没有用户菜单。
- 用户菜单：个人资料、我的分享（有分享权限才显示）、语言、主题、退出登录（调 `/api/auth/logout` 后清 token）。

### 7.2 路由（自己写的极简路由）

用 History API 自己实现路由，不用 `@solidjs/router`：文件名里常有 `# ? % 空格` 和中文，自己掌控编解码最稳（旧前端在这上面出过多次 bug）。规则：URL 路径 = base_path + 逐段编码的文件路径，读取时逐段解码。

| 路径 | 页面 | 谁能进 |
|---|---|---|
| `/@login` | 登录（支持 `?token=`、`?redirect=`） | 所有人 |
| `/@init` | 初始化向导 | 仅系统未初始化时 |
| `/@s/{sid}/{路径…}` | 分享浏览 | 所有人（可能要提取码） |
| `/@transfer`、`/@transfer/{分类}` | 传输中心，分类为 `all` / `offline` / `upload` / `copy` / `decompress` | 非访客 |
| `/@transfer/downloaders` | 下载器设置 | 管理员 |
| `/@manage` | 个人资料（支持 `?sso_id=`） | 非访客 |
| `/@manage/shares` | 我的分享 | 有分享权限 |
| `/@manage/storages`、`/new`、`/{id}` | 存储列表、新建、编辑 | 管理员 |
| `/@manage/users` | 用户 | 管理员 |
| `/@manage/metas` | 元信息 | 管理员 |
| `/@manage/settings/{组}` | 设置，组为 `site` / `style` / `preview` / `global` / `sso` / `ldap` / `s3` / `ftp` / `traffic` | 管理员 |
| `/@manage/indexes` | 搜索索引 | 管理员 |
| `/@manage/backup` | 备份与恢复 | 管理员 |
| `/@manage/about` | 关于 | 非访客 |
| 其他任意 `/{路径}` | 文件页：目录显示列表；文件显示其所在目录的列表，再叠一层查看器 | 按用户权限；访客按访客权限 |

文件页查询参数：`?q=` 搜索模式，`?page=` 分页模式下的页码，`?pwd=` 预填目录密码（兼容旧前端的链接）。

### 7.3 启动流程

1. 并行请求 `/api/public/settings`、`/api/public/init_status`；有 token 就同时请求 `/api/me`。
2. `initialized === false` 时跳 `/@init`。`/public/settings` 返回 503 表示存储还没加载完，不当错误处理，照常进入路由。
3. 没有 token：请求 `/api/me`（后端会返回访客用户）。返回 401（访客被禁用）时跳登录页。
4. 有 `announcement` 公告时，在文件页顶部显示淡蓝色信息条（Markdown 渲染，可关闭，按内容哈希记住已关闭）。

## 8. 文件页

### 8.1 布局（自上而下）

1. **地址行**（44px）：后退、前进（浏览器历史，28px 方形描边按钮）→ 地址栏（3px 圆角描边框，路径各段用 › 分隔、可点击，最后一段加粗；点空白处变成可编辑的文本框，输入路径回车跳转，Esc 取消）→ 刷新 → 右侧：**当前目录搜索框**（220px）。返回上一级用 Backspace 或地址栏里的上一段。
2. **工具栏**（42px，下边线）：`[上传 ▾]`（蓝色主按钮：上传文件、上传文件夹）`[新增 ▾]`（新建文件夹、新建文本文件、离线下载到此处…）| 下载 · 重命名 · 复制到 · 移动到 · 删除 · 分享 · 更多 ▾（解压、批量重命名、复制直链、删除空文件夹、详细信息）……最右边是视图切换（列表 / 网格）。按钮都是图标加文字。没有权限的按钮不显示；没选中文件时针对选中项的按钮置灰。窗口变窄时，放不下的按钮依次收进"更多"。
3. **主体**：左边文件夹树（默认 220px，可拖动调宽，可收起，状态记在本地）；右边是表格或网格。
4. **状态栏**（28px）：`N 个项目` · `已选 M 项，共 X`（选中项里有文件夹时显示"含 K 个文件夹"，因为文件夹大小未知）· 右侧：当前存储的可用空间和用量条（只有接口返回 `mount_details` 时才显示，后端默认隐藏这个信息）· 分页模式下的翻页器。

### 8.2 文件夹树

- 根节点是用户根目录 `/`，子节点按需用 `/api/fs/dirs` 加载（只返回子目录）。
- 当前目录在树里高亮（淡蓝底、蓝字），并自动展开到它；已展开的节点记在本地。
- 单击节点就跳转；节点右键菜单和文件夹的右键菜单一样。
- 用户根目录下的第一级条目用存储图标（列表接口不标记挂载点，按位置判断即可；NAS 还是云朵见 §6.1，管理员可从存储列表拿到驱动名，其他人一律用 NAS 图标）；其余文件夹用黄色文件夹图标。

### 8.3 表格

- 列（群晖的顺序）：勾选框（宽 32px，只在悬停、已选中或触屏时显示）· 名称 · 大小（右对齐，文件夹留空）· 文件类型 · 修改日期。在列头右键可以打开或关闭「创建日期」列。
- 列宽可拖动调整，记在本地。点列头排序（再点一次反向，第三次恢复后端原顺序）。默认按名称升序、文件夹在前，用 `Intl.Collator(locale, { numeric: true })` 做自然排序。排序方式全局记住，不按目录分别记。
- **虚拟滚动**：固定行高，只渲染可见行加上下各 10 行缓冲。滚动容器里，表格前面放目录说明（header），后面放 readme。
- 日期格式 `YYYY-MM-DD HH:mm`（本地时间）；大小用 1024 进制，GB 以上保留两位小数；类型列显示"MKV 视频"、"JPG 图片"、"文件夹"、"Markdown"这样的文字（大写扩展名加类型名，映射表放在 i18n 里）。
- 名称单元格是真实的 `<a href>`，方便中键或"在新标签页打开"；左键的默认跳转会被拦截。
- 分页设置 `pagination_type`：`all` 一次取全部（`per_page: 0`）；`pagination` 显示翻页器，页大小取 `default_page_size`；`load_more` 在表格末尾放"加载更多"按钮；`auto_load_more` 滚到底部自动加载。
- 网格视图：固定尺寸的方块（缩略图或大图标 + 文件名），按行虚拟滚动。有 `obj.thumb` 时显示缩略图，否则显示图标。键盘和选择规则与表格相同。

### 8.4 选择和键盘（参照资源管理器）

| 操作 | 效果 |
|---|---|
| 单击 | 只选中这一行（同时设为光标行和范围起点） |
| Ctrl/⌘ + 单击 | 切换这一行的选中状态 |
| Shift + 单击 | 从起点到这一行范围选择 |
| 点勾选框 | 切换选中，不影响其他行 |
| 双击 / Enter | 打开（文件夹进入；文件打开查看器） |
| 点空白处 | 清空选择 |
| ↑ ↓ / Home End / PageUp PageDown | 移动光标行，选择跟随 |
| Shift + 方向键 | 扩展选择 |
| Ctrl/⌘ + ↑ ↓ | 只移动光标，不改选择；Space 切换光标行 |
| Ctrl/⌘ + A | 全选 |
| Esc | 清空选择 |
| Backspace / Alt + ↑ | 上一级 |
| Delete | 删除（弹确认） |
| F2 | 重命名 |
| Ctrl/⌘ + C / X，再到另一个目录 Ctrl/⌘ + V | 复制 / 移动到当前目录（弹一个小确认框：同名时跳过还是覆盖，Enter 确认） |
| 直接打字 | 跳到以输入内容开头的下一个文件（500ms 内连续输入算同一个词） |
| 右键 | 点在未选中的行上时先只选中它，再弹出右键菜单 |

触屏：点一下就打开；长按进入多选模式（勾选框常显）；长按菜单改成底部操作面板。

### 8.5 右键菜单

- **文件**：打开、在新标签页打开、下载、复制直链、重命名、复制到…、移动到…、剪切、复制、删除、分享、解压（仅压缩包）、详细信息。
- **文件夹**：打开、在新标签页打开、打包下载、复制路径、重命名、复制到…、移动到…、剪切、复制、删除、分享、详细信息。
- **空白处**：新建文件夹、新建文本文件、上传文件、上传文件夹、离线下载到此处…、粘贴、刷新、全选、视图（列表 / 网格、行高）。

菜单项按权限过滤，右侧显示快捷键。

### 8.6 目录密码、隐藏文件、说明文档

- `/api/fs/list` 返回 403、message 为 `password is incorrect or you have no permission` 时，在内容区显示密码输入框；输对后把密码按路径记在 `sessionStorage`，之后访问这个路径及其子路径的请求都带上它。
- 元信息里的隐藏规则由后端按用户权限处理。另外，公开设置 `hide_files` 每行是一个 `/正则/标志` 形式的表达式，前端要把"当前目录 + 文件名"能匹配上的条目从列表里隐藏（和旧前端 `useUtil().isHide` 一致；这只是界面隐藏，不是权限控制）。
- 空状态：空目录在内容区居中显示灰色空文件夹插图和"这个文件夹是空的"，有写权限时附「上传」「新建文件夹」按钮。列根目录时后端报 `please add a storage` 或 `storage not found`：管理员看到"还没有添加存储"和「添加存储」按钮，其他人看到"暂无可访问的存储"。
- 目录说明：接口返回的 `header` 渲染在列表上方；接口返回的 `readme`，或者（设置 `readme_autorender` 为 true 时）目录里的 `readme.md` / `README.md`，渲染在列表下方，可以折叠，折叠状态记在本地。Markdown 用 `marked` + `DOMPurify`，按需加载。

### 8.7 搜索

- 地址行右侧的搜索框**默认只过滤当前目录**：边输入边在已加载的列表里按名称过滤，不发请求。
- 公开设置 `search_index` 不是 `none` 时，搜索框下面多一项「在 {当前目录} 及子文件夹中搜索」：回车或点它会进入搜索模式（地址变成 `?q=关键词`），调用 `/api/fs/search`（`parent` 为当前目录，每页 100 条），结果用同样的表格展示，多一列「位置」。双击结果：文件夹就进入；文件就打开它所在目录并开启查看器。

### 8.8 文件操作对话框

所有对话框都是 Enter 确认、Esc 取消；完成后刷新受影响的目录（内存缓存失效）。

| 操作 | 接口 | 对话框内容 |
|---|---|---|
| 新建文件夹 | `POST /api/fs/mkdir {path}` | 名称输入，校验非法字符 |
| 新建文本文件 | `PUT /api/fs/put`，空内容，请求头 `File-Path`、`Overwrite:false` | 名称输入；建好后直接用查看器的编辑模式打开 |
| 重命名 | `POST /api/fs/rename {path, name, overwrite:false}` | 预填原名，默认选中不含扩展名的部分 |
| 批量重命名 | `POST /api/fs/batch_rename {src_dir, rename_objects:[{src_name,new_name}]}` | 三种模式：查找替换（可勾选"正则"）、加前缀或后缀、按序号命名（模板如 `S01E{n:2}`）。新名字在前端算好，执行前先看"原名 → 新名"预览表，有重名的行标红并禁止执行 |
| 复制到 / 移动到 | `POST /api/fs/copy`、`/api/fs/move {src_dir, dst_dir, names, overwrite, skip_existing, merge}` | 目录选择器（和文件夹树同一个组件）+「同名时：跳过 / 覆盖 / 合并文件夹（仅复制）」。跨存储操作会生成任务，提示条带「查看」链接，点了进传输页 |
| 删除 | `POST /api/fs/remove {dir, names}` | 列出要删除的数量和前几个名字；确认按钮用危险色 |
| 删除空文件夹 | `POST /api/fs/remove_empty_directory {src_dir}` | 确认 |
| 解压 | `POST /api/fs/archive/decompress {src_dir, dst_dir, name:[...], archive_pass, inner_path:'/', cache_full:true, put_into_new_dir, overwrite}` | 目标目录（默认当前）、压缩包密码、"解压到同名新文件夹"、"覆盖同名" |
| 分享 | `POST /api/share/create`（字段见 §11.2） | 文件、有效期（不限 / 1 天 / 7 天 / 30 天 / 自定义）、提取码（可一键随机生成）、最大访问次数、备注；有自定义 ID 权限时可以改 ID。建好后显示链接和提取码，一键复制纯文本（不用 `share_summary_content` 模板，那需要 handlebars） |
| 详细信息 | `POST /api/fs/get` | 名称、路径、大小、修改和创建时间、类型、存储驱动（`provider`）、哈希（`hash_info`）、直链（可复制） |
| 复制直链 | — | 多选时每行一个链接 |
| 打包下载 | 前端递归 `/api/fs/list` | 见 §8.10 |

### 8.9 上传

- 入口：工具栏「上传 ▾」、右键菜单、把文件或文件夹**拖进文件页**（显示整页的放置提示层）。文件夹上传保留相对路径（拖放时用 `webkitGetAsEntry` 递归，按钮选择时用 `webkitdirectory`）。
- 选项（上传菜单底部的勾选项，记在本地）：覆盖同名文件、作为后台任务上传（请求头 `As-Task: true`，后端把它变成上传任务，出现在传输页）。
- 上传方式自动选择，用户不用管：
  - 设置 `multipart_enabled` 为 true，且文件大于 `multipart_chunk_size` MB 时，用**分片协议**（`/api/fs/multipart/init|chunk|complete|status`）：支持断点续传、限流重试；`init` 返回 `data: null` 时退回流式上传。逻辑**照搬**旧前端 `src/pages/home/uploads/multipart.ts`（同时 3 个分片在传、遇到 429/409 退避重试、`failed_retriable` 时先单独补传第 0 片、`complete` 断开后轮询 `status`）。
  - 其余情况用流式上传：`PUT /api/fs/put`，请求头 `File-Path`（encodeURIComponent 后的完整路径）、`As-Task`、`Content-Type`、`Last-Modified`、`Password`（目录密码）、`Overwrite`。
  - 上传要显示进度，所以用 `XMLHttpRequest`，不用 fetch。
- 并发：同时传 2 个文件。
- **上传面板**：上传开始后，右下角出现可折叠的小面板。标题行显示"上传中 3/10 · 12.4 MB/s"；每个文件一行，有进度、速度、状态（排队、上传中、后端处理中、完成、失败）、重试、取消；有"清除已完成"。传输页「上传」分类下也有同一份"本机上传"列表。
- 有上传在进行时离开页面（刷新、关闭）要弹浏览器确认；在应用内切换页面不会中断上传。

### 8.10 下载

- 单个文件：用直链跳转下载（`<a download>`）。
- 多选，或选中了文件夹：**打包下载**。前端递归列出所有文件，边下载边写成 zip（只打包不压缩，自己写一个约 150 行的 zip 流写入器，支持 zip64）。浏览器支持 File System Access API（Chrome、Edge 桌面版）时，用 `showSaveFilePicker` 流式写盘；不支持时退回"逐个下载"（先提示文件数量），另外提供「复制全部直链」。设置 `package_download` 为 false 时隐藏打包下载。

### 8.11 目录缓存

内存里保留最近 20 个目录的列表结果：回到这些目录时先显示缓存，同时在后台重新请求，结果不同就替换。文件操作后，相关目录的缓存立即作废。切换目录时取消还没返回的旧请求（AbortController）。

## 9. 全屏查看器

### 9.1 行为

- 打开文件时，往历史记录里推入文件路径，列表保持渲染，查看器盖在上面（`position: fixed`，铺满窗口）。
- 直接访问文件地址时：先 `/api/fs/get` 判断是文件，再加载它的父目录列表，然后打开查看器。在应用内打开时，已经知道是文件，直接 `fs/get` 拿 `raw_url`。
- 关闭（Esc 或 × 按钮）：上一条历史就是这个目录时 `history.back()`，否则替换成目录地址。回到列表后滚动位置和选择不变，光标行停在刚才看的文件上。
- ← / → 切换到同目录上一个、下一个**文件**（跳过文件夹，按当前排序），地址同步替换（`replaceState`）。
- 顶栏（深色 `#11161c`，48px）：左侧文件名和 `序号 / 总数`；右侧操作按钮（半透明白底的小按钮：复制链接、下载、按类型出现的额外按钮、更多），最右边是关闭 ×（群晖把关闭放在右上角）。底部一行显示大小、类型、修改时间。
- 图片和视频用深色背景（`rgba(15,20,26,.92)`）；文本、Markdown、PDF 用白色内容面板（暗色模式下为深色）。左右两侧是圆形的上一个 / 下一个按钮。

### 9.2 各类型

| 类型 | 判断 | 显示 |
|---|---|---|
| 图片 | `type === 5` | `<img>` 适应窗口；滚轮、`+`、`-` 缩放，双击在 1:1 和适应窗口之间切换，放大后可拖动；`R` 旋转 90° |
| 视频 | `type === 2` | 原生 `<video controls>`，`src` 用 `raw_url`，按设置 `video_autoplay` 决定是否自动播放；字幕、续播、外部播放器见 §9.3 |
| 音频 | `type === 3` | 原生 `<audio controls>` 居中，配文件名和封面（设置 `audio_cover`）；`audio_autoplay`；勾选"自动播放下一首"时，播完自动切到同目录下一个音频 |
| Markdown | 扩展名 `md`、`markdown` | 渲染视图（marked + DOMPurify）；有写权限时可切换到编辑 |
| 文本 | `type === 4`，或扩展名在内置的代码和文本列表里 | 等宽字体的 `<textarea>`；编码先按 UTF-8 严格解码，失败自动改用 GB18030，也可以手动选（UTF-8、GB18030、Big5、Shift_JIS、UTF-16LE）；有写权限时可编辑，Ctrl/⌘+S 保存（`PUT /api/fs/put`，`Overwrite: true`）。超过 2MB 的文件先提示，确认后再加载 |
| PDF | 扩展名 `pdf` | `<iframe src={raw_url}>`，用浏览器自带的 PDF 阅读器 |
| 自定义预览 | 设置 `iframe_previews`（JSON：扩展名 → { 名称: URL 模板 }） | 顶栏多一个"用 … 预览"下拉，选中后用 iframe 打开；URL 模板变量 `$url`、`$e_url`、`$b_url`、`$durl` 等，替换逻辑照旧前端的 `convertURL` |
| 其他 | — | "无法预览"面板：图标、大小、下载、复制链接，有自定义预览就一并列出 |

`.html` 文件原定按文本显示，不渲染；2026-12-22 起（issue #7）默认在沙箱 iframe 里渲染，可切换到源码。DOCX、XLSX、XLSM、XLS、PPTX 也从这时起在浏览器内解析显示（解析库按需加载），`iframe_previews` 里的在线服务仍可在顶栏选择；PDF 在 `/p` 被拒绝时先直接读取存储直链。

### 9.3 视频细节

- **字幕**：`/api/fs/get` 返回的 `related` 里，与视频同名前缀的 `.srt`、`.vtt`、`.ass`、`.ssa`。拉取文本后在浏览器里转成 WebVTT（srt 改时间格式；ass 去掉样式标签只留文字），挂成 `<track>`。有多个时，在顶栏"字幕"下拉里选，默认选第一个文件名里带 `chs`、`sc`、`zh`、`简` 的。
- **续播**：每 5 秒把播放位置写进 `localStorage`（键是路径，最多记 200 条，按时间淘汰）；再次打开时，位置在 10 秒以上、95% 以下就跳过去，左下角提示"已从 12:03 继续"，可以点"从头播放"。
- **播放不了**（`error.code === MEDIA_ERR_SRC_NOT_SUPPORTED` 或 `MEDIA_ERR_DECODE`）：换成"浏览器无法播放这个格式"面板，按当前系统过滤显示外部播放器（IINA、PotPlayer、VLC、MPV、nPlayer、Infuse、Fig Player、OmniPlayer 等，清单和 URL 模板照搬旧前端 `src/utils/players.ts`）、复制直链、下载。
- 顶栏常驻「用其他播放器打开」下拉（同一份清单），视频能播也可以用。

## 10. 传输中心

### 10.1 页面结构（见 `synology.html` 的传输页）

- 左栏「任务」：全部、离线下载、上传、复制 / 移动、解压，后面的数字是进行中的数量。
- 左栏「下载器」（仅管理员）：每个下载器一行，带状态点（绿色实心 = 已就绪，空心 = 未就绪）和版本或"未配置"，最下面一项是「下载器设置」。
- 主区工具栏（Download Station 式）：蓝色主按钮「新增下载」| 重试 · 取消 · 删除（勾选任务后才可用）· 清除已完成 ▾（菜单里另有"重试全部失败"和"清除全部已结束（含失败）"）……最右边是筛选分段控件（全部 / 进行中 / 失败 / 已完成，带数量）。
- 表格列：勾选框、名称（前面是文件类型图标；转存组前面多一个展开箭头）、状态（彩色文字加小图标）、进度（8px 进度条 + 百分比，转存组显示 `5/12`）、速度、剩余时间、大小（`已传 / 总量`）、保存到。管理员多一列「创建者」。
- 失败的行：进度位置显示错误信息（悬停看全文），右侧是「重试」「复制链接」「删除」。已完成的行文字变灰，「保存到」可点击，打开那个目录。
- 状态栏：进行中数量、总速度、"每 2 秒自动刷新"。

### 10.2 任务类型和接口

| 分类 | 后端任务类型 |
|---|---|
| 离线下载 | `offline_download`、`offline_download_transfer` |
| 上传 | `upload`，外加本机上传队列（前端内存里的） |
| 复制 / 移动 | `copy`、`move` |
| 解压 | `decompress`、`decompress_upload` |

接口（都在 `/api/task/{type}/` 下）：`GET undone`、`GET done`、`POST cancel?tid=`、`POST delete?tid=`、`POST retry?tid=`、`POST cancel_some`、`POST delete_some`、`POST retry_some`（请求体是 tid 数组）、`POST clear_done`、`POST clear_succeeded`、`POST retry_failed`。

任务字段：`id`、`name`、`creator`、`creator_role`、`state`、`status`、`progress`（0–100）、`start_time`、`end_time`、`total_bytes`、`error`。

`state` 取值：0 Pending、1 Running、2 Succeeded、3 Canceling、4 Canceled、5 Errored、6 Failing、7 Failed、8 WaitingRetry、9 BeforeRetry。

- 进行中：0、1、3、8、9
- 失败：5、6、7
- 已完成：2、4（已取消单独显示"已取消"标签）

### 10.3 下载和转存合进一张表

后端把"下载"和"转存"建成两个独立任务，下载任务的名字里没有临时目录 ID，所以**没法可靠地把它们合成一行**。做法：

- 两种任务放在同一张表里，用状态标签区分（下载中、转存中……）。
- 用正则从任务名解析字段（解析失败就显示原始名字，不报错）：
  - 下载：`download {url} to ({dst})`
  - 转存：`transfer [{srcMp}]({srcPath}) to [{dstMp}]({dstPath})`，或 `upload [{srcPath}]({url}) to [{dstMp}]({dstPath})`
  - 复制、移动：`{copy|move} [{srcMp}]({srcPath}) to [{dstMp}]({dstPath})`
  - 解压：`decompress [{srcMp}]({srcPath})[{inner}] to [{dstMp}]({dstPath}) with password <{pwd}>`（密码不显示）
  - 上传：`upload {name} to [{mp}]({dst})`
- **转存分组**：转存任务的 `srcPath` 里含临时目录 UUID（`…/{工具}/{uuid}/…` 或 `{临时目录}/{uuid}/…`）。同一个 UUID 的转存任务合成一组，组名取 UUID 后面的第一级名字（通常是种子的根目录名），显示"N 个文件"和"已完成数 / 总数"，可以展开看每个文件。
- 下载任务显示的名字：磁力链接取 `dn` 参数，HTTP 链接取 URL 最后一段（解码后），取不到就显示整个链接。

### 10.4 速度和剩余时间

每个任务记住上一次的 `(progress, total_bytes, 时间)`：

- 速度 = Δ(progress / 100 × total_bytes) / Δ时间，用指数平滑（α = 0.3）；
- 剩余时间 = 剩余字节 / 速度；
- `total_bytes` 为 0、或速度 ≤ 0 时都显示"—"；
- 转存组的速度是组内各任务之和。

### 10.5 轮询

- 在传输页：每 2 秒请求当前分类涉及的各类型 `undone`；`done` 列表在进入页面、切换筛选、手动刷新、以及有任务从进行中消失时才请求。
- 不在传输页：顶栏角标每 10 秒请求一次各类型的 `undone`，只用来计数。
- 浏览器标签页隐藏时（`visibilitychange`）暂停轮询。
- 访客不请求（后端拒绝访客访问任务接口）。

### 10.6 新增下载对话框（见 `synology.html`）

标题「新增下载任务」，底部按钮区为「取消」「确定」。入口：传输页「新增下载」、文件页「新增 ▾ → 离线下载到此处…」、空白处右键菜单。从文件页打开时，"保存到"默认是当前目录；从传输页打开时，默认是上次用的目录。

- **链接**：多行文本框，每行一个，自动去掉空行。输入时立刻识别并显示"识别到 N 个：磁力 x · HTTP y · ed2k z…"。可以拖入 `.torrent` 文件：前端解析 bencode，用 `crypto.subtle` 算 info 的 SHA-1，转成磁力链接追加进去（不引入依赖）。
- **保存到**：显示当前路径 +「浏览…」（目录选择器）。
- **下载器**：单选按钮，选项来自 `GET /api/public/offline_download_tools?path={保存到}`（后端只返回已就绪、且能写入这个位置的工具）。保存位置一变就重新请求。默认选上次用的（记在本地）。有 ed2k 链接时提示"只有迅雷系工具支持 ed2k"。
- **临时文件**：下拉选项为"转存成功后删除"（默认）、"转存失败时删除"、"从不删除"、"总是删除"；工具为 `SimpleHttp` 时多一个"边下边传（不落临时文件）"（`upload_download_stream`）。下方一行说明："下载会先存到临时目录，转存到保存位置后再按这里的规则清理。"
- 提交：`POST /api/fs/add_offline_download {path, urls, tool, delete_policy}`。成功后关闭对话框，提示"已添加 N 个下载 · 查看"。

### 10.7 下载器设置（`/@transfer/downloaders`，仅管理员）

- 每个工具一张卡片：名称、状态（已就绪 / 未就绪，依据 `GET /api/public/offline_download_tools` 不带 path 的返回结果）、配置项、「测试并保存」按钮。
- 当前值从 `GET /api/admin/setting/list?group=5` 读取（OFFLINE_DOWNLOAD 组）。
- 保存走各工具专用的接口（会顺带重新初始化工具），返回的 message 或 data（比如 aria2 版本号）用提示条显示：

| 工具 | 接口 | 请求体 |
|---|---|---|
| aria2 | `POST /api/admin/setting/set_aria2` | `{uri, secret}` |
| qBittorrent | `set_qbit` | `{url, seedtime}` |
| Transmission | `set_transmission` | `{uri, seedtime}` |
| 115 | `set_115` | `{temp_dir}` |
| 115 Open | `set_115_open` | `{temp_dir}` |
| 123 云盘 | `set_123_pan` | `{temp_dir}` |
| 123 Open | `set_123_open` | `{temp_dir, callback_url}` |
| PikPak | `set_pikpak` | `{temp_dir}` |
| 迅雷 / 迅雷 X / 迅雷浏览器 | `set_thunder` / `set_thunderx` / `set_thunder_browser` | `{temp_dir}` |
| 光鸭云盘 | `set_guangyapan` | `{temp_dir}` |

- 临时目录字段用目录选择器选。aria2 卡片上写一句说明："Docker 镜像的 `-aria2` 和 `aio` 标签自带 aria2，地址填 `http://localhost:6800/jsonrpc`。"

## 11. 分享

### 11.1 分享浏览页（`/@s/{sid}/…`）

- 简化的顶栏：站点标题、分享名称；没登录时显示「登录」按钮。
- 列表：`POST /api/fs/list`，`path` 为 `/@s/{sid}/{子路径}`，`password` 为提取码。需要提取码时（后端返回对应错误）显示输入框；输对后记在 `sessionStorage`。
- 没有文件夹树；地址栏只显示分享内部的路径。工具栏只有下载、打包下载、复制直链。直链格式为 `/sd/{sid}/{路径}?pwd=`。
- 查看器：公开设置 `share_preview` 为 true 时可用；否则双击文件直接下载。
- 显示分享的 `header`、`readme`（Markdown）。

### 11.2 我的分享（`/@manage/shares`）

- 表格列：链接（ID）、文件（第一个文件名加"等 N 个"）、有效期、提取码、访问次数 / 上限、状态、备注；管理员多一列「创建者」。
- 行操作：复制链接、编辑、启用或停用（`/api/share/enable`、`/api/share/disable`）、删除（`/api/share/delete`）。
- 编辑对话框字段（`/api/share/update`）：`files`（路径列表，可增删）、`expires`、`pwd`、`max_accessed`、`disabled`、`remark`、`readme`、`header`、排序（`order_by`、`order_direction`、`extract_folder`）、`new_id`（有自定义 ID 权限时）。
- 列表接口：`GET /api/share/list`。

## 12. 登录和初始化

### 12.1 登录页（`/@login`）

浅灰蓝底（`#eef2f6`）的页面，正中一张白色卡片（宽 360px、圆角 8px、对话框阴影），里面依次是：站点 logo 和标题、用户名、密码（输入框高 36px）、2FA 验证码（只在后端返回 402 后出现并自动聚焦）、"记住用户名"（**只记用户名，不记密码**，与旧前端不同）、通栏蓝色主按钮「登录」，以及下面这些可选入口：

- **LDAP**：设置 `ldap_login_enabled` 为 true 时，出现「使用 LDAP 登录」开关，提示语取 `ldap_login_tips`，走 `POST /api/auth/login/ldap`（明文密码）。
- **SSO**：`sso_login_enabled` 为 true 时显示按钮，图标按 `sso_login_platform` 选。点击后打开 `{api}/api/auth/sso?method=sso_get_token`：兼容模式（`sso_compatibility_mode`）下整页跳转，否则用弹窗。监听 `message` 事件时**校验 `event.origin`** 等于 API 的 origin 再接受 token。页面加载时如果带 `?token=`，直接保存并跳转。
- **Passkey**：`webauthn_login_enabled` 为 true 时显示「用通行密钥登录」，并尝试条件式自动填充（conditional mediation）。流程：`GET /api/authn/webauthn_begin_login?username=` → `navigator.credentials.get` → `POST /api/authn/webauthn_finish_login?username=`（请求头 `session`，请求体是 `credential.toJSON()`）。参照旧前端 `src/pages/login/index.tsx`。
- 访客可用时（无 token 时 `/api/me` 返回未禁用的访客），显示「以访客身份浏览」链接。
- 登录成功：保存 token，跳到 `redirect` 参数或首页。错误码 429 显示"尝试次数过多，请稍后再试"。

### 12.2 初始化向导（`/@init`）

同样的白色卡片：站点标题、管理员用户名、密码、确认密码 → `POST /api/public/init/setup {username, password, site_title}` → 成功后自动登录（用刚才的账号密码调用登录接口）进入首页。已经初始化过时跳到首页。

## 13. 管理（`/@manage/*`）

布局：顶栏（「管理」选中）+ 左侧菜单 + 内容区。表单类页面内容区最大宽度 880px；表格类页面铺满。左侧菜单：

- 个人资料（所有非访客）
- 我的分享（有分享权限）
- ——以下仅管理员——
- 存储
- 用户
- 元信息
- 设置：站点、样式、预览、全局、单点登录、LDAP、S3、FTP / SFTP、流量与并发
- 搜索索引
- 备份与恢复
- 关于

### 13.1 个人资料

- 用户名、修改密码 → `POST /api/me/update`（`{username, password}`，密码留空表示不改）。
- 两步验证：`POST /api/auth/2fa/generate` 返回二维码和密钥 → 用户输入验证码 → `POST /api/auth/2fa/verify {code, secret}`。
- 通行密钥：列表（`GET /api/authn/getcredentials`）、添加（`webauthn_begin_registration` → `navigator.credentials.create` → `webauthn_finish_registration`）、删除（`POST /api/authn/delete_authn`）。参照旧前端 `src/pages/manage/users/Webauthnitems.tsx`。
- SSH 公钥（给 SFTP 用）：`GET /api/me/sshkey/list`、`POST /api/me/sshkey/add {title, key}`、`POST /api/me/sshkey/delete {id}`。
- SSO 绑定：SSO 启用时显示「绑定 SSO 账号」，打开 `{api}/api/auth/sso?method=get_sso_id`；回到 `/@manage?sso_id=…` 时调用 `/api/me/update` 带上 `sso_id` 完成绑定，然后去掉地址里的参数。已绑定时显示「解绑」。参照旧前端 `src/pages/manage/users/Profile.tsx`。

### 13.2 存储

- 列表（`GET /api/admin/storage/list`，一次取全部）。列：挂载路径、驱动、状态（`work` 显示绿点"正常"，其他显示错误文字，悬停看全文）、排序号、备注、修改时间。行操作：编辑、启用或停用（`/enable`、`/disable?id=`）、删除。顶部按钮：「添加存储」「重新加载全部」（`POST load_all`）。
- 新建和编辑页：
  1. 选驱动：可搜索的列表，数据来自 `GET /api/admin/driver/names`；
  2. 选定后用 `GET /api/admin/driver/info?driver=` 拿表单定义（`common` 和 `additional` 两组 `Item{name,type,default,options,required,help}`）；`config.alert` 有值时在表单顶部显示提示框；
  3. 按 `type` 渲染：`string` 输入框、`number` 数字框、`bool` 开关、`select` 下拉（`options` 用逗号分隔）、`text` 多行文本；必填项标星号；`help` 显示在字段下方；
  4. `additional` 的值序列化成 JSON，存进 `addition` 字段；编辑时反过来解析；
  5. 提交 `POST /api/admin/storage/create` 或 `update`；后端返回存储状态，不是 `work` 时在页面顶部显示错误，但保持在编辑页。
- 字段显示名：从旧前端 `src/lang/en/drivers.json` 移植英文名，没有的就把 `snake_case` 转成"Snake case"。**这一版中英文界面都用这份英文名**，不翻译驱动字段。

### 13.3 用户

- 列表 `GET /api/admin/user/list`。列：用户名、角色、基础路径、权限摘要（例如"写入 · 重命名 · 分享 · WebDAV"）、状态（启用 / 停用）、2FA。
- 新建和编辑对话框：用户名、密码（编辑时留空表示不改）、基础路径（目录选择器）、角色、停用、允许 LDAP，以及按组排列的权限勾选框。权限位：

| 位 | 含义 | 分组 |
|---|---|---|
| 0 | 查看隐藏文件 | 浏览 |
| 1 | 无需密码访问 | 浏览 |
| 2 | 添加离线下载 | 下载与分享 |
| 3 | 新建和上传 | 写入 |
| 4 | 重命名 | 写入 |
| 5 | 移动 | 写入 |
| 6 | 复制 | 写入 |
| 7 | 删除 | 写入 |
| 8 | WebDAV 读取 | WebDAV |
| 9 | WebDAV 管理 | WebDAV |
| 10 | FTP / SFTP 读取 | FTP |
| 11 | FTP / SFTP 管理 | FTP |
| 12 | 读取压缩包 | 压缩包 |
| 13 | 解压 | 压缩包 |
| 14 | 分享 | 下载与分享 |
| 15 | 自定义分享 ID | 下载与分享 |

- 行操作：编辑、删除（`/delete?id=`）、取消 2FA（`/cancel_2fa?id=`）、清除缓存（`/del_cache?username=`）、查看 SSH 公钥（`/sshkey/list?uid=`，可删除）。
- 访客用户也能编辑（基础路径、权限、停用）。管理员用户不能删除。

### 13.4 元信息

- 列表 `GET /api/admin/meta/list`。列：路径、密码（有 / 无）、写入、隐藏规则、说明文档、读写用户。
- 编辑对话框：路径（目录选择器）、密码 + "应用到子目录"、允许写入 + 子目录、隐藏（多行正则）+ 子目录、readme（Markdown）+ 子目录、header + 子目录、可读用户和可写用户（用户多选）+ 子目录。接口：`/api/admin/meta/create|update|delete`。

### 13.5 设置

- 每组一页：`GET /api/admin/setting/list?group={n}`，组号：站点 1、样式 2、预览 3、全局 4、单点登录 7、LDAP 8、S3 9、FTP 10、流量 11。
- 每个设置项按 `type` 渲染（同 §13.2）；`flag === 2`（只读）显示为不可编辑；`flag === 3`（已弃用）不显示。
- 显示名和说明：从旧前端 `src/lang/en/settings.json` 移植英文名，**中文由我们自己写**；接口返回的 `help` 作为补充说明。
- 页面底部固定一条：「保存更改」（没改动时禁用，提交 `POST /api/admin/setting/save`，请求体是改动过的项的数组）和「恢复默认」（用 `GET /api/admin/setting/default?group=` 的值填进表单，需要再点保存才生效）。
- 「全局」页额外有一张「API 令牌」卡片：显示 `token`（组 0 里的单项，默认遮挡，可显示、可复制）和「重置令牌」（`POST /api/admin/setting/reset_token`，先确认）。
- 「S3」页：`s3_buckets` 是 JSON 数组（`[{name, path}]`），渲染成可增删的两列表格，路径用目录选择器。
- 设置组 OFFLINE_DOWNLOAD（5）不在这里，而在传输页的下载器设置里；INDEX（6）在搜索索引页；MEDIA（12）、TRANSCODE（13）不显示。

### 13.6 搜索索引

上半部分是 INDEX 组（6）的设置表单；下半部分是操作区：

- 「构建索引」：可填路径列表和最大深度，`POST /api/admin/index/build {paths, max_depth}`；
- 「更新索引」：`/update`；「停止」：`/stop`；「清空」：`/clear`，要确认。
- 进度：`GET /api/admin/index/progress`，正在构建时每 2 秒轮询一次，显示已索引数量、是否完成、上次完成时间、错误。

### 13.7 备份与恢复

照搬旧前端 `src/pages/manage/backup-restore.tsx` 的 JSON 格式，保证新旧前端的备份可以互相恢复：

- 导出：勾选设置、用户、存储、元信息，生成 JSON 文件下载。
- 恢复：选择文件，预览各部分的条数，勾选要恢复的部分，逐条调用对应的创建或保存接口，最后汇总成功和失败数量（失败的列出原因）。

### 13.8 关于

后端版本（公开设置 `version`）、前端版本（构建时注入）、项目链接。

## 14. 国际化

- 自己写一个约 60 行的 `t(key, params)`；字典是 TS 对象，中文和英文分文件，按需动态加载（只下载当前语言）。
- 默认语言：`navigator.language` 以 `zh` 开头就用中文，否则英文；用户菜单里可切换，记在本地。
- 词条范围：界面文字、错误提示、文件类型名、设置项显示名（中英）、驱动字段显示名（只有英文，见 §13.2）。
- 后端返回的错误 `message` 原样显示（后端没有多语言）。

## 15. 手机和窄屏（< 768px）

- 顶栏：logo + 导航图标 + 用户头像；「传输」角标保留。
- 文件页：文件夹树改成从左侧滑出的抽屉（汉堡按钮打开；这里的"滑出"是瞬间出现，不做动画）；地址栏只显示最后两段，点开可编辑；表格只保留勾选框、名称、大小；工具栏只留「上传」「新建」和一个「⋯」，其余放进底部操作面板。
- 查看器：全屏；左右滑动切换文件（手写触摸处理，阈值 60px）。
- 管理页：左侧菜单变成页面顶部的下拉选择。

## 16. 工程实现

### 16.1 依赖

运行时只用：`solid-js`、`marked`（按需加载）、`dompurify`（按需加载）。其余全部自己写：路由、HTTP 客户端（fetch，上传用 XHR）、虚拟滚动、图标、zip 写入、bencode 解析、srt 和 ass 转 VTT、i18n、提示条、对话框。

开发依赖：`vite`、`vite-plugin-solid`、`typescript`、`vitest`、`jsdom`；需要时再加 `@playwright/test`。包管理用 npm（本机没有 pnpm）。

### 16.2 目录结构（建议）

```
openlist-web/
  index.html                 # 含 §3.1 占位符
  vite.config.ts             # base './'、dev 代理、动态资源前缀插件
  src/
    main.tsx  app.tsx
    api/       http.ts fs.ts auth.ts task.ts share.ts admin.ts types.ts
    lib/       router.ts path.ts format.ts sort.ts storage.ts url.ts players.ts
               subtitle.ts bencode.ts zip.ts speed.ts task-name.ts magnet.ts encoding.ts
    state/     session.ts settings.ts files.ts selection.ts clipboard.ts uploads.ts tasks.ts theme.ts
    ui/        Button Dialog Menu ContextMenu Toast Input Select Switch Checkbox
               Segmented Progress Chip Banner VirtualList Tree FolderPicker Icon Spinner EmptyState
    shell/     TopBar UserMenu Announcement
    pages/
      files/     FilePage Tree AddressBar Toolbar FileTable FileGrid StatusBar FileMenu dialogs/ upload/
      viewer/    Viewer ImageView VideoView AudioView TextView MarkdownView PdfView IframeView Unsupported
      transfer/  TransferPage TaskTable NewDownloadDialog Downloaders
      share/     SharePage
      login/     LoginPage InitPage
      manage/    ManageLayout Profile MyShares Storages StorageEdit Users Metas Settings Indexes Backup About
    i18n/      index.ts zh-CN.ts en.ts settings.zh-CN.ts settings.en.ts drivers.en.ts filetypes.ts
    styles/    tokens.css base.css components.css
  tests/       *.test.ts（Vitest）
  docs/superpowers/specs/
```

`pages/manage` 整体、`viewer` 里每种类型各自懒加载（`lazy()`）。首屏只包含框架、文件页和公共组件。

### 16.3 开发和构建

- `npm run dev`：Vite 开发服务器，把 `/api`、`/d`、`/p`、`/sd`、`/ad`、`/ae`、`/ap` 代理到 `OPENLIST_BACKEND`（默认 `http://localhost:5244`）。
- `npm run build`：输出 `dist/`（`index.html`、`assets/`，以及空的 `images/`、`static/`、`streamer/`）。构建结束时打印 JS、CSS 的 gzip 体积；首屏超出 §2 的预算就让构建失败。
- 接入 OpenList，二选一：
  1. 在 OpenList 的 `data/config.json` 里设置 `"dist_dir": "/Users/flintylemming/Projects/openlist-web/dist"`，重启后端；
  2. 把 `dist/` 的内容复制到 `OpenList/public/dist/`，再编译 Go 程序（嵌入二进制）。
- README 写清这两种接入方式。

### 16.4 测试和验证

- **单元测试（Vitest）**：覆盖纯逻辑——路径编解码、URL 生成（直链、分享链接、外部播放器模板）、排序、大小和日期格式化、任务名解析和转存分组、速度估算、srt/ass 转 VTT、bencode 解析和磁力链接生成、zip 写入（生成的文件能被解压）、编码探测、批量重命名的规则计算、选择模型（单击、Ctrl、Shift、键盘）。
- **对接真实后端验证**：本机用 Go 1.26 启动 OpenList（独立的 data 目录，挂一个指向临时目录的本地存储，`dist_dir` 指向本项目的 `dist`），在浏览器里逐项走一遍：初始化、登录、浏览、各种文件操作、上传（小文件、大于分片阈值的文件、文件夹）、查看器（图片、视频、字幕、文本编辑保存、PDF）、分享和分享页、离线下载（HTTP 工具，无需 aria2）、传输页、各管理页面、手机宽度。
- 可选：用 Playwright 写一组冒烟测试跑同样的流程。

## 17. 我替你定的（请过目）

1. 路由自己写，不用 `@solidjs/router`（为了掌控文件名编码）。
2. 搜索框放在地址行右侧，默认只过滤当前目录，开启索引后才能全盘搜索（草图里它在顶栏）。
3. 排序方式全局记住，不按目录分别记。
4. 登录页、初始化页用浅灰蓝底加白色卡片；公告用淡蓝信息条；空状态用灰色线框插图；提示条用深石板灰底。
5. 暗色模式的配色是自己定的（群晖 DSM 没有暗色）。
6. 不用 `main_color` 设置；也不用 `share_summary_content` 模板，分享只复制"链接 + 提取码"纯文本。
7. 打包下载只在 Chrome、Edge 桌面版流式写盘，其他浏览器退回逐个下载。
8. 上传方式自动选择（分片优先，不支持就流式），界面上不让选；同时传 2 个文件。
9. 登录页只记用户名，不记密码（旧前端会把密码明文存进 localStorage）。
10. 新增了复制粘贴（Ctrl/⌘ + C、X、V）跨目录复制和移动、打字跳转、列宽调整、行高三档、网格视图。
11. 文本预览用普通文本框，不做语法高亮；GBK 文件自动识别。
12. 驱动字段的显示名这一版只有英文。
13. 访客、普通用户看不到「管理」导航；他们的个人资料、我的分享从用户菜单进入。
14. 项目用 MIT 许可证；从旧前端移植的代码（分片上传、外部播放器清单、备份格式、设置和驱动的英文名）在 README 里注明出处（旧前端同为 MIT）。

## 18. 留给实现者

- 组件的具体 API 和内部模块划分。
- 图标的具体画法（风格是 1.5px 线框、16px 网格）。
- 暗色模式下各色块的具体深色值。
- 中文文案的措辞细节。
- 虚拟滚动、zip 写入、bencode、srt 转换的具体实现。
- 哪些交互值得写 Playwright 冒烟测试。

## 19. 风险

- **PDF 内嵌**：有的存储返回 `Content-Disposition: attachment`，iframe 会变成下载。遇到时提示"该存储不支持在线预览 PDF"，并提供下载按钮。
- **视频格式**：能不能播完全取决于浏览器和硬件（MKV、HEVC 尤其如此），播不了就走外部播放器。
- **任务名格式**是后端内部实现，后端改了格式时分组和字段解析会退化成显示原始名字，但不会出错。
- **速度是估算的**，任务进度更新得粗（比如 aria2 每 3 秒才同步一次）时会跳动。
- **设置项中文名**要手写约 120 条，工作量不小。

---

## 附录 A：接口速查（全部以 `{api}/api` 开头）

| 功能 | 方法与路径 | 主要参数 |
|---|---|---|
| 公开设置 | `GET /public/settings` | — |
| 初始化状态、初始化 | `GET /public/init_status`、`POST /public/init/setup` | `{username, password, site_title}` |
| 离线下载工具 | `GET /public/offline_download_tools` | `?path=` |
| 登录 | `POST /auth/login/hash`、`/auth/login/ldap` | `{username, password, otp_code}` |
| 当前用户 | `GET /me`、`POST /me/update` | — |
| 退出 | `GET /auth/logout` | — |
| 2FA | `POST /auth/2fa/generate`、`/auth/2fa/verify` | `{code, secret}` |
| SSO | `GET /auth/sso?method=sso_get_token` 或 `get_sso_id` | — |
| WebAuthn | `GET /authn/webauthn_begin_login`、`POST /authn/webauthn_finish_login`、`GET /authn/webauthn_begin_registration`、`POST /authn/webauthn_finish_registration`、`GET /authn/getcredentials`、`POST /authn/delete_authn` | 见 §12.1、§13.1 |
| SSH 公钥 | `GET /me/sshkey/list`、`POST /me/sshkey/add`、`/me/sshkey/delete` | — |
| 列目录 | `POST /fs/list` | `{path, password, page, per_page, refresh}` |
| 文件信息 | `POST /fs/get` | `{path, password}` → 另含 `raw_url`、`related`、`provider` |
| 子目录 | `POST /fs/dirs` | `{path, password, force_root}` |
| 搜索 | `POST /fs/search` | `{parent, keywords, scope, page, per_page, password}` |
| 新建文件夹 | `POST /fs/mkdir` | `{path}` |
| 重命名 | `POST /fs/rename`、`/fs/batch_rename` | 见 §8.8 |
| 复制、移动 | `POST /fs/copy`、`/fs/move` | `{src_dir, dst_dir, names, overwrite, skip_existing, merge}` |
| 删除 | `POST /fs/remove`、`/fs/remove_empty_directory` | `{dir, names}`、`{src_dir}` |
| 上传 | `PUT /fs/put`；`POST /fs/multipart/init`、`PUT /fs/multipart/chunk`、`POST /fs/multipart/complete`、`GET /fs/multipart/status`、`POST /fs/multipart/abort` | 请求头见 §8.9 |
| 解压 | `POST /fs/archive/decompress` | 见 §8.8 |
| 离线下载 | `POST /fs/add_offline_download` | `{path, urls, tool, delete_policy}` |
| 任务 | `/task/{type}/…` | 见 §10.2 |
| 分享 | `GET /share/list`、`GET /share/get?id=`、`POST /share/create|update|delete|enable|disable` | 见 §11.2 |
| 设置 | `GET /admin/setting/list?group=`、`POST /admin/setting/save`、`GET /admin/setting/default?group=`、`POST /admin/setting/reset_token`、`POST /admin/setting/set_*` | 见 §13.5、§10.7 |
| 存储 | `GET /admin/storage/list`、`GET /admin/storage/get?id=`、`POST /admin/storage/create|update|delete|enable|disable|load_all` | — |
| 驱动 | `GET /admin/driver/names`、`GET /admin/driver/info?driver=` | — |
| 用户 | `GET /admin/user/list`、`GET /admin/user/get?id=`、`POST /admin/user/create|update|delete|cancel_2fa|del_cache`、`GET /admin/user/sshkey/list`、`POST /admin/user/sshkey/delete` | — |
| 元信息 | `GET /admin/meta/list`、`GET /admin/meta/get?id=`、`POST /admin/meta/create|update|delete` | — |
| 索引 | `POST /admin/index/build|update|stop|clear`、`GET /admin/index/progress` | `{paths, max_depth}` |

不确定的细节（查询参数还是请求体、分页参数）以 OpenList 后端 `server/router.go` 和 `server/handles/*.go` 为准，旧前端的对应页面可以作为参考实现。
