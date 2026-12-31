# skill-hub

简体中文 | [English](README.en.md)

`skill-hub` 是面向 AI 编程工具的 skill 生命周期管理工具。它用 Git 仓库管理可复用的 Prompt、脚本和工作流说明，并把这些 skill 分发到项目工作区或本机全局 agent skills 目录。

[![CI](https://github.com/muidea/skill-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/ci.yml)
[![Tests](https://github.com/muidea/skill-hub/actions/workflows/test.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/test.yml)
[![Release](https://github.com/muidea/skill-hub/actions/workflows/release.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/release.yml)

![skill-hub quickstart demo](docs/assets/demo.gif)

## 快速开始

三步完成安装、初始化并看到首个结果（零外部依赖）：

```bash
# 1. 安装
curl -s https://raw.githubusercontent.com/muidea/skill-hub/master/scripts/install-latest.sh | bash

# 2. 在当前项目中初始化工作区并创建首个 skill
skill-hub init && skill-hub create my-first-skill --description "Project coding guidelines"

# 3. 查看托管状态
skill-hub status
```

首次结果示例：

```text
检查技能状态...
项目路径: ~/my-project
启用技能数: 1

=== 技能状态 ===
ID             本地版本    状态
-------------------------
my-first-skill 1.0.0   ⚠️ modified
```

> 已有远程 skill 仓库可直接执行 `skill-hub init <git-url>`；已安装用户可通过 `skill-hub upgrade --check` / `skill-hub upgrade --yes` 升级；更多安装方式、环境变量与故障排查见 [INSTALLATION.md](INSTALLATION.md)。

## 能做什么

- **多仓库管理**：管理多个 Git skill 仓库，支持列表查看、搜索、同步和切换默认归档仓库。
- **项目级分发**：在项目中启用 skill，并统一应用到标准目录 `.agents/skills/`。
- **状态感知与刷新**：检测项目副本与来源仓库的差异，识别基于旧版本发生的本地修改，并刷新 `Outdated` 本地副本。
- **安全闭环反馈**：将项目中改进过的 skill 反馈回默认仓库；当工作区版本低于仓库版本时先阻断，避免旧副本覆盖高版本内容。
- **本机全局管理**：将托管 skill 应用到本机全局 agent skills 目录，服务 Codex、OpenCode、Claude、AGY、WorkOrch 等工具。
- **工程化审计**：支持已有 skill 登记、批量导入、合规验证、重复副本检测、路径可移植性审计与刷新审计报告。
- **独立服务与 Web UI**：提供 `skill-hubd` daemon，为 CLI 和本地 Web 管理界面提供统一执行入口。
- **自升级**：支持从 GitHub Releases 检测和升级已安装的 `skill-hub` 与 `skill-hubd`。

## 常用工作流

### 多仓库同步与项目启用

```bash
skill-hub repo sync --json
skill-hub list
skill-hub search git

skill-hub use git-expert
skill-hub apply
skill-hub status
```

只刷新单个已启用 skill：

```bash
skill-hub apply --pattern git-expert
skill-hub status --pattern git-expert
```

### 将项目改进反馈回默认仓库

```bash
skill-hub feedback --pattern git-expert --dry-run
skill-hub feedback --pattern git-expert --force
skill-hub push --dry-run --json
```

`feedback` 只用于标准项目工作区 `.agents/skills/<id>`。发布包内置或其他批量 skill 目录请使用 `import --archive --archive-only` 归档，不要手工复制到 `~/.skill-hub/repositories/.../skills`。如果 `status` 显示 `ModifiedAgainstOutdatedRepo`，先执行 `skill-hub apply --pattern <id>` 刷新到仓库高版本，再将必要修改迁移到新版本后反馈。

### 本机全局 Skill

```bash
skill-hub use git-expert --global
skill-hub status --global
skill-hub apply --global --dry-run
skill-hub apply --global
```

`use --global` 只记录期望状态，`apply --global` 才会刷新本机 agent 全局 skills 目录。

### 创建、登记、批量导入与审计

创建并验证新 skill：

```bash
skill-hub create my-skill
skill-hub validate --pattern my-skill --links
skill-hub feedback --pattern my-skill --force
```

登记已有项目 skill：

```bash
skill-hub register existing-skill
skill-hub validate --pattern existing-skill --fix
```

批量导入与归档：

```bash
skill-hub import .agents/skills --fix-frontmatter --archive --force
skill-hub import agent-skills --archive --archive-only --force
skill-hub repo rebuild-index
```

检查重复副本与路径可移植性：

```bash
skill-hub dedupe . --canonical .agents/skills --json
skill-hub lint . --paths --project-root "$PWD" --json
```

## Agent 与自动化调用

CLI 客户端统一使用 `--json`：stdout 只返回一个完整 JSON 文档，进度与诊断写入 stderr，执行期间不读取 stdin。调用方应分别捕获两个通道并检查退出码；失败和部分失败会在结果中保留 `command_error`。

```bash
skill-hub init --json
skill-hub project register --request-id project-setup-001 --json
# 回复丢失时，以原请求 ID 查询
skill-hub project register --query --request-id project-setup-001 --json
skill-hub register my-skill --json
skill-hub import .agents/skills --dry-run --json
skill-hub status --json
```

- `--json` 不自动确认删除或覆盖（例如移除项目技能需要 `remove <id> --yes --json`）。完整规则见 [CLI JSON 调用合同](docs/Skill-Hub命令规范.md#cli-json-调用合同)，回归用例见 [e2e 文档](tests/e2e/README.md#cli-json-regression-selection)。
- `pull` 遇到未提交改动、已有合并冲突或提交分叉时直接输出文件/差异诊断并返回非零退出码（`--json` 位于 `command_error.details.pull`）；`pull --force` 自动 stash 后仅执行快进拉取（服务桥接暂不支持 `--force`）。详见 [pull 命令](docs/Skill-Hub命令规范.md#413-pull---从远程仓库拉取最新技能)。
- `project register [path]` 显式登记空项目；`--request-id` 在同一 Hub home 内按原路径重放回执，跨路径返回 `REQUEST_CONFLICT`，`--query` 可跨目录只读查询回执（未找到返回 `REQUEST_NOT_FOUND`），回执保存在 `${SKILL_HUB_HOME:-~/.skill-hub}/project-registrations/`。详见 [空项目登记与请求回执](docs/Skill-Hub命令规范.md#42-project-register---空项目登记与请求回执)。

## 本地服务与 Web UI

启动本地 daemon：

```bash
skill-hubd
```

默认监听 `http://127.0.0.1:5525`（`/` 为只读技能目录，`/admin.html` 为仓库与项目工作区管理端）：

![skill-hub Web UI](docs/assets/webui.png)

在 Linux 上将 daemon 注册为当前用户的 systemd 服务：

```bash
skill-hubd service install --port 5525
skill-hubd service status
skill-hubd service restart
```

`skill-hubd service` 管理的是 systemd 用户单元；不再使用已移除的 `skill-hub serve` 或 `~/.skill-hub/services.json`。

## 文档

- [安装和使用指南](INSTALLATION.md)
- [命令规范](docs/Skill-Hub命令规范.md)
- [开发指南](DEVELOPMENT.md)

历史版本变更请查看 [GitHub Releases](https://github.com/muidea/skill-hub/releases)。仓库内可能保留用于发布流程的版本说明文档，但 README 只维护长期有效的入口文档。

## 链接

- [GitHub 仓库](https://github.com/muidea/skill-hub)
- [Releases](https://github.com/muidea/skill-hub/releases)
- [Issues](https://github.com/muidea/skill-hub/issues)

## 许可证

MIT License，详见 [LICENSE](LICENSE)。
