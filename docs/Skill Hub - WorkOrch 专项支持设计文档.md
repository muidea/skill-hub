# Skill Hub - WorkOrch 专项支持设计文档

## 1. 背景与目标

`skill-hub` 目前在跨 Agent 全局技能管理中已支持 `codex`、`opencode`、`claude`、`agy` 四个目标（见 `DetectAgents` 与 `ResolveAgent`，位于 `internal/modules/application/global/service/global.go`），在项目级支持统一的 `.agents/skills/<skill-id>/SKILL.md` 工作区规范。

`workorch`（`https://github.com/muidea/workorch`）是纯 Go 本地 ReAct 编程与工程交付智能体，已在自身侧实现 `skill-hub` 技能发现与 CLI JSON 桥接。但在仅安装 `workorch` 的宿主机上，`skill-hub` 的 `DetectAgents()` 尚未识别 `workorch`，导致执行 `workorch skills use <id> --global` 或 `skill-hub use <id> --global` 时直接报错“未检测到可用 agent”，连 `~/.skill-hub/global/skills/` 公共镜像也无法写入。

本文档采用**方案 A**（将 `workorch` 纳入 `skill-hub` 一等全局 Agent），在不破坏既有四个 Agent 兼容性与无 `--agent` 命令行约束的前提下，补齐 `workorch` 的探测、目录解析、状态比对、冲突外置备份、升级隔离及 CLI JSON 契约回归覆盖。

---

## 2. WorkOrch 真实技能机制调研与事实基线

基于 `muidea/workorch` `master` 分支源码调研：

1. **三级技能发现优先级（`internal/config/rules.go` — `DiscoverSkillsWithRoots`）**：
   - 第一优先级（项目级）：`cwd`（及 `allowedRoots`）向上遍历至 `.git` 根的 `.agents/skills/`（与 `skill-hub` 项目工作区完全一致）；
   - 第二优先级（WorkOrch 全局目录）：`~/.workorch/skills/`（或 `$WORKORCH_HOME/skills`）；
   - 第三优先级（skill-hub 全局镜像目录）：`~/.skill-hub/global/skills/`（或 `$SKILL_HUB_HOME/global/skills`）。
   - 同名技能按优先级去重（高优先级胜出），最终按 `Name` 排序以保证 LLM KV Cache 前缀稳定；递归扫描最大深度为 8，自动跳过以 `.` 开头的条目与包含 `.skill-hub-backup.` 的备份目录。
2. **只读安全围栏（`SkillReadOnlyRoots` / `PathFence`）**：
   - `workorch` 仅将每个已发现技能的自身目录加入只读 `PathFence` 白名单（绝不放行 `~/.workorch` 或 `~/.skill-hub` 根目录）。
   - `skill-hub` 采用物理拷贝并外置冲突备份至 `$SKILL_HUB_HOME/backups/global/<agent>/`，天然满足该安全约束。
3. **CLI JSON 桥接调用（`internal/config/skillhub.go`）**：
   - `workorch` 通过 `WORKORCH_SKILL_HUB_BIN` / `PATH` / `~/.local/bin/skill-hub` 调用：
     - `skill-hub --version`
     - `skill-hub status [--global] --json`
     - `skill-hub list [--pattern=<pattern>] --json`
     - `skill-hub use <id> --non-interactive --json [--global]`
     - `skill-hub apply [--pattern=<id>] --json [--global]`
     - `skill-hub remove <id> --yes --json [--global]`
     - `skill-hub repo sync --json`
   - 桥接层从不自动执行远端 `push`，也从不传递 `--force`。由于 `skill-hub` CLI 自身负责探测 `skill-hubd` 并在不可用时降级本地执行，`workorch` 无需直连 `skill-hubd` HTTP API。

---

## 3. 核心设计方案

### 3.1 目标标识与兼容性声明

- **规范名称**：`workorch`（`normalizeAgentName` 兼容别名 `work-orch`、`work_orch` 归一化为 `workorch`；内部状态、清单与输出严格使用规范名 `workorch`）。
- **Spec 常量**：在 `pkg/spec/skill.go` 新增 `TargetWorkOrch = "workorch"`（与 `TargetCursor`、`TargetClaudeCode`、`TargetOpenCode`、`TargetAgy` 并列）。
- **校验规则对齐**：更新 `pkg/validator/rules.go` 的 `Rule` 接口注释，明确标准 `SKILL.md` 规范统一适用于 `codex`、`opencode`、`claude`、`agy` 与 `workorch`。

### 3.2 目录解析与环境变量优先级（`ResolveAgent`）

1. **第一优先级**：`WORKORCH_SKILLS_DIR` — 直接作为目标技能根目录（`Reason: "env:WORKORCH_SKILLS_DIR"`）；
2. **第二优先级**：`WORKORCH_HOME` — 解析为 `<WORKORCH_HOME>/skills`（`Reason: "env:WORKORCH_HOME"`，与 `workorch` 自身 `DefaultHomeDir()` 一致）；
3. **第三优先级**：`config.yaml` 可选字段 `workorch_config_path`（`Config.WorkOrchConfigPath`）：
   - 支持 `~` 展开；
   - 若路径末级为 `skills`，直接使用该路径；
   - 若路径末级为 `config.toml`（大小写不敏感），解析为其父目录下的 `skills`；
   - 否则拼接 `<path>/skills`（`Reason: "config:workorch_config_path"`）；
4. **第四优先级**：默认宿主路径 `~/.workorch/skills`。

### 3.3 探测规则（`DetectAgents`）

`DetectAgents()` 候选列表扩展为 `["codex", "opencode", "claude", "agy", "workorch"]`。在未命中环境变量与显式配置时，按以下顺序探测（`~/.workorch` 为 WorkOrch 专属目录，不存在多工具共用误判风险）：

1. `~/.workorch/skills` 存在且为目录 → `Detected = true`、`Configured = true`、`Reason = "workorch_skills_dir"`；
2. `~/.workorch/config.toml` 存在 → `Detected = true`、`Reason = "workorch_config_file"`；
3. `~/.workorch` 存在且为目录 → `Detected = true`、`Reason = "workorch_home_dir"`；
4. `PATH` 中存在 `workorch` 可执行文件 → `Detected = true`、`Reason = "path:workorch"`；
5. 以上均不满足 → `Detected = false`、`Configured = false`、`Reason = "not_detected"`。

### 3.4 备份、孤儿扫描与升级隔离

- **外置冲突备份**：复用 `backupAndRemove` 将未托管冲突目录与本地修改副本备份至 `$SKILL_HUB_HOME/backups/global/workorch/<skill-id>.<timestamp>/`，保持 `~/.workorch/skills/` 目录清洁。
- **递归孤儿扫描**：`workorch` 支持嵌套技能目录，沿用 `scanOrphanedManagedSkills` 的默认递归 `filepath.Walk`（无需 AGY 的 1-level 特判）。
- **升级捆绑隔离**：`skill-hub upgrade` 仅写入专属捆绑目录，严禁改写 `WORKORCH_SKILLS_DIR`、`WORKORCH_HOME` 或 `~/.workorch`。

### 3.5 双路径扫描边界说明

由于 `skill-hub` CLI 刻意不暴露 `--agent` 选项，常规 `skill-hub remove <id> --global` 会同时清理 `~/.workorch/skills/<id>` 与公共镜像 `~/.skill-hub/global/skills/<id>`。仅当调用方经 HTTP API 单独对 `workorch` 执行移除且其他 Agent 仍保持启用该技能时，`workorch` 仍会按第三优先级回退读到 `~/.skill-hub/global/skills/<id>`，属于预期双层发现语义。

---

## 4. 模块与代码改动清单

| 模块/文件 | 改动内容 | 职责说明 |
| --- | --- | --- |
| `internal/modules/application/global/service/global.go` | `DetectAgents`、`ResolveAgent`、`normalizeAgentName`、`resolveWorkOrchConfigSkillsDir` 与提示文案纳入 `workorch` | 拥有全局多 Agent 探测、分发、状态比对与外置备份权威实现 |
| `internal/config/config.go` | `Config` 新增可选字段 `WorkOrchConfigPath`（`workorch_config_path`）并默认空字符串 | 支持配置层显式指定 WorkOrch 路径 |
| `pkg/spec/skill.go` | 新增 `TargetWorkOrch = "workorch"` | 统一目标常量定义 |
| `pkg/validator/rules.go` | 更新 `Rule` 接口注释纳入 `workorch` | 保持 `SKILL.md` 规范说明同步 |
| `internal/clis/skill-hub/`（`use.go` / `apply.go` / `status.go`） | `--global` 帮助文本纳入 `workorch`（不新增 `--agent`） | 保持 CLI 契约不变，补齐说明 |
| `Makefile` | 新增 `fmt-check` 目标并写入 `.PHONY` / `help` | 满足工作区 Go 格式化检查门禁 |
| `README.md`、`README.en.md`、`CLAUDE.md`、`DEVELOPMENT.md` | 同步受支持全局 Agent 列表与设计文档索引 | 保持文档口径一致 |
| `internal/config/config_test.go`、`pkg/validator/validator_test.go`、`internal/clis/skill-hub/status_test.go`、`internal/clis/skill-hub/dependencies_test.go`、`internal/modules/application/upgrade/service/upgrade_test.go`、`internal/modules/application/global/service/global_test.go` | 补齐配置、校验、汇总输出、工作区隔离、升级隔离、探测优先级、纯 WorkOrch 宿主机生命周期与多 Agent 共存单测 | Go 单元测试全覆盖 |
| `tests/e2e/test_global_skill_management.py` | 扩展多 Agent 回归覆盖，并新增纯 WorkOrch 宿主机 CLI JSON 契约端到端用例 | 验证 `workorch` 实际调用的完整 CLI JSON 链路 |

---

## 5. CLI 交互与 WorkOrch 契约对齐

无需新增任何子命令或 `--agent` 选项，完全复用既有 CLI 与 JSON 合同：

- `skill-hub list --pattern=<id> --json`：返回 `items` 与 `total`。
- `skill-hub use <id> --non-interactive --json --global`：在纯 WorkOrch 宿主机上自动识别 `workorch` 并记录 `agents: ["workorch"]`。
- `skill-hub apply --pattern=<id> --json --global`：物理同步至 `$WORKORCH_HOME/skills/<id>/`（含 `.skill-hub-manifest.json`）及 `$SKILL_HUB_HOME/global/skills/<id>/`。
- `skill-hub status --global --json`：`agents` 包含 `workorch` 与对应 `reason`，`items` 上报 `synced`/`modified`/`outdated`/`missing`/`conflict`/`orphaned`。
- `skill-hub remove <id> --yes --json --global`：同步清理目标目录与公共镜像，并从 `global-state.json` 移除记录。

---

## 6. 验收准则与测试计划

1. **未安装防误判**：干净 `$HOME` 或 `~/.workorch` 为普通文件时，`ResolveAgent("workorch")` 返回 `detected=false`、`reason="not_detected"`，且不出现在 `DetectAgents()` 中。
2. **探测信号与别名归一化**：覆盖 `skills` 目录、`config.toml`、`~/.workorch` 目录与 `PATH` 中的 `workorch` 可执行文件，以及 `workorch` / `work-orch` / `work_orch` 别名。
3. **优先级与配置解析**：`WORKORCH_SKILLS_DIR` > `WORKORCH_HOME` > `workorch_config_path`（含 `~`、`/skills`、`/config.toml` 后缀）> 默认 `~/.workorch/skills`。
4. **纯 WorkOrch 宿主机闭环与外置备份**：仅存在 `workorch` 时，完整覆盖 `EnableSkill`、`Apply` 冲突拒绝与 `--force` 外置备份至 `$SKILL_HUB_HOME/backups/global/workorch/`、本地修改保护、源更新刷新、嵌套目录孤儿扫描与 `Remove`。
5. **升级与项目工作区隔离**：`upgrade` 捆绑安装不写入 `WORKORCH_SKILLS_DIR`/`WORKORCH_HOME`/`~/.workorch`；项目初始化不创建 `.workorch/` 目录。
6. **端到端契约回归**：`tests/e2e/test_global_skill_management.py` 验证多 Agent 并行管理及纯 WorkOrch 宿主机的 `list/use/apply/status/remove --json` 完整链路。
7. **门禁验证**：`make fmt-check`、`go vet ./...`、`make test`、关键包 `go test -race`、`make lint`、`make build` 及 `pytest tests/e2e/test_global_skill_management.py` 全部通过。
