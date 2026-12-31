# skill-hub 开发指南

> 本文档面向Skill Hub的开发者、贡献者和高级用户，包含构建、发布和贡献指南。

## 项目结构

### 目录结构

```
skill-hub/
├── application/skill-hub/cmd/   # Cobra CLI 入口
├── application/skill-hubd/cmd/  # daemon 入口（唯一 HTTP listener）
├── application/skill-validate/  # 独立校验工具入口
├── internal/
│   ├── clis/skill-hub/          # Cobra 参数、交互和渲染
│   ├── services/skill-hubd/     # daemon 进程生命周期
│   ├── runtime/{remote,local}/  # daemon 优先与嵌入式降级运行时
│   ├── adapters/                # HTTP client、远端搜索等协议适配器
│   ├── initiators/              # route registry 等基础设施
│   ├── modules/
│   │   ├── blocks/              # project_state、repository 等资源 owner
│   │   └── application/         # 项目用例、HTTP API 和 Web UI 编排
│   ├── pkg/*port/               # owner 间稳定 port 与 DTO
│   ├── config/, state/, git/, multirepo/  # 被 owner 使用的本地能力
│   └── engine/, template/       # 技能解析与模板能力
├── pkg/spec/              # 公共数据结构定义
├── examples/              # 技能示例
├── scripts/               # 构建和安装脚本
├── dist/                  # 构建输出目录
└── bin/                   # 本地构建输出
```

### 代码架构

#### 产品与运行模型

`skill-hub` 是命令行客户端，`skill-hubd` 是独立的本地 daemon。

- **CLI 模式**：用户直接执行 `skill-hub ...`
- **Daemon 模式**：用户执行 `skill-hubd`，由本地服务托管 `~/.skill-hub/`，并提供 Web 管理能力

两者共享同一套状态与仓库数据：

- `~/.skill-hub/`：全局管理域，承接多仓库配置、本地仓库存储、默认仓库、全局状态、索引和缓存
- `<project>/.agents/skills/`：项目工作域，承接某个项目实际使用的 skill 内容

设计上，CLI 仍然是主要用户入口；当本地 `skill-hubd` 实例可用时，CLI 优先复用服务能力，以统一状态装载、远端访问和 Web/CLI 共用逻辑；当本地服务不可用时，所有命令都应回退到本地执行。

#### 核心组件

1. **CLI层** (`internal/clis/skill-hub/`)
   - 命令解析和路由
   - 用户交互和输出
   - 错误处理和日志
   - 多仓库管理命令

2. **运行时与适配器层** (`internal/runtime/`、`internal/adapters/`)
   - `remote`：探测 `skill-hubd` 并通过 HTTP client 调用既有 API
   - `local`：daemon 不可用时显式装配本地能力，不启动 HTTP
   - `hubclient`：HTTP 协议客户端；`remotesearch`：远端搜索适配器

3. **技能引擎** (`internal/engine/`)
   - 技能加载和解析
   - 变量替换和模板渲染
   - 技能兼容性检查
   - 多仓库技能搜索和加载

4. **多仓库管理** (`internal/multirepo/`)
   - 多Git仓库管理
   - 仓库同步和状态跟踪
   - 默认仓库配置
   - 技能跨仓库搜索

5. **状态管理** (`internal/state/`)
   - 项目状态持久化
   - 技能启用状态跟踪
   - 配置同步管理

#### 业务分层

1. **项目本地工作区业务**
   - `use`、`status`、`apply`、`feedback`
   - `pull`、`push`
   - `create`、`remove`、`validate`

2. **多仓库管理业务**
   - `repo add/list/remove/enable/disable/default/sync`

3. **状态维护业务**
   - `prune`
   - 用于清理 `state.json` 中因项目目录移动、删除导致的失效项目记录

4. **远端搜索业务**
   - `search`
   - 设计上在本地 `skill-hubd` 实例可用时优先由服务统一承接远端交互，不可用时回退到本地执行

5. **底层运维业务**
   - `git *`
   - `skill-hubd`
   - `init`

#### 边界约束

- `create` / `remove` / `validate` 只针对项目本地工作区有效，不应服务化
- `feedback` 只归档到默认仓库
- `use` 记录来源仓库，`apply` / `status` 基于来源仓库工作
- `pull` / `push` 默认只操作默认仓库，但仍属于项目工作流的一部分
- `repo *` 负责多仓库管理，不直接等同于项目工作区命令
- `prune` 只维护 `~/.skill-hub/state.json` 中的项目记录，不负责恢复或创建新的项目状态

## 开发环境设置

### 环境要求

- **Go 1.26+**: 主要开发语言
- **Git**: 版本控制
- **make**: 构建工具（推荐）
- **Docker**: 容器化测试（可选）

### 初始化开发环境

```bash
# 1. 克隆仓库
git clone https://github.com/muidea/skill-hub.git
cd skill-hub

# 2. 安装依赖
go mod download
go mod verify

# 3. 运行测试
make test

# 4. 构建项目
make build

# 5. 安装开发版本
make install
```

### 开发工具推荐

```bash
# 代码格式化
go fmt ./...

# 代码检查
go vet ./...

# 测试覆盖率
go test -cover ./...

# 依赖管理
go mod tidy
go mod verify
```

## 构建系统

### Makefile 目标

项目使用Makefile作为构建系统，提供以下主要目标：

#### 开发构建
```bash
# 构建当前平台的二进制
make build

# 清理构建产物
make clean

# 运行所有测试
make test

# 使用当前 Go 工具链安装 staticcheck（升级 Go 后需重新编译该工具）
go install honnef.co/go/tools/cmd/staticcheck@v0.8.2

# 代码检查
make lint
```

#### 发布构建
```bash
# 构建所有平台的发布版本
make release-all VERSION=1.0.0

# 创建发布包和校验文件
make release VERSION=1.0.0
```

#### 开发工具
```bash
# 安装到系统
make install

# 更新依赖
make deps

# 显示帮助
make help
```

### 构建配置

#### 版本信息
构建时自动注入版本信息：
```bash
# 自定义版本信息
make build VERSION=1.0.0 COMMIT=$(git rev-parse --short HEAD)

# 构建标志
LDFLAGS="-X 'github.com/muidea/skill-hub/internal/clis/skill-hub.version=$(VERSION)' \
         -X 'github.com/muidea/skill-hub/internal/clis/skill-hub.commit=$(COMMIT)' \
         -X 'github.com/muidea/skill-hub/internal/clis/skill-hub.date=$(DATE)' \
         -X 'github.com/muidea/skill-hub/internal/services/skill-hubd.version=$(VERSION)'"
```

#### 多平台构建
支持以下平台组合：
- **Linux**: amd64, arm64
- **macOS**: amd64, arm64  
- **Windows**: amd64, arm64

```bash
# 交叉编译示例
GOOS=linux GOARCH=amd64 go build -o dist/skill-hub-linux-amd64 ./application/skill-hub/cmd
GOOS=darwin GOARCH=arm64 go build -o dist/skill-hub-darwin-arm64 ./application/skill-hub/cmd
```

## 测试

### 测试结构

```
internal/
├── clis/skill-hub/
│   ├── use_test.go                   # use 命令测试
│   ├── service_mode_test.go          # daemon 优先与本地降级测试
│   └── output_test.go                # JSON 输出合同与端到端进程测试
├── adapters/
│   ├── hubclient/service/
│   │   └── client_test.go            # HTTP 客户端测试
│   └── remotesearch/
│       └── search_test.go            # 远端搜索适配器测试
├── modules/
│   ├── blocks/
│   │   ├── project_state/biz/        # 项目状态 Block 测试
│   │   └── repository/               # 仓库 Block 测试
│   └── application/                  # global、httpapi、project_* 等用例测试
├── runtime/local/
│   └── runtime_test.go               # 本地运行时装配测试
├── services/skill-hubd/
│   └── service_manager_test.go       # daemon 服务管理测试
├── engine/
│   └── manager_test.go               # 技能引擎测试
├── state/
│   ├── manager_test.go               # 状态管理测试
│   └── project_registration_test.go  # 项目注册回执测试
└── template/
    └── template_test.go              # 模板引擎测试
```

### 运行测试

```bash
# 运行所有测试
make test

# 运行特定包测试
go test ./internal/clis/skill-hub
go test ./internal/engine

# 运行测试并显示详细信息
go test -v ./...

# 运行测试并生成覆盖率报告
go test -coverprofile=coverage.out ./...
go tool cover -html=coverage.out
```

### 测试策略

#### 单元测试
- 每个导出函数都应该有对应的测试
- 使用表格驱动测试（Table-Driven Tests）
- 模拟外部依赖（文件系统、网络等）

#### 集成测试
- 测试组件间的交互
- 验证端到端的工作流程
- 使用临时目录隔离测试环境

#### 测试工具
```go
// 使用testing.T的TempDir创建临时目录
tmpDir := t.TempDir()

// 使用testify/assert进行断言
import "github.com/stretchr/testify/assert"

func TestExample(t *testing.T) {
    result := SomeFunction()
    assert.Equal(t, expected, result)
    assert.NoError(t, err)
}
```

## 发布流程

### 手动发布

#### 1. 准备发布
```bash
# 确保工作区干净
git status --short

# 使用发布脚本自动分析自上一个 tag 以来的提交
./scripts/create-release.sh
```

#### 2. 构建发布版本
```bash
# 手动指定版本号（可选）
./scripts/create-release.sh --version 1.0.0

# 仅预览建议版本和发布清单（不创建 tag）
./scripts/create-release.sh --dry-run

# 只导出发布清单
./scripts/create-release.sh --notes-only --output /tmp/release-notes.md

# 构建所有平台
make release-all VERSION=1.0.0

# 验证构建产物
ls -la dist/
sha256sum dist/*

# 查看脚本生成的发布说明
cat dist/release-notes-v1.0.0.md
```

#### 3. 创建Git标签
```bash
# 使用生成的发布说明创建带注释的标签
git tag -a v1.0.0 -F dist/release-notes-v1.0.0.md

# 推送标签到远程
git push origin v1.0.0
```

### 自动发布（GitHub Actions）

项目配置了GitHub Actions工作流，自动处理发布流程：

#### 触发条件
- 创建新的 git 标签（格式：v*）

#### 工作流程
1. **CI检查**: 运行测试和代码检查
2. **构建**: 为所有支持平台构建二进制
3. **发布**: 创建GitHub Release并上传构建产物
4. **验证**: 生成校验和文件并验证

#### 发布脚本
```bash
# 使用发布脚本
./scripts/create-release.sh

# 脚本功能：
# 1. 自动识别上一个 tag 与当前提交范围
# 2. 根据 conventional commit 风格提交建议版本号
# 3. 自动整理发布清单并写入 tag 注释
# 4. 运行测试并构建发布二进制
# 5. 创建并推送带说明的版本 tag
```

### 版本管理

#### 版本号规范
使用语义化版本控制（SemVer）：
- **主版本号**: 不兼容的API修改
- **次版本号**: 向下兼容的功能性新增
- **修订号**: 向下兼容的问题修正

#### 版本文件
```bash
# 版本信息存储在代码中
internal/clis/skill-hub/root.go
internal/services/skill-hubd/version.go

# 构建时注入版本信息
-ldflags="-X 'github.com/muidea/skill-hub/internal/clis/skill-hub.version=$(VERSION)' \
          -X 'github.com/muidea/skill-hub/internal/services/skill-hubd.version=$(VERSION)'"
```

## 贡献指南

### 贡献流程

#### 1. Fork 项目
- 访问 https://github.com/muidea/skill-hub
- 点击 "Fork" 按钮创建个人副本

#### 2. 创建功能分支
```bash
git clone https://github.com/your-username/skill-hub.git
cd skill-hub

# 创建功能分支
git checkout -b feature/amazing-feature
```

#### 3. 开发实现
```bash
# 实现功能
# 添加测试
# 更新文档

# 提交更改
git add .
git commit -m "Add amazing feature"

# 保持分支同步
git fetch upstream
git rebase upstream/master
```

#### 4. 推送到分支
```bash
git push origin feature/amazing-feature
```

#### 5. 创建Pull Request
- 访问你的GitHub仓库
- 点击 "Compare & pull request"
- 填写PR描述，包括：
  - 功能说明
  - 测试情况
  - 相关Issue
- 等待代码审查

### 开发要求

#### 代码风格
- 遵循Go官方代码风格
- 使用 `go fmt` 格式化代码
- 使用有意义的变量和函数名
- 添加必要的注释和文档

#### 测试要求
- 新功能必须包含测试
- 修复bug时添加回归测试
- 保持测试覆盖率不降低
- 使用表格驱动测试（TDT）

#### 文档要求
- 更新相关文档（README、代码注释等）
- 添加使用示例
- 更新CHANGELOG（如果适用）

#### 兼容性要求
- 保持向后兼容性
- 如需破坏性更改，提供迁移指南
- 考虑不同平台和环境的兼容性

### 代码审查

#### 审查要点
1. **功能正确性**: 实现是否符合需求
2. **代码质量**: 是否遵循代码规范
3. **测试覆盖**: 是否有足够的测试
4. **性能影响**: 是否影响系统性能
5. **安全性**: 是否存在安全风险

#### 审查流程
1. 至少需要一名核心贡献者审查
2. 所有CI检查必须通过
3. 解决审查意见后重新提交
4. 审查通过后由维护者合并

## 架构设计

### 运行时与端口分层

项目工作区已统一收口到标准 `.agents/skills/<skill-id>/SKILL.md` 目录，不再维护按工具拆分的项目适配器（`internal/adapter/cleanup.go` 仅保留本地备份与临时文件清理 helper）。

- **双运行时切换**：CLI 命令优先通过 `internal/runtime/remote`（经 `internal/adapters/hubclient`）调用 `skill-hubd` HTTP API；daemon 不可用时回退至 `internal/runtime/local` 显式装配本地能力。
- **Block 与 Application Module 分层**：资源 owner（`internal/modules/blocks/{project_state,repository}`）与跨能力用例编排（`internal/modules/application/*`）通过 `internal/pkg/*port/` 窄接口和 typed EventHub 合同协作。
- **本机全局 Agent 目标**：`codex`、`opencode`、`claude`、`agy`、`workorch` 等宿主全局技能目录统一在 `internal/modules/application/global/service/global.go` 中探测、解析和同步。

### 技能引擎

技能引擎负责加载、解析和管理技能：

```go
type SkillManager struct {
    skillsDir string
}

func (m *SkillManager) LoadSkill(skillID string) (*spec.Skill, error)
func (m *SkillManager) GetSkillPrompt(skillID string) (string, error)
func (m *SkillManager) LoadAllSkills() ([]*spec.Skill, error)
```

### 状态管理

状态管理跟踪项目中的技能启用状态：

```go
type StateManager struct {
    // 封装文件系统与 ~/.skill-hub/state.json 读写
}

func (m *StateManager) AddSkillToProjectWithSource(projectPath, skillID, version, sourceRepository string, variables map[string]string) error
func (m *StateManager) RemoveSkillFromProject(projectPath, skillID string) error
func (m *StateManager) GetProjectSkills(projectPath string) (map[string]spec.SkillVars, error)
func (m *StateManager) FindProjectByPath(path string) (*spec.ProjectState, error)
```

## 扩展开发

### 扩展全局 Agent 目标与内部模块

项目级工作区统一使用 `.agents/skills/`，不再新增按工具拆分的项目适配器。

#### 扩展本机全局 Agent 目标
在 `internal/modules/application/global/service/global.go` 中按既有模式扩展（当前支持 `codex`、`opencode`、`claude`、`agy`、`workorch`，参见 `docs/Skill Hub - AGY 专项支持设计文档.md` 与 `docs/Skill Hub - WorkOrch 专项支持设计文档.md`）：
1. 在 `DetectAgents` 的候选列表与探测分支中添加新目标（基于明确的环境变量、配置项、特有目录或可执行文件探测）。
2. 在 `ResolveAgent` 与名称归一化逻辑中定义目标技能目录解析规则。
3. 在 `internal/modules/application/global/service/global_test.go` 中补充单元测试，并在 `internal/modules/application/upgrade/service/upgrade_test.go` 中扩展升级隔离断言。

#### 新增 Block、Application Module 或协议适配器
- **资源 owner Block**：放入 `internal/modules/blocks/<name>/`（`biz/`、`pkg/`、`service/`、`module.go`），在 `internal/pkg/<name>port/` 定义窄接口与稳定 DTO。
- **跨能力 Application Module**：放入 `internal/modules/application/<name>/`；如需暴露 daemon HTTP 接口，在 `internal/modules/application/httpapi/` 注册（由 `daemonapi` 挂载），并在 `internal/adapters/hubclient/` 与 `internal/runtime/remote/` 补充对应调用。
- **协议适配器**：放入 `internal/adapters/<name>/`。

### 添加新命令

#### 1. 创建命令文件
```bash
touch internal/clis/skill-hub/newcmd.go
touch internal/clis/skill-hub/newcmd_test.go
```

#### 2. 实现命令逻辑
```go
package cli

import (
    "github.com/spf13/cobra"
)

func NewNewCmd() *cobra.Command {
    cmd := &cobra.Command{
        Use:   "newcmd",
        Short: "新命令描述",
        RunE: func(cmd *cobra.Command, args []string) error {
            // 命令逻辑
        },
    }
    
    // 添加标志
    cmd.Flags().String("flag", "", "标志说明")
    
    return cmd
}
```

#### 3. 注册命令
```go
// 在 internal/clis/skill-hub/root.go 的 init() 中注册
rootCmd.AddCommand(NewNewCmd())
```

## 性能优化

### 性能基准测试

```bash
# 运行基准测试
go test -bench=. -benchmem ./...

# 性能分析
go test -cpuprofile=cpu.out -memprofile=mem.out ./...
go tool pprof cpu.out
```

### 优化建议

1. **缓存技能加载结果**
2. **批量文件操作**
3. **减少内存分配**
4. **并发处理独立任务**

## 安全考虑

### 安全最佳实践

1. **输入验证**: 验证所有用户输入
2. **文件权限**: 设置适当的文件权限
3. **路径遍历**: 防止路径遍历攻击
4. **敏感信息**: 不记录敏感信息

### 安全测试

```bash
# 运行安全检查
go vet ./...
gosec ./...

# 依赖安全检查
go list -m all | grep -E "(vulnerability|CVE)"
```

## 故障排除

### 常见开发问题

#### 1. 测试失败
```bash
# 清理测试缓存
go clean -testcache

# 运行单个测试
go test -v -run TestSpecificFunction
```

#### 2. 构建失败
```bash
# 清理构建缓存
go clean -cache

# 更新依赖
go mod tidy
go mod download
```

#### 3. 依赖冲突
```bash
# 查看依赖图
go mod graph

# 更新到最新版本
go get -u ./...
```

### 调试技巧

```bash
# 使用delve调试
dlv debug ./application/skill-hub/cmd

# 添加调试日志
import "log"
log.Printf("Debug: %v", value)

# 使用pprof分析
import _ "net/http/pprof"
go func() {
    log.Println(http.ListenAndServe("localhost:6060", nil))
}()
```

## 资源链接

- [Go官方文档](https://golang.org/doc/)
- [Cobra CLI框架](https://github.com/spf13/cobra)
- [GitHub Actions文档](https://docs.github.com/en/actions)
- [语义化版本控制](https://semver.org/)

## 获取帮助

- 查看 [GitHub Issues](https://github.com/muidea/skill-hub/issues)
- 加入讨论
- 阅读 [INSTALLATION.md](INSTALLATION.md) 获取使用指南
- 返回主文档 [README.md](README.md)
