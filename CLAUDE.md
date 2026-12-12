# CLAUDE.md

## 发布新版本

1. 前提：工作区干净，且本地和远程都没有未合并到 main 的分支（`git branch -a --no-merged main` 为空）。
2. 版本号按语义化版本：上个标签以来有 `feat` 时升次版本号（如 0.4.0 → 0.5.0），只有修复时升修订号（如 0.3.0 → 0.3.1）。
3. 只改 `package.json` 的 `version`，提交 `chore(release): vX.Y.Z`，打轻量标签 `vX.Y.Z`，先推 main 再推标签。
4. 推标签会触发 `.github/workflows/release.yml`：校验标签与 `package.json` 版本一致，依次运行 `pnpm install --frozen-lockfile`、类型检查、测试和构建，打包并发布 GitHub Release；正式版发布后自动并行部署到 `hf-linux` 与 `ovh-ks2`。用 `gh run watch <run-id> --exit-status` 等待它完成。
5. 工作流自动生成的发布说明是用英文提交标题拼出来的，发布后必须按下文格式用中文重写，再用 `gh release edit vX.Y.Z --notes-file <文件>` 替换。

## 发布说明格式

用中文书写，参照之前版本的发布说明（`gh release view v0.4.0`、`gh release view v0.3.1`），结构如下：

- 开头一段概述：「本次发布包含自 `vA` 以来的全部更新，重点……」。
- `## 新增功能`、`## 问题修复`、`## 构建与维护`、`## 文档更新`：按实际内容取舍，每项用 `###` 小标题。问题修复写 **现象**／**原因**／**修复**；关联的 issue 和 PR 附链接，外部贡献者的 PR 写「感谢 @login 的贡献」。
- `## 测试与兼容性`：补充了哪些测试；Release 工作流日志里的测试文件数和测试数（「已通过类型检查、N 个测试文件共 M 项测试及生产构建检查」）；若只改前端，写「仅更新前端，无需修改 OpenList 后端代码」。
- `## 安装与更新`：`scripts/deploy.sh` 与 `scripts/deploy-openwrt.sh` 的一键命令，链接里的标签和 `--version` 都换成新版本。
- `## 发布产物`：三个产物的说明、`sha256sum -c SHA256SUMS.txt --ignore-missing` 校验命令，以及从 Release 的 `SHA256SUMS.txt` 取出的两行校验和。
- `## 本版本全部提交`：按时间先后列出，每行「`短哈希`：一句中文说明」，包括版本号提交。
- 末尾：`[查看 vA 到 vB 的完整变更](https://github.com/FlintyLemming/openlist-web/compare/vA...vB)`。

标点用中文全角，并列项用「／」分隔；界面文案用「」括起，并与 `src/i18n`、`src/pages/manage/i18n` 里的中文文案保持一致。
