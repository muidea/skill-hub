# v0.15.0 WorkOrch 全局技能专项支持

## 新增能力

- 全局多 Agent 技能管理新增 `workorch` 目标（支持 `codex`、`opencode`、`claude`、`agy`、`workorch`），内部归一化支持将 `work-orch` / `work_orch` 别名归一化为 `workorch`；纯 WorkOrch 宿主机可直接完成 `use`/`apply`/`status`/`remove --global` 闭环。
- `ResolveAgent("workorch")` 按 `WORKORCH_SKILLS_DIR` > `WORKORCH_HOME`（`<WORKORCH_HOME>/skills`）> `config.yaml` 可选 `workorch_config_path`（支持 `~` 展开、`/skills` 与 `/config.toml` 后缀）> 默认 `~/.workorch/skills` 顺序解析。
- `DetectAgents()` 按 `~/.workorch/skills` 目录、`~/.workorch/config.toml`、`~/.workorch` 目录或 `PATH` 中的 `workorch` 可执行文件识别，并对未安装或普通文件占位保持防误判。
- 沿用 `$SKILL_HUB_HOME/backups/global/workorch/<skill-id>.<timestamp>` 外置冲突备份与默认递归孤儿扫描，兼容 WorkOrch 递归目录发现与 `PathFence` 只读安全围栏。

## 实现边界

- 保持既有 CLI 交互契约（不暴露 `--agent` 旗标），完全兼容 `workorch` CLI JSON 桥接调用（`list`/`use --non-interactive`/`apply --pattern`/`status`/`remove --yes`）。
- 项目级工作区继续统一采用 `.agents/skills/<skill-id>/SKILL.md`，不生成冗余 `.workorch/` 目录。
- `upgrade` 捆绑技能同步保持隔离，不写入 `WORKORCH_SKILLS_DIR`、`WORKORCH_HOME` 或 `~/.workorch`。

## 文档与工程改进

- 新增英文 [README.en.md](../README.en.md) 与中英文双语快速开始 / 可视化演示，并刷新 `official-site` 站点页面。
- 校准 `CLAUDE.md`、`DEVELOPMENT.md`、`tests/e2e/README.md` 及历史设计文档中的双进程与路径引用，新增 `docs/Skill Hub - WorkOrch 专项支持设计文档.md`。
- `Makefile` 补充 `fmt-check` 目标。

## 验证范围

- Go 单元测试与 `-race` 竞态检测覆盖 `workorch` 配置、探测与优先级、纯 WorkOrch 宿主机完整生命周期、五 Agent 共存、嵌套孤儿扫描、升级隔离与校验规则。
- Python E2E（`tests/e2e/test_global_skill_management.py`）覆盖多 Agent 共存以及隔离 `PATH` 下的纯 WorkOrch 宿主机 CLI JSON 契约闭环。
- `make fmt-check`、`go vet ./...`、`make lint`、`make test` 与 `make build`（由发布脚本复核）全部通过。
