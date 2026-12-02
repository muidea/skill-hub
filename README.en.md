# skill-hub

[简体中文](README.md) | English

`skill-hub` is a skill lifecycle management tool for AI coding tools. It uses Git repositories to manage reusable prompts, scripts, and workflow instructions, and distributes those skills to project workspaces or machine-global agent skills directories.

[![CI](https://github.com/muidea/skill-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/ci.yml)
[![Tests](https://github.com/muidea/skill-hub/actions/workflows/test.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/test.yml)
[![Release](https://github.com/muidea/skill-hub/actions/workflows/release.yml/badge.svg)](https://github.com/muidea/skill-hub/actions/workflows/release.yml)

## What It Does

- Manage multiple skill repositories with listing, searching, syncing, and switching the default archive repository.
- Enable skills in a project and apply them to the standard `.agents/skills/` directory.
- Check whether project skills match their source repositories, detect local changes made against older versions, and refresh `Outdated` local copies.
- Feed improved skills from a project back to the default repository; when the workspace version is older than the repository version, feedback is blocked first to prevent stale copies from overwriting newer repository content.
- Enable managed skills in machine-global agent skills directories for tools such as Codex, OpenCode, and Claude.
- Support registering existing skills, batch importing, validation, duplicate copy detection, path portability auditing, and refresh audit reports.
- Provide a standalone `skill-hubd` daemon as the unified local execution entry point for both the CLI and Web management UI.
- Support checking for and upgrading an installed `skill-hub` binary from GitHub Releases.

## Installation

The one-line install script is recommended:

```bash
curl -s https://raw.githubusercontent.com/muidea/skill-hub/master/scripts/install-latest.sh | bash
```

Check the version after installation:

```bash
skill-hub --version
```

Existing users can check for and upgrade to the latest Release:

```bash
skill-hub upgrade --check
skill-hub upgrade --yes
```

For more installation methods, environment variables, and troubleshooting, see [INSTALLATION.md](INSTALLATION.md).

## Quick Start

Initialize inside the project directory where you want to use skills:

```bash
skill-hub init
```

Sync repositories and search for available skills:

```bash
skill-hub repo sync --json
skill-hub list
skill-hub search git
```

Enable and apply skills:

```bash
skill-hub use git-expert
skill-hub apply
skill-hub status
```

Refresh only a single enabled skill:

```bash
skill-hub apply --pattern git-expert
skill-hub status --pattern git-expert
```

Feed project improvements back to the default repository:

```bash
skill-hub feedback --pattern git-expert --dry-run
skill-hub feedback --pattern git-expert --force
skill-hub push --dry-run --json
```

`feedback` only applies to the standard project workspace `.agents/skills/<id>`. For release-bundled or other batch skill directories, archive them with `import --archive --archive-only` rather than copying files manually into `~/.skill-hub/repositories/.../skills`.

If `status` reports `ModifiedAgainstOutdatedRepo`, run `skill-hub apply --pattern <id>` first to refresh to the newer repository version, migrate the necessary edits onto the updated version, and then submit feedback.

## Agent and Automation Usage

CLI clients use `--json` uniformly: stdout emits only a single complete JSON document, progress and diagnostics are written to stderr, and stdin is not read during execution. Callers should capture both streams separately and check the exit code; failures and partial failures preserve `command_error` in the result.

```bash
skill-hub init --json
skill-hub project register --request-id project-setup-001 --json
# Query with the original request ID if the reply was lost
skill-hub project register --query --request-id project-setup-001 --json
skill-hub register my-skill --json
skill-hub import .agents/skills --dry-run --json
skill-hub status --json
```

`--json` does not automatically confirm deletions or overwrites; for example, removing a project skill requires `remove <id> --yes --json`. See the [CLI JSON Contract](docs/Skill-Hub命令规范.md#cli-json-调用合同) for the full specification, and the [e2e documentation](tests/e2e/README.md#cli-json-regression-selection) for regression cases and how to run them.

When `pull` encounters uncommitted changes, existing merge conflicts, or commit divergence, it displays the affected files, a diff preview, or both sets of commits directly and exits with a non-zero status without appending Usage. Paths also modified on the remote are only marked as potential conflicts, while existing merge conflicts show their conflict types and diffs separately. Automated callers can inspect the same diagnostics via `command_error.details.pull` from `pull --json`. `pull --force` automatically stashes changes and performs a fast-forward-only pull, returning `stash_ref`; it does not automatically restore local changes, nor does it resolve existing conflicts or commit divergence, and `--force` is not yet supported over the service bridge. See the [pull command](docs/Skill-Hub命令规范.md#413-pull---从远程仓库拉取最新技能) for details.

`project register [path]` explicitly registers an empty project without creating placeholder skills; re-registering an existing project preserves its skill state. Callers must store `--request-id` beforehand: within the same Hub home, repeating the same ID with the same absolute path replays the original receipt without re-executing, whereas the same ID with a different path returns `REQUEST_CONFLICT`. Receipts preserve the original request's `status`, `executed`, `finished`, and `result` (whether a new project was created, created directories, and the skill count at that time), and do not change with subsequent project modifications.

`--query` only reads the original receipt, can be queried from another directory, and does not require the target project or configuration file to still exist. A successful query exits with code 0, and callers must read `status` to determine whether the original request succeeded; if no receipt is found, `REQUEST_NOT_FOUND` is returned. When an abnormal interruption leaves no final receipt, `unknown` is returned with `executed` and `finished` set to `null`, and the same ID will not be re-executed. Receipts are stored under `${SKILL_HUB_HOME:-~/.skill-hub}/project-registrations/`; keep that directory and the original request ID to continue querying (requests unrecorded in v0.13.6 and earlier cannot be queried retroactively). See [Empty Project Registration and Request Receipts](docs/Skill-Hub命令规范.md#42-project-register---空项目登记与请求回执) for the detailed specification.

## Machine-Global Skills

If you want a skill to be globally available to agents on this machine, use `--global`:

```bash
skill-hub use git-expert --global
skill-hub status --global
skill-hub apply --global --dry-run
skill-hub apply --global
```

`use --global` only records the desired state; `apply --global` refreshes the machine-global agent skills directories.

## Common Workflows

Create a new skill:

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

Start the local service:

```bash
skill-hubd
```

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
