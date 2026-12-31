# skill-hub

[简体中文](README.md) | English

`skill-hub` is a skill lifecycle management tool for AI coding tools. It uses Git repositories to manage reusable prompts, scripts, and workflow instructions, and distributes those skills to project workspaces or machine-global agent skills directories.

[![CI](https://github.com/muidea/skill-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/ci.yml)
[![Tests](https://github.com/muidea/skill-hub/actions/workflows/test.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/test.yml)
[![Release](https://github.com/muidea/skill-hub/actions/workflows/release.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/release.yml)

![skill-hub quickstart demo](docs/assets/demo.gif)

## Quick Start

Install, initialize, and see your first managed skill in three steps (zero external dependencies):

```bash
# 1. Install
curl -s https://raw.githubusercontent.com/muidea/skill-hub/master/scripts/install-latest.sh | bash

# 2. Initialize workspace & create your first skill in a project
skill-hub init && skill-hub create my-first-skill --description "Project coding guidelines"

# 3. Check managed status
skill-hub status
```

First result:

```text
检查技能状态...
项目路径: ~/my-project
启用技能数: 1

=== 技能状态 ===
ID             本地版本    状态
-------------------------
my-first-skill 1.0.0   ⚠️ modified
```

> Already have a Git skills repository? Run `skill-hub init <git-url>` instead. Existing users can upgrade via `skill-hub upgrade --check` / `skill-hub upgrade --yes`. See [INSTALLATION.md](INSTALLATION.md) for all installation methods, environment variables, and troubleshooting.

## What It Does

- **Multi-repository management**: Manage multiple Git skill repositories with listing, searching, syncing, and switching the default archive repository.
- **Project distribution**: Enable skills in a project and apply them to the standard `.agents/skills/` directory.
- **Drift detection & refresh**: Compare project copies against source repositories, detect local edits made on older versions, and refresh `Outdated` copies.
- **Safe feedback loop**: Push improved project skills back to the default repository while blocking stale workspace versions from overwriting newer repository content.
- **Machine-global skills**: Apply managed skills to machine-global agent skills directories for Codex, OpenCode, Claude, AGY, WorkOrch, and more.
- **Engineering audits**: Register existing skills, batch import, validate structure/links, detect duplicate copies, audit path portability, and generate refresh audit reports.
- **Standalone daemon & Web UI**: Provide `skill-hubd` as the unified local execution entry point for both the CLI and the built-in Web management UI.
- **Self-upgrade**: Check for and upgrade installed `skill-hub` and `skill-hubd` binaries from GitHub Releases.

## Common Workflows

### Multi-Repo Sync & Project Usage

```bash
skill-hub repo sync --json
skill-hub list
skill-hub search git

skill-hub use git-expert
skill-hub apply
skill-hub status
```

Refresh a single enabled skill:

```bash
skill-hub apply --pattern git-expert
skill-hub status --pattern git-expert
```

### Feed Project Improvements Back

```bash
skill-hub feedback --pattern git-expert --dry-run
skill-hub feedback --pattern git-expert --force
skill-hub push --dry-run --json
```

`feedback` only applies to the standard project workspace `.agents/skills/<id>`. For release-bundled or other batch skill directories, archive them with `import --archive --archive-only` rather than copying files manually into `~/.skill-hub/repositories/.../skills`. If `status` reports `ModifiedAgainstOutdatedRepo`, run `skill-hub apply --pattern <id>` first to refresh to the newer repository version, migrate the necessary edits, and then submit feedback.

### Machine-Global Skills

```bash
skill-hub use git-expert --global
skill-hub status --global
skill-hub apply --global --dry-run
skill-hub apply --global
```

`use --global` only records the desired state; `apply --global` refreshes the machine-global agent skills directories.

### Create, Register, Batch Import & Audit

Create and validate a new skill:

```bash
skill-hub create my-skill
skill-hub validate --pattern my-skill --links
skill-hub feedback --pattern my-skill --force
```

Register an existing project skill:

```bash
skill-hub register existing-skill
skill-hub validate --pattern existing-skill --fix
```

Batch import and archive:

```bash
skill-hub import .agents/skills --fix-frontmatter --archive --force
skill-hub import agent-skills --archive --archive-only --force
skill-hub repo rebuild-index
```

Check duplicate copies and path portability:

```bash
skill-hub dedupe . --canonical .agents/skills --json
skill-hub lint . --paths --project-root "$PWD" --json
```

## Agent and Automation Usage

CLI clients use `--json` uniformly: stdout emits only a single complete JSON document, progress and diagnostics go to stderr, and stdin is not read during execution. Callers should capture both streams separately and check the exit code; failures and partial failures preserve `command_error` in the result.

```bash
skill-hub init --json
skill-hub project register --request-id project-setup-001 --json
# Query with the original request ID if the reply was lost
skill-hub project register --query --request-id project-setup-001 --json
skill-hub register my-skill --json
skill-hub import .agents/skills --dry-run --json
skill-hub status --json
```

- `--json` does not automatically confirm deletions or overwrites (for example, removing a project skill requires `remove <id> --yes --json`). See the [CLI JSON Contract](docs/Skill-Hub命令规范.md#cli-json-调用合同) for the full specification, and the [e2e documentation](tests/e2e/README.md#cli-json-regression-selection) for regression cases.
- When `pull` encounters uncommitted changes, existing merge conflicts, or commit divergence, it emits diagnostics directly and exits non-zero without appending Usage (also exposed via `command_error.details.pull` under `--json`). `pull --force` stashes local edits and performs a fast-forward-only pull (`--force` is not yet supported over the service bridge). See the [pull command](docs/Skill-Hub命令规范.md#413-pull---从远程仓库拉取最新技能) for details.
- `project register [path]` explicitly registers an empty project; `--request-id` replays the original receipt for the same path within the same Hub home and returns `REQUEST_CONFLICT` for a different path. `--query` reads receipts across directories (`REQUEST_NOT_FOUND` if missing), stored under `${SKILL_HUB_HOME:-~/.skill-hub}/project-registrations/`. See [Empty Project Registration and Request Receipts](docs/Skill-Hub命令规范.md#42-project-register---空项目登记与请求回执) for details.

## Local Daemon and Web UI

Start the local daemon:

```bash
skill-hubd
```

By default it listens on `http://127.0.0.1:5525` (`/` serves the read-only skill catalog, `/admin.html` serves the repository and project workspace console):

![skill-hub Web UI](docs/assets/webui.png)

Register the daemon as a current-user systemd service on Linux:

```bash
skill-hubd service install --port 5525
skill-hubd service status
skill-hubd service restart
```

`skill-hubd service` manages a systemd user unit; the removed `skill-hub serve` command and `~/.skill-hub/services.json` are no longer used.

## Documentation

- [Installation and Usage Guide](INSTALLATION.md)
- [Command Specification](docs/Skill-Hub命令规范.md)
- [Development Guide](DEVELOPMENT.md)

For historical release changes, see [GitHub Releases](https://github.com/muidea/skill-hub/releases). Release-note documents for the release workflow may remain in the repository, while the README only maintains long-lived entry documentation.

## Links

- [GitHub Repository](https://github.com/muidea/skill-hub)
- [Releases](https://github.com/muidea/skill-hub/releases)
- [Issues](https://github.com/muidea/skill-hub/issues)

## License

MIT License. See [LICENSE](LICENSE) for details.
