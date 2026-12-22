# openlist-web

[![OpenList 生态文档收录](https://img.shields.io/badge/OpenList-%E7%94%9F%E6%80%81%E6%96%87%E6%A1%A3%E6%94%B6%E5%BD%95-2563eb)](https://doc.oplist.org/ecosystem)
[![GitHub Release](https://img.shields.io/github/v/release/FlintyLemming/openlist-web)](https://github.com/FlintyLemming/openlist-web/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-2ea44f)](LICENSE)

为 [OpenList](https://github.com/OpenListTeam/OpenList) 打造的全新轻量前端，采用 **SolidJS + Vite + TypeScript** 构建，提供桌面网盘级的清爽交互与完整管理体验，同时保持与原版后端的完全兼容（零后端改动、开箱即用）。

> 仅包含 4 个运行时依赖（`solid-js`、`marked`、`dompurify`、`hls.js`） · 首屏 CSS gzip 体积严格控制在 **≤ 20 KB** · 支持浅色 / 深色主题与中英双语 · MIT 开源

> [!NOTE]
> 本项目已作为第三方开源项目收录于 [OpenList 官方文档 · 生态项目](https://doc.oplist.org/ecosystem)。本项目为独立维护的纯前端开源实现，所有 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases) 预构建产物均由 [GitHub Actions](.github/workflows/release.yml) 从公开源码自动编译，并附带 `SHA256SUMS.txt` 校验文件，支持自行核验或从源码构建。

## 界面预览

### 文件列表与目录树（浅色模式）

左侧可折叠多存储目录树，搭配面包屑导航、目录内搜索、文件操作工具栏、表头三态全选/反选勾选框（支持页面级 `Ctrl/⌘+A` 快捷键）、目录 `README.md` 自动渲染与底部存储容量状态栏。

![文件列表与目录树](docs/screenshots/files-list.png)

### 网格缩略图（深色模式）

支持浅色 / 深色 / 跟随系统主题（内置首屏防闪白脚本）以及列表 / 网格视图一键切换；网格顶部集成全选/反选选择栏（同步支持 `Ctrl/⌘+A` 与已选计数），适合照片库与设计素材直观浏览。

![深色模式网格视图](docs/screenshots/files-grid-dark.png)

### 全屏沉浸预览

内置图片、视频（支持字幕与第三方播放器唤起）、音频、PDF、Office（DOCX / XLSX / XLS / PPTX）、网页、Markdown 与纯文本/代码预览；顶部集成直链复制、下载、缩放与旋转工具栏，支持快捷键及左右翻页。

![全屏文件预览](docs/screenshots/file-viewer.png)

### 压缩包在线预览

支持 ZIP / RAR / 7z / TAR / ISO 等 25+ 种 OpenList 后端归档格式在线浏览：内置可折叠压缩包注释、面包屑层级导航、目录内筛选与排序、加密压缩包密码校验，以及包内单文件嵌套预览、直链下载与定向解压，同时支持在公开分享页中直接预览压缩包内容。

![压缩包在线预览](docs/screenshots/archive-viewer.png)

### 传输与任务中心

集中管理离线下载、上传、复制/移动与解压任务，实时展示进度条、传输速率、剩余时间与总速度，支持失败任务一键重试及 `aria2` / `qBittorrent` / `Transmission` 下载器状态查看。

![传输与任务中心](docs/screenshots/transfer-tasks.png)

### 管理后台

完整覆盖存储挂载、用户权限、元信息、站点与安全设置（样式 / 预览 / 单点登录 / LDAP / S3 / FTP & SFTP / 流量与并发）、搜索索引、备份恢复及个人安全（Passkey / 2FA / SSH Key）。

| 存储管理 | 站点设置 |
| :---: | :---: |
| ![存储管理](docs/screenshots/manage-storages.png) | ![站点设置](docs/screenshots/manage-settings.png) |

### 公开分享与登录

公开分享页支持列表 / 网格双视图切换、表头三态勾选框与网格顶部全选/反选选择栏（支持 `Ctrl/⌘+A`）、文件与压缩包在线预览、打包下载及说明文档展示。

| 公开分享页（全选、目录/压缩包预览与说明文档） | 登录页（密码 / Passkey / SSO / 访客浏览） |
| :---: | :---: |
| ![公开分享页](docs/screenshots/share.png) | ![登录页](docs/screenshots/login.png) |

### 移动端适配

针对手机等窄屏设备提供完整的响应式布局与触控体验：顶部紧凑图标导航、抽屉式目录树、自适应三列缩略图网格与精简任务进度视图。

| 文件列表（浅色） | 网格缩略图（深色） | 传输与任务中心 |
| :---: | :---: | :---: |
| ![移动端文件列表](docs/screenshots/mobile-files-list.png) | ![移动端深色网格视图](docs/screenshots/mobile-files-grid-dark.png) | ![移动端传输任务中心](docs/screenshots/mobile-transfer.png) |

## 核心特性

- **全新文件管理体验**：左侧目录树 + 列表/网格双视图、虚拟列表、多选批量操作、全选/反选快捷操作（表头三态勾选框、网格顶部选择栏与页面级 `Ctrl/⌘+A`）及键盘导航，同时适配桌面端与移动端触控操作。
- **开箱即用的多格式预览**：支持图片、视频、音频、PDF、Office 文档（在浏览器内解析，内网也能用）、HTML（沙箱内渲染，可切换源码）、Markdown、代码/纯文本与压缩包在线浏览与定向解压（支持包内单文件嵌套预览与加密压缩包密码校验），支持相邻文件快速切换。
- **完整的任务与后台功能**：内置传输任务中心、独立公开分享页以及覆盖全量原版接口的管理后台。
- **零改动兼容原版后端**：构建产物严格保留原版 OpenList `index.html` 的 9 项后端占位符、动态 CDN 资源加载器与目录结构，直接替换即可运行。
- **极致轻量与可验证体积**：构建流程通过 `build/check-dist.mjs` 自动校验占位符契约与首屏体积预算（CSS ≤ 20 KB gzip）。

## 与原版 OpenList 搭配使用

`openlist-web` 作为纯前端替换方案，**无需修改原版 OpenList 后端代码**。已经部署好 OpenList 的话，推荐用一键部署脚本直接切换（无需安装 Node.js，也无需编译）；如需内嵌进 Go 二进制或二次开发，再从源码构建 `dist/`。

### 方式一：一键部署脚本（推荐，适用于已部署好的 OpenList）

前提：已经用官方一键脚本、二进制或 Docker 部署好 OpenList，并且至少启动过一次（会生成 `config.json`）。在 OpenWrt 路由器上用 `opkg` / `apk` 安装的 OpenList 请看下面的 [OpenWrt](#openwrtopenlist-openwrt--immortalwrt-软件包) 小节。在运行 OpenList 的服务器上执行：

```bash
curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | sudo bash
```

> 已经是 root 用户的话可以去掉 `sudo`。

脚本会先询问 OpenList 的部署目录，然后自动完成：

1. 从 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases) 下载最新的 `openlist-web-dist.tar.gz`，并用 `SHA256SUMS.txt` 校验；
2. 把前端文件放到 OpenList 数据目录下的 `openlist-web/`（如 `/opt/openlist/data/openlist-web`）；
3. 备份 `config.json`（备份为 `config.json.bak.<时间>`），把其中的 `"dist_dir"` 指向这个目录；
4. 识别运行这个 OpenList 的 Docker 容器或 systemd 服务并重启，然后检查它是否正常运行。

部署目录这样填写（脚本会尽量自动检测并给出默认值，直接回车即可）：

| 部署方式 | 填写 | 示例 |
| --- | --- | --- |
| 官方一键脚本 / 二进制 | OpenList 程序所在目录（里面有 `data/config.json`） | `/opt/openlist` |
| Docker / Docker Compose | 挂载到容器 `/opt/openlist/data` 的宿主机目录 | `/etc/openlist` |

Docker 部署不需要新增挂载：前端文件放在已经挂载进容器的数据目录里，脚本会根据容器的挂载关系把**容器内路径**写进 `dist_dir`。执行前脚本会列出将要做的操作并请你确认，例如：

```text
[openlist-web] OpenList 数据目录: /etc/openlist
[openlist-web] 配置文件: /etc/openlist/config.json
[openlist-web] 运行方式: Docker 容器 openlist（数据目录在容器内为 /opt/openlist/data）

即将执行:
  1. 下载 openlist-web 并校验 SHA256: https://github.com/FlintyLemming/openlist-web/releases/latest/download/openlist-web-dist.tar.gz
  2. 把前端文件放到 /etc/openlist/openlist-web
  3. 备份 config.json，把 "dist_dir" 从 "" 改为 "/opt/openlist/data/openlist-web"
  4. 重启 OpenList: docker restart openlist

是否继续？ [Y/n]:
```

如果没有检测到对应的容器或服务（例如用 `nohup`、`screen` 手动启动的 OpenList），脚本会照常放置文件、修改配置，最后提示你手动重启。

#### 更新、切回原版与其他用法

- **更新到新版本**：重新运行同一条命令即可。
- **切回原版内置前端**：加上 `--revert`，脚本会备份并清空 `"dist_dir"`，然后重启 OpenList（前端文件保留在原处，可以手动删除）：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | sudo bash -s -- --revert
  ```
- **非交互执行**：用 `--dir` 指定部署目录，`--yes` 跳过确认，适合自动化：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | sudo bash -s -- --dir /opt/openlist --yes
  ```
- **GitHub 下载加速**：加上 `--mirror https://你的加速域名/`。如果脚本本身也下载不了，可以给脚本地址加上同样的前缀（使用 `sudo` 时 `GITHUB_PROXY` 环境变量默认不会传进去，建议直接用 `--mirror`）：
  ```bash
  curl -fsSL https://你的加速域名/https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | sudo bash -s -- --mirror https://你的加速域名/
  ```
- **其他选项**：`--version v0.1.0` 安装指定版本，`--container <名称>` / `--service <服务名>` 手动指定要重启的容器或服务，`--no-restart` 只部署不重启，`--dry-run` 只检测、不做任何修改。完整说明见 `--help`。

#### OpenWrt（OpenList-OpenWRT / ImmortalWrt 软件包）

用 OpenWrt 软件包运行的 OpenList（[OpenList-OpenWRT](https://github.com/OpenListTeam/OpenList-OpenWRT) 或 ImmortalWrt 自带的 `openlist`、`luci-app-openlist`，用 `opkg` / `apk` 安装）要用单独的脚本，原因有两个：

- OpenWrt 默认没有 `bash` 和 `sudo`，`curl` 也不一定装了，上面的命令跑不起来；
- `/etc/init.d/openlist` 每次启动 OpenList 时都会根据 UCI 配置（`/etc/config/openlist`）重新生成数据目录下的 `config.json`，而且不会从 UCI 读取 `"dist_dir"`（OpenList-OpenWRT 总是把它写成空值）。所以直接改 `config.json` 的话，下次重启就会被改回去；`/etc/config/openlist` 和 LuCI 里也没有 `dist_dir` 这一项可以改。这些软件包的前端是编译进 `openlist` 程序里的，磁盘上也没有可以直接替换的前端文件。

在路由器的 SSH 终端（root）执行：

```bash
sh -c "$(wget -qO- https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy-openwrt.sh)"
```

脚本会自动完成：

1. 下载 `openlist-web-dist.tar.gz` 并校验 SHA256，放到 OpenList 数据目录下的 `openlist-web/`（默认是 `/etc/openlist/openlist-web`）；
2. 修改 `/etc/init.d/openlist`，让它读取 UCI 选项 `dist_dir`（新增的几行带有 `# openlist-web` 标记，原文件备份为 `<数据目录>/openlist.init.orig`；已经支持的话跳过）。如果之后前端目录不见了（被删除，或者放在还没挂载的 U 盘上），OpenList 会自动退回内置前端，而不是启动失败；
3. 在 UCI 中设置 `dist_dir` 并重启 OpenList，再从 OpenList 日志确认它已经在使用 openlist-web。

之后也可以在 LuCI 的 OpenList 日志里看到 `Using custom dist directory: /etc/openlist/openlist-web`，说明正在使用 openlist-web。

需要注意：

- **升级 openlist 软件包后**：用 `opkg` 升级（OpenWrt 24.10 及更早）会覆盖 `/etc/init.d/openlist`，界面回到原版；用 `apk` 升级（OpenWrt 25.12 起）会保留改过的启动脚本，把新版放在 `/etc/init.d/openlist.apk-new`。两种情况都重新运行上面的命令即可，脚本会改用新版启动脚本，前端文件和 UCI 设置都还在。系统升级（sysupgrade）保留配置时也一样，重新装好 openlist 后再运行一次。
- 如果 OpenList 的 UCI 配置里设置了 CDN，OpenList 会把 `/assets/` 等请求转到 CDN 上，openlist-web 的页面会加载不出来，所以脚本会先停下来，并给出清空 CDN 的命令。
- OpenList-OpenWRT 默认把网站图标、Logo 设为 `/assets/logo.svg`，这个文件只有内置前端里有。脚本会把它（以及 `logo.png`、`polyfill.min.js`）从正在运行的 OpenList 复制到 openlist-web 里，更新时自动保留。
- 下载加速、切回原版等选项和上面一样，写在 `_` 后面：
  ```bash
  sh -c "$(wget -qO- https://你的加速域名/https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy-openwrt.sh)" _ --mirror https://你的加速域名/
  ```
  ```bash
  sh -c "$(wget -qO- https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy-openwrt.sh)" _ --revert
  ```
- 在 OpenWrt 上运行通用的 `deploy.sh`（例如 `wget -qO- .../deploy.sh | sh`）时，它检测到这个软件包会自动改用 `deploy-openwrt.sh`。在 OpenWrt 上用 Docker 运行的 OpenList 仍然用通用的 `deploy.sh`，需要先装好 bash（`opkg install bash` 或 `apk add bash`）；如果同时还装着 openlist 软件包，要加上 `--container <容器名>`，否则会被当成软件包处理。

#### 手动部署（备选）

不想用脚本时，也可以手动完成同样的步骤：

1. 从 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases) 下载 `openlist-web-dist.tar.gz` 或 `openlist-web-dist.zip`（可用 `SHA256SUMS.txt` 校验），解压到 OpenList 数据目录下的 `openlist-web/` 中（压缩包根目录直接包含 `index.html`、`assets/`、`images/`、`static/`、`streamer/` 与 `VERSION`）；
2. 编辑数据目录中的 `config.json`，把 `"dist_dir"` 设为该目录的绝对路径。Docker 部署要填**容器内路径**，如 `/opt/openlist/data/openlist-web`；
3. 重启 OpenList（或容器）。切回原版时把 `"dist_dir"` 改回 `""` 再重启即可。

OpenWrt 软件包不能用第 2 步（`config.json` 每次启动都会被重新生成），要改成通过 UCI 设置，并先让 `/etc/init.d/openlist` 认识 `dist_dir` 这个选项。下面是 OpenList-OpenWRT 软件包的做法（ImmortalWrt 的启动脚本格式不同，建议直接用上面的脚本），以默认数据目录 `/etc/openlist` 为例：

```bash
mkdir -p /etc/openlist/openlist-web
tar -xzf openlist-web-dist.tar.gz -C /etc/openlist/openlist-web
# 软件包默认的网站图标、Logo 指向 /assets/ 下的这几个文件，趁内置前端还在运行时复制过来（端口不是 5244 的话改成你的端口）
for f in logo.svg logo.png polyfill.min.js; do wget -qO /etc/openlist/openlist-web/assets/$f http://127.0.0.1:5244/assets/$f; done
# 让 /etc/init.d/openlist 读取 UCI 选项 dist_dir。升级 openlist 软件包后要重新执行这两行；
# 如果有 /etc/init.d/openlist.apk-new（apk 升级留下的新版），先执行 mv -f /etc/init.d/openlist.apk-new /etc/init.d/openlist
sed -i '/config_get data_dir \$1 data_dir/a\	config_get dist_dir $1 dist_dir ""' /etc/init.d/openlist
sed -i 's/json_add_string "dist_dir" ""/json_add_string "dist_dir" "$dist_dir"/' /etc/init.d/openlist
uci set openlist.@openlist[0].dist_dir='/etc/openlist/openlist-web'
uci commit openlist
/etc/init.d/openlist restart
```

切回原版时执行 `uci delete openlist.@openlist[0].dist_dir && uci commit openlist && /etc/init.d/openlist restart`。手动修改的启动脚本没有上面脚本加的保护：设置了 `dist_dir` 却删掉了 `openlist-web` 目录的话，OpenList 会启动失败，这时执行切回原版的命令即可。

---

### 前置步骤：构建前端产物（仅方式二或自定义源码构建需要）

> 使用**方式一**的用户可直接跳过本节，从 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases) 拉取预构建产物即可；仅在使用**方式二（嵌入 Go 二进制编译）**或需要修改源码自定义构建时，才需安装 Node.js 与 pnpm 执行以下步骤：

```bash
git clone https://github.com/FlintyLemming/openlist-web.git
cd openlist-web
corepack enable        # 首次使用：启用 package.json 中锁定的 pnpm 版本（Node 25+ 已移除 corepack，可直接 npm i -g pnpm 或按官方脚本安装）
pnpm install
pnpm run build
```

构建完成后会在项目根目录生成 `dist/` 目录（包含 `index.html`、`assets/` 以及后端依赖的 `images/`、`static/`、`streamer/` 目录），并自动完成后端契约与体积校验。

---

### 方式二：嵌入原版源码一起编译（单二进制部署）

如果你希望自行编译单文件 OpenList 二进制并将新前端直接内嵌其中：

1. 先按上方前置步骤在本仓库执行 `pnpm run build` 生成 `dist/`。
2. 清空原版仓库中的 `OpenList/public/dist/`，将本仓库 `dist/` 下的全部文件复制进去。
3. 按原版 OpenList 文档重新执行 Go 编译（静态资源会被直接打包进可执行文件）。

---

### 方式三：本地开发代理模式（直连现有 OpenList 调试）

如果想先体验或二次开发，又不想修改线上 OpenList 配置，可以直接通过开发代理连接现有的 OpenList 实例：

```bash
OPENLIST_BACKEND=http://你的OpenList地址:5244 pnpm run dev
```

Vite 开发服务器默认代理至 `http://localhost:5299`，会自动将 `/api`、`/d`、`/p`、`/sd`、`/ad`、`/ae`、`/ap`、`/sad` 请求转发到目标 OpenList 后端。

## 更新日志与版本发布

各版本的分类更新说明与预构建静态产物均发布在 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases)，每个版本包含：

- 按功能新增、问题修复、性能优化等维度整理的中文更新日志
- `openlist-web-dist.tar.gz` 与 `openlist-web-dist.zip` 预构建产物包
- `SHA256SUMS.txt` 完整性校验文件

## 本地开发与构建

```bash
pnpm install       # 安装依赖（首次使用先执行 corepack enable；Node 25+ 无 corepack，可 npm i -g pnpm 或按官方脚本安装）
pnpm run dev       # 启动 Vite 开发服务器（支持 OPENLIST_BACKEND 指定后端地址）
pnpm run build     # 生产构建并运行 build/check-dist.mjs 校验契约与首屏体积
pnpm test          # 运行 Vitest 单元测试（TZ=UTC）
pnpm run typecheck # TypeScript 类型检查
```

### 本地联调后端脚本

如果你在本地同级目录检出了原版 OpenList 源码（默认路径 `../OpenList`，可通过 `OPENLIST_SRC` 指定），可以使用内置脚本在 `5299` 端口快速拉起一个独立测试实例（数据位于 `.dev-backend/`，自动将 `dist_dir` 指向本项目的 `dist/`）：

```bash
pnpm run build                             # 首次启动前先构建 dist/
scripts/dev-backend.sh start [--rebuild]   # 启动测试后端（默认 admin / admin，并挂载 /本地存储）
scripts/dev-backend.sh status              # 查看运行状态
scripts/dev-backend.sh stop                # 停止服务
scripts/dev-backend.sh reset               # 停止并清空测试数据与存储目录
```

如需测试初始化引导页，可设置 `INIT_WIZARD=1` 启动。

## 致谢与协议

- 本项目参考了 [OpenList](https://github.com/OpenListTeam/OpenList) 及其官方前端（MIT 协议）的后端接口约定、播放器列表与交互行为，向原项目及贡献者致谢。
- 开源协议：[MIT](LICENSE)
