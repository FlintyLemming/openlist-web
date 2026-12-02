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

针对手机等窄屏设备提供完整的响应式布局与触控体验：顶部紧凑图标导航、抽屉式目录树、双列缩略图网格与精简任务进度视图。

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

`openlist-web` 作为纯前端替换方案，**无需修改原版 OpenList 后端代码**。先构建静态产物 `dist/`，再根据你的部署方式任选下方一种接入即可。

### 前置步骤：构建前端产物

需要安装 Node.js 与 npm：

```bash
git clone https://github.com/FlintyLemming/openlist-web.git
cd openlist-web
npm install
npm run build
```

构建完成后会在项目根目录生成 `dist/` 目录（包含 `index.html`、`assets/` 以及后端依赖的 `images/`、`static/`、`streamer/` 目录），并自动完成后端契约与体积校验。

---

### 方式一：通过 `dist_dir` 外部替换（推荐，无需重新编译）

适用于官方预编译二进制以及 Docker 部署，无需改动或重编原版 OpenList 程序。

#### 1. 二进制 / 宿主机部署

打开 OpenList 数据目录下的 `data/config.json`，将 `"dist_dir"` 指向你刚刚构建出的 `dist` **绝对路径**：

```json
{
  "dist_dir": "/你的路径/openlist-web/dist"
}
```

保存后重启 OpenList，刷新浏览器即可看到新界面。

#### 2. Docker 部署

将宿主机上的 `dist/` 目录挂载到容器内（建议只读挂载 `:ro`），例如在 `docker run` 或 `docker-compose.yml` 中增加卷映射：

```yaml
volumes:
  - ./data:/opt/openlist/data
  - /你的路径/openlist-web/dist:/opt/openlist/custom-dist:ro
```

然后编辑挂载目录中的 `data/config.json`，将 `"dist_dir"` 设为**容器内路径**：

```json
{
  "dist_dir": "/opt/openlist/custom-dist"
}
```

重启容器即可生效。

> **切换回原版 / 更新前端**
> - **切回原版前端**：将 `data/config.json` 中的 `"dist_dir"` 改回 `""`（或删除该字段）并重启 OpenList 即可立即恢复内置官方前端。
> - **更新新前端**：拉取最新代码后重新执行 `npm run build` 更新 `dist/` 目录，重启 OpenList 即可生效。

---

### 方式二：嵌入原版源码一起编译（单二进制部署）

如果你希望自行编译单文件 OpenList 二进制并将新前端直接内嵌其中：

1. 先在本仓库执行 `npm run build` 生成 `dist/`。
2. 清空原版仓库中的 `OpenList/public/dist/`，将本仓库 `dist/` 下的全部文件复制进去。
3. 按原版 OpenList 文档重新执行 Go 编译（静态资源会被直接打包进可执行文件）。

---

### 方式三：本地开发代理模式（直连现有 OpenList 调试）

如果想先体验或二次开发，又不想修改线上 OpenList 配置，可以直接通过开发代理连接现有的 OpenList 实例：

```bash
OPENLIST_BACKEND=http://你的OpenList地址:5244 npm run dev
```

Vite 开发服务器默认代理至 `http://localhost:5299`，会自动将 `/api`、`/d`、`/p`、`/sd`、`/ad`、`/ae`、`/ap` 请求转发到目标 OpenList 后端。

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
