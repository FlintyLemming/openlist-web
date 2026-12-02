# openlist-web

为 [OpenList](https://github.com/OpenListTeam/OpenList) 打造的全新轻量前端，采用 **SolidJS + Vite + TypeScript** 构建，提供桌面网盘级的清爽交互与完整管理体验，同时保持与原版后端的完全兼容（零后端改动、开箱即用）。

> 仅包含 3 个运行时依赖（`solid-js`、`marked`、`dompurify`） · 首屏 gzip 体积严格控制在 **JS ≤ 80 KB / CSS ≤ 20 KB** · 支持浅色 / 深色主题与中英双语 · MIT 开源

## 界面预览

### 文件列表与目录树（浅色模式）

左侧可折叠多存储目录树，搭配面包屑导航、目录内搜索、文件操作工具栏、目录 `README.md` 自动渲染与底部存储容量状态栏。

![文件列表与目录树](docs/screenshots/files-list.png)

### 网格缩略图（深色模式）

支持浅色 / 深色 / 跟随系统主题（内置首屏防闪白脚本）以及列表 / 网格视图一键切换，适合照片库与设计素材直观浏览。

![深色模式网格视图](docs/screenshots/files-grid-dark.png)

### 全屏沉浸预览

内置图片、视频（支持字幕与第三方播放器唤起）、音频、PDF、Markdown 与纯文本/代码预览；顶部集成直链复制、下载、缩放与旋转工具栏，支持快捷键及左右翻页。

![全屏文件预览](docs/screenshots/file-viewer.png)

### 传输与任务中心

集中管理离线下载、上传、复制/移动与解压任务，实时展示进度条、传输速率、剩余时间与总速度，支持失败任务一键重试及 `aria2` / `qBittorrent` / `Transmission` 下载器状态查看。

![传输与任务中心](docs/screenshots/transfer-tasks.png)

### 管理后台

完整覆盖存储挂载、用户权限、元信息、站点与安全设置（样式 / 预览 / 单点登录 / LDAP / S3 / FTP & SFTP / 流量与并发）、搜索索引、备份恢复及个人安全（Passkey / 2FA / SSH Key）。

| 存储管理 | 站点设置 |
| :---: | :---: |
| ![存储管理](docs/screenshots/manage-storages.png) | ![站点设置](docs/screenshots/manage-settings.png) |

### 公开分享与登录

| 公开分享页（目录预览与说明文档） | 登录页（密码 / Passkey / SSO / 访客浏览） |
| :---: | :---: |
| ![公开分享页](docs/screenshots/share.png) | ![登录页](docs/screenshots/login.png) |

### 移动端适配

针对手机等窄屏设备提供完整的响应式布局与触控体验：顶部紧凑图标导航、抽屉式目录树、自适应三列缩略图网格与精简任务进度视图。

| 文件列表（浅色） | 网格缩略图（深色） | 传输与任务中心 |
| :---: | :---: | :---: |
| ![移动端文件列表](docs/screenshots/mobile-files-list.png) | ![移动端深色网格视图](docs/screenshots/mobile-files-grid-dark.png) | ![移动端传输任务中心](docs/screenshots/mobile-transfer.png) |

## 核心特性

- **全新文件管理体验**：左侧目录树 + 列表/网格双视图、虚拟列表、多选批量操作、键盘导航，同时适配桌面端与移动端触控操作。
- **开箱即用的多格式预览**：支持图片、视频、音频、PDF、Markdown 与代码/纯文本在线预览，支持相邻文件快速切换。
- **完整的任务与后台功能**：内置传输任务中心、独立公开分享页以及覆盖全量原版接口的管理后台。
- **零改动兼容原版后端**：构建产物严格保留原版 OpenList `index.html` 的 9 项后端占位符、动态 CDN 资源加载器与目录结构，直接替换即可运行。
- **极致轻量与可验证体积**：构建流程通过 `build/check-dist.mjs` 自动校验占位符契约与首屏体积预算（JS ≤ 80 KB gzip、CSS ≤ 20 KB gzip）。

## 与原版 OpenList 搭配使用

`openlist-web` 作为纯前端替换方案，**无需修改原版 OpenList 后端代码**。推荐直接通过 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases) 拉取预构建产物配合 `dist_dir` 外部替换（无需安装 Node.js 或编译）；如需内嵌进 Go 二进制或二次开发，再从源码构建 `dist/`。

### 方式一：通过 `dist_dir` 外部替换（推荐，无需 Node.js / 无需编译）

适用于官方预编译二进制以及 Docker 部署，无需改动或重编原版 OpenList 程序，也不需要在服务器上安装 Node.js。推荐使用部署脚本 [`scripts/deploy.sh`](scripts/deploy.sh) 直接从 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases) 下载 `openlist-web-dist.tar.gz`，自动校验 `SHA256SUMS.txt` 并安全覆盖目标目录（支持 `curl | bash` 远程执行，也可在克隆仓库后本地运行 `./scripts/deploy.sh`）。

#### 1. 基础用法（下载最新版本并解压到指定目录）

```bash
curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | bash -s -- --dir /opt/openlist/openlist-web-dist
```

随后打开 OpenList 数据目录下的 `data/config.json`，将 `"dist_dir"` 指向该**绝对路径**并重启 OpenList：

```json
{
  "dist_dir": "/opt/openlist/openlist-web-dist"
}
```

#### 2. 二进制 / 宿主机部署（自动备份并更新 `config.json`）

传入 `--config` 后，脚本会先备份原 `config.json`，再自动写入 `"dist_dir"` 字段（需系统已安装 `jq`、`python3` 或 `node` 之一）：

```bash
curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | bash -s -- --dir /opt/openlist/openlist-web-dist --config /opt/openlist/data/config.json
```

完成后重启 OpenList，刷新浏览器即可看到新界面。

#### 3. Docker 部署

将宿主机上的前端产物目录挂载到容器内（建议只读挂载 `:ro`），例如在 `docker run` 或 `docker-compose.yml` 中增加卷映射：

```yaml
volumes:
  - ./data:/opt/openlist/data
  - /opt/openlist/openlist-web-dist:/opt/openlist/custom-dist:ro
```

运行脚本将产物解压到宿主机挂载目录，并通过 `--dist-dir-value` 将**容器内路径**自动写入 `./data/config.json`：

```bash
curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | bash -s -- --dir /opt/openlist/openlist-web-dist --config ./data/config.json --dist-dir-value /opt/openlist/custom-dist
```

或者手动编辑挂载目录中的 `data/config.json`，将 `"dist_dir"` 设为**容器内路径**：

```json
{
  "dist_dir": "/opt/openlist/custom-dist"
}
```

重启容器即可生效。

#### 4. 常用选项：指定版本、镜像加速、更新与切回原版

- **指定版本部署**：追加 `--version v0.1.0`（默认为 `latest`）：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | bash -s -- --version v0.1.0 --dir /opt/openlist/openlist-web-dist
  ```
- **使用 GitHub 加速代理 / 镜像**：追加 `--mirror https://你的加速域名/`，或设置 `GITHUB_PROXY` 环境变量：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | bash -s -- --mirror https://你的加速域名/ --dir /opt/openlist/openlist-web-dist
  ```
- **切回原版内置前端**：使用 `--revert` 自动备份并清空 `config.json` 中的 `"dist_dir"`（也可手动将 `"dist_dir"` 改回 `""` 或删除该字段），重启 OpenList 即可立即恢复：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/FlintyLemming/openlist-web/main/scripts/deploy.sh | bash -s -- --revert --config /opt/openlist/data/config.json
  ```
- **更新新前端**：重新执行相同的部署命令即可拉取并替换至最新版本（支持 `--dry-run` 预览执行计划，`--help` 查看完整参数），重启 OpenList 即可生效。
- **手动下载部署（备选）**：也可以直接前往 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases) 手动下载 `openlist-web-dist.tar.gz` 或 `openlist-web-dist.zip`（可配合 `SHA256SUMS.txt` 校验），解压至独立目录（压缩包根目录直接包含 `index.html`、`assets/`、`images/`、`static/`、`streamer/` 与 `VERSION`），再将 `data/config.json` 的 `"dist_dir"` 指向该目录并重启 OpenList。

---

### 前置步骤：构建前端产物（仅方式二或自定义源码构建需要）

> 使用**方式一**的用户可直接跳过本节，从 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases) 拉取预构建产物即可；仅在使用**方式二（嵌入 Go 二进制编译）**或需要修改源码自定义构建时，才需安装 Node.js 与 npm 执行以下步骤：

```bash
git clone https://github.com/FlintyLemming/openlist-web.git
cd openlist-web
npm install
npm run build
```

构建完成后会在项目根目录生成 `dist/` 目录（包含 `index.html`、`assets/` 以及后端依赖的 `images/`、`static/`、`streamer/` 目录），并自动完成后端契约与体积校验。

---

### 方式二：嵌入原版源码一起编译（单二进制部署）

如果你希望自行编译单文件 OpenList 二进制并将新前端直接内嵌其中：

1. 先按上方前置步骤在本仓库执行 `npm run build` 生成 `dist/`。
2. 清空原版仓库中的 `OpenList/public/dist/`，将本仓库 `dist/` 下的全部文件复制进去。
3. 按原版 OpenList 文档重新执行 Go 编译（静态资源会被直接打包进可执行文件）。

---

### 方式三：本地开发代理模式（直连现有 OpenList 调试）

如果想先体验或二次开发，又不想修改线上 OpenList 配置，可以直接通过开发代理连接现有的 OpenList 实例：

```bash
OPENLIST_BACKEND=http://你的OpenList地址:5244 npm run dev
```

Vite 开发服务器默认代理至 `http://localhost:5299`，会自动将 `/api`、`/d`、`/p`、`/sd`、`/ad`、`/ae`、`/ap` 请求转发到目标 OpenList 后端。

## 更新日志与版本发布

各版本的分类更新说明与预构建静态产物均发布在 [GitHub Releases](https://github.com/FlintyLemming/openlist-web/releases)，每个版本包含：

- 按功能新增、问题修复、性能优化等维度整理的中文更新日志
- `openlist-web-dist.tar.gz` 与 `openlist-web-dist.zip` 预构建产物包
- `SHA256SUMS.txt` 完整性校验文件

## 本地开发与构建

```bash
npm install        # 安装依赖
npm run dev        # 启动 Vite 开发服务器（支持 OPENLIST_BACKEND 指定后端地址）
npm run build      # 生产构建并运行 build/check-dist.mjs 校验契约与首屏体积
npm test           # 运行 Vitest 单元测试（TZ=UTC）
npm run typecheck  # TypeScript 类型检查
```

### 本地联调后端脚本

如果你在本地同级目录检出了原版 OpenList 源码（默认路径 `../OpenList`，可通过 `OPENLIST_SRC` 指定），可以使用内置脚本在 `5299` 端口快速拉起一个独立测试实例（数据位于 `.dev-backend/`，自动将 `dist_dir` 指向本项目的 `dist/`）：

```bash
npm run build                              # 首次启动前先构建 dist/
scripts/dev-backend.sh start [--rebuild]   # 启动测试后端（默认 admin / admin，并挂载 /本地存储）
scripts/dev-backend.sh status              # 查看运行状态
scripts/dev-backend.sh stop                # 停止服务
scripts/dev-backend.sh reset               # 停止并清空测试数据与存储目录
```

如需测试初始化引导页，可设置 `INIT_WIZARD=1` 启动。

## 致谢与协议

- 本项目参考了 [OpenList](https://github.com/OpenListTeam/OpenList) 及其官方前端（MIT 协议）的后端接口约定、播放器列表与交互行为，向原项目及贡献者致谢。
- 开源协议：[MIT](LICENSE)
