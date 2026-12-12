# Release 工作流自动部署多服务器设计

## 目标与背景

发布新版本时，在 [release.yml](../../../.github/workflows/release.yml) 完成 GitHub Release 发布后，自动把新版本前端部署到多台 Linux Docker 服务器（`hf-linux`、`ovh-ks2`），且不在仓库代码或公开日志中暴露服务器 IP、端口、用户名、目录等敏感信息。

- **目标**：正式版发布成功后并行部署到 `hf-linux` 和 `ovh-ks2`；单台失败不影响 Release 发布和其他服务器；支持 `workflow_dispatch` 复跑指定正式版 tag。
- **非目标**：不修改 [deploy.sh](../../../scripts/deploy.sh) 的非交互 `--dir` 约定；不新增 OpenWrt 自动部署；不引入第三方 SSH Action。
- **禁止事项**：不能在代码、matrix 名称或日志中泄漏服务器连接信息；不能因等待密码/TTY 导致远程命令卡死；不能并发覆盖同一台服务器。

## 约束条件

- 仓库为公开仓库，所有凭据和路径放在对应 GitHub Environment（`hf-linux`、`ovh-ks2`）中。
- 两台服务器均为 Linux + Docker 部署 OpenList，可直连 GitHub，`SSH_USER` 已配置免密 `sudo`。
- [deploy-script.test.ts](../../../tests/deploy-script.test.ts) 锁定了 [deploy.sh](../../../scripts/deploy.sh) 非交互模式必须传 `--dir` 的行为，因此每台环境需提供 `DEPLOY_DIR`。

## 方案对比与选择

| 方案 | 做法 | 权衡 | 结论 |
|---|---|---|---|
| **方案 A：复用 `scripts/deploy.sh`** | `deploy` job 检出对应 tag 的 `scripts/deploy.sh`，经 SSH 管道以 `sudo -n bash -s --` 远程执行，传入 `--dir`、`--version`、`--repo`、`--yes`（及可选 `--container`） | 复用已测试的下载、SHA256 校验、原子替换、`config.json` 更新与 Docker 容器自动重启及健康检查；需在每个环境配置 `DEPLOY_DIR` | **采用（已确认）** |
| **方案 B：工作流内自行 `scp` + 解压 + `docker restart`** | 不调用 `deploy.sh`，直接上传构建产物并手动替换目录、重启容器 | 免去服务器访问 GitHub，但重复造轮子、易与 `deploy.sh` 行为分叉且缺少校验与健康检查 | 放弃 |

## 具体设计

### 1. `release` Job 输出

在现有 `release` job 上增加 `outputs`，向下游透传：
- `tag: ${{ steps.meta.outputs.tag }}`
- `prerelease: ${{ steps.meta.outputs.prerelease }}`

### 2. 新增 `deploy` Job

- **触发条件**：`needs: release`，且非 `dry_run`、非预发布版（`needs.release.outputs.prerelease != 'true'`）。
- **权限**：`contents: read`（最小权限，仅用于稀疏检出对应 tag 的 `scripts/deploy.sh`）。
- **矩阵与环境**：`strategy.fail-fast: false`，`matrix.env: [hf-linux, ovh-ks2]`，`environment: ${{ matrix.env }}`。
- **防并发（我方补充）**：job 级 `concurrency: { group: deploy-${{ matrix.env }}, cancel-in-progress: false }`，避免连续发版时同一台服务器同时执行两次部署。

### 3. Environment Secrets / Variables 约定

| 名称 | 必填 | 读取方式 | 说明 |
|---|---|---|---|
| `SSH_HOST` | 是 | `secrets.SSH_HOST` | 服务器 IP 或域名 |
| `SSH_PORT` | 否 | `secrets.SSH_PORT` | SSH 端口，留空默认 `22`，校验纯数字 |
| `SSH_USER` | 是 | `secrets.SSH_USER` | 登录用户名 |
| `SSH_PRIVATE_KEY` | 是 | `secrets.SSH_PRIVATE_KEY` | 部署私钥，写入 `0600` 临时文件，自动清理 CRLF 并补齐末尾换行 |
| `DEPLOY_DIR` | 是 | `secrets.DEPLOY_DIR \|\| vars.DEPLOY_DIR` | OpenList 宿主机数据目录 |
| `DEPLOY_CONTAINER` | 否 | `secrets.DEPLOY_CONTAINER \|\| vars.DEPLOY_CONTAINER` | 可选，多容器时传 `--container` |
| `SSH_KNOWN_HOSTS` | 否 | `secrets.SSH_KNOWN_HOSTS \|\| vars.SSH_KNOWN_HOSTS` | 可选；有值时 `StrictHostKeyChecking=yes`，留空时 `StrictHostKeyChecking=accept-new` |

### 4. 远程执行与安全处理（我方补充细节）

- 缺少必填 Secret 时在本地步骤立即报错退出（不输出 Secret 内容）。
- 使用 `mktemp -d` 存放私钥和 `known_hosts`，注册 `trap 'rm -rf "$SSH_TMP_DIR"' EXIT` 确保失败也清理。
- SSH 参数使用 `-T -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=3`。
- 远程参数用 POSIX 单引号转义后拼接执行：
  `ssh -T "${SSH_OPTS[@]}" "${SSH_USER}@${SSH_HOST}" -- "sudo -n bash -s -- ${REMOTE_ARGS}" < scripts/deploy.sh`
- 同步在 [CLAUDE.md](../../../CLAUDE.md) 的发布流程第 4 条补充一句自动部署说明，保持文档与工作流一致。

## 验证方式

- 解析校验 [release.yml](../../../.github/workflows/release.yml) YAML 结构，并用 `bash -n` 检查嵌入脚本语法与参数转义逻辑。
- 实际端到端验证需由你在推送到 GitHub 后，通过 `workflow_dispatch` 对已有正式 tag（如 `v0.5.0`，`dry_run=false`）手动触发一次工作流，确认 `hf-linux` 和 `ovh-ks2` 均部署成功。
