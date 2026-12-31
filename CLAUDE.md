# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

`skill-hub` is a Go CLI (`skill-hub`) and local daemon (`skill-hubd`) for managing the lifecycle of AI agent skills (Prompts, scripts, workflows). It uses Git repositories to distribute skills to project workspaces (`.agents/skills/`) and to the host's global agent skills directory. See `README.md` for product behavior and `DEVELOPMENT.md` for the long-form architecture reference. Repository-level conventions (commit style, hooks, release process) live in `AGENTS.md` — read it first and follow it.

## Commands

Primary build / test / lint entry points (all routed through the Makefile):

```bash
make build           # build bin/skill-hub and bin/skill-hubd with version ldflags
make test            # go test ./... --count 1
make test-pkg PKG=./internal/clis/skill-hub    # one Go package, verbose
make test-coverage   # coverage.out, then `make coverage-html` for HTML
make lint            # gofmt -d, go vet, staticcheck (if installed)
make clean           # remove bin/ and dist/
make install         # copy bin/skill-hub and bin/skill-hubd into ~/.local/bin/
make release-all VERSION=1.0.0     # cross-platform tar.gz + sha256 into dist/
```

Useful direct invocations:

```bash
go test -v -run TestCLIJSONServiceBridge ./internal/clis/skill-hub  # single test
go test ./internal/modules/application/project_apply/... -v          # one application module
go vet ./...
gofmt -d .                                          # format diff only
~/codespace/venv/bin/python3 -m pytest -p no:rerunfailures tests/e2e -c tests/e2e/pytest.ini
```

If the host has read-only `$HOME` caches, redirect Go/XDG caches to `/tmp` (see `AGENTS.md`).

## High-level architecture

The product runs as two binaries that share on-disk state: `skill-hub` (Cobra CLI client) and `skill-hubd` (the sole local daemon, HTTP API, Web UI, and framework service host; `skill-hub serve` is removed and must not be restored). When a local `skill-hubd` instance is reachable, CLI commands delegate via the runtime selector (`internal/clis/skill-hub/service_bridge.go` -> `internal/runtime/remote` -> `internal/adapters/hubclient`); otherwise they fall back to explicit in-process execution via `internal/runtime/local`. Both modes read/write the same on-disk state:

- `~/.skill-hub/` — global domain: repo config, local repo clones, default repo, global state/index/cache.
- `<project>/.agents/skills/` — project workspace: the skill content a project actually uses.

Source layout:

- `application/skill-hub/cmd/main.go` — Cobra CLI binary entry, calls `cli.Execute()`.
- `application/skill-hubd/cmd/main.go` — sole daemon, HTTP API, Web UI, and framework service host binary entry (`skill-hubd`, including `skill-hubd service ...`).
- `application/skill-validate/cmd/main.go` — standalone validator binary entry.
- `internal/clis/skill-hub/` — Cobra command set (`apply.go`, `use.go`, `feedback.go`, `repo.go`, etc.), rendering/JSON output, and `service_bridge.go` (runtime selector bridge delegating discovery to `internal/runtime/remote`).
- `internal/services/skill-hubd/` — daemon process lifecycle, config, version vars (`version.go`), and OS service management.
- `internal/runtime/{remote,local}/` — `remote` probes `skill-hubd` and calls HTTP APIs via `internal/adapters/hubclient`; `local` explicitly assembles in-process Blocks and Application Modules without starting HTTP.
- `internal/adapters/` — protocol adapters: `hubclient` (HTTP client for `skill-hubd`) and `remotesearch` (remote skill search). (`internal/adapter/cleanup.go` only retains local backup/temp file cleanup helpers; per-agent project adapters were removed.)
- `internal/initiators/routeregistry/` — framework initiator owning the HTTP route registry for `skill-hubd`.
- `internal/modules/blocks/` — framework resource-owner Blocks (`project_state`, `repository`), each split into `biz/`, `pkg/`, `service/` + `module.go` and communicating via typed EventHub contracts.
- `internal/modules/application/` — cross-owner workflow and inbound HTTP/UI Application Modules (`daemonapi`, `global`, `httpapi`, `project_apply`, `project_feedback`, `project_inventory`, `project_lifecycle`, `project_status`, `project_use`, `upgrade`, `webui`), with shared EventHub base biz helpers in `internal/modules/base/biz/`.
- `internal/pkg/*port/` — narrow owner boundaries and stable DTOs (`configport`, `gitport`, `globalport`, `projectlifecycleport`, `projectport`, `projectstateport`, `repositoryport`, `skillport`, `upgradeport`, plus `skillhubdbootstrap`).
- `internal/multirepo/`, `internal/state/`, `internal/config/`, `internal/git/`, `internal/template/`, `internal/engine/`, `internal/utils/`, `internal/testutils/` — supporting local subsystems.
- `pkg/spec/` — public data structures (`Skill`, `SkillMetadata`, search types). Treat this as the contract surface for any cross-package skill data.
- `pkg/errors/` — `AppError` with stable `ErrorCode` constants. Use these codes everywhere instead of ad-hoc `errors.New`; CLI rendering and tests rely on them.
- `agent-skills/` — bundled agent workflow skills (not Go code): `skill-hub-workflow`, `skill-hub-project-usage`, `skill-hub-skill-authoring`. They are also shipped inside release tarballs (see `make release-all`).
- `tests/e2e/` — Python pytest scenarios. Each `test_*.py` exercises a CLI workflow end-to-end against a fresh temp workspace; see `tests/e2e/pytest.ini` and `conftest.py` for fixtures.
- `scripts/` — release script (`create-release.sh`) and Go tests for it, plus install/upgrade shell scripts.

### Boundaries to respect

- `create` and project-local `remove` only operate on the local project workspace (not service-backed); `validate` checks local project workspace content (and can bridge to `skill-hubd` when available); `remove --global` manages host global agent directories and can bridge to `skill-hubd`.
- `feedback` only archives into the **default** repository; the outdated-repo guard in `internal/clis/skill-hub/feedback.go` and `internal/modules/application/project_feedback/service/project_feedback.go` blocks feedback when the workspace skill is older than the repo copy, prompting the user to `apply` first.
- `use` records the source repository; `apply` / `status` always resolve skills through that source.
- `repo *` manages the multi-repo catalog; it is not a substitute for project workspace commands.
- `prune` only cleans dead project entries from `~/.skill-hub/state.json`. It never creates or restores project state.
- New CLI flags use kebab-case (`--dry-run`, `--skip-agent-skills`); exported Go names stay exported-PascalCase, unexported helpers stay camelCase.

### Build-time version injection

`internal/clis/skill-hub/root.go` and `internal/services/skill-hubd/version.go` define `version`, `commit`, `date` package vars. The Makefile injects them via `-ldflags` from the `LDFLAGS` variable; `make build` defaults to `VERSION=dev` and the current short SHA. To bake a real release version, pass `VERSION=x.y.z` to `make build` or `make release-all`.

## Commit and release rules (from `AGENTS.md`)

- Conventional Commit prefixes only: `feat:`, `fix:`, `docs:`, `test:`, `ci:` (and similar). Keep commits scoped; include docs/tests with behavior changes.
- Never add `Co-Authored-By: Claude ...` (or any AI co-author trailer) to commit messages. The repo's `commit-msg` hook (`.githooks/commit-msg`) strips them — but do not rely on the hook, just don't write them.
- Never commit secrets or any local `~/.skill-hub` state.
- Never create release tags by hand. The only supported release path is `./scripts/create-release.sh --version X.Y.Z --from vA.B.C --yes`, which runs tests, builds, writes release notes, and pushes both the branch and tag consistently.
- User-facing release changes go under `docs/release-notes-vX.Y.Z-*.md` before tagging.
- PR descriptions should state the user-visible change, list the validation commands you ran, link related issues, and include screenshots only for Web UI changes.

## Adding things

- **New global agent target**: project workspaces are unified on `.agents/skills/` (no per-agent project adapters). To add a global host agent target (currently `codex`, `opencode`, `claude`, `agy`, `workorch`), extend `DetectAgents`, `ResolveAgent`, and name normalization in `internal/modules/application/global/service/global.go` (plus tests in `global_test.go` and upgrade isolation checks in `internal/modules/application/upgrade/service/upgrade_test.go`; see `docs/Skill Hub - AGY 专项支持设计文档.md` and `docs/Skill Hub - WorkOrch 专项支持设计文档.md`).
- **New cobra command**: add `internal/clis/skill-hub/<name>.go` + `<name>_test.go`, wire it into `rootCmd.AddCommand(...)` in `internal/clis/skill-hub/root.go`'s `init()`. Route business operations through focused ports/runtime (`internal/runtime/remote` via `service_bridge.go` when `skill-hubd` is available, falling back to `internal/runtime/local`).
- **New Block or Application Module**: place single-resource owners under `internal/modules/blocks/<name>/` (`biz/`, `pkg/`, `service/`, `module.go`) with narrow ports in `internal/pkg/<name>port/`; place cross-owner workflows under `internal/modules/application/<name>/`. Expose daemon HTTP endpoints via `internal/modules/application/httpapi/` (mounted by `daemonapi`) and wire client/remote methods in `internal/adapters/hubclient/` and `internal/runtime/remote/`.
- **New test**: prefer table-driven tests in `*_test.go` next to the code under test, use `t.TempDir()` for FS isolation, and avoid network unless the scenario explicitly requires it. E2E Python tests go under `tests/e2e/test_<scenario>.py`.
