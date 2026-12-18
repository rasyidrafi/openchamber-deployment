# openchamber-deployment

Self-hosted, patched [OpenChamber](https://github.com/openchamber/openchamber) web/CLI package with its own GitHub Releases and installer. The clean `openchamber` submodule pins the exact upstream commit (currently `v2.10.2`). Patches, overlays, build scripts and the installer live in this repository.

## Install

Requires Node.js 24.14+. The `@openchamber/web` tarball bundles the matching OpenCode server, so no separate OpenCode CLI is needed.

```bash
curl -fsSL https://raw.githubusercontent.com/rasyidrafi/openchamber-deployment/main/install.sh | bash
openchamber --version   # e.g. 2.10.2+oc.1
```

Pin a release with `OPENCHAMBER_VERSION=2.10.2-oc.1` (the release tag without `v`). The installer downloads `openchamber-web.tgz` and `SHA256SUMS` from this repository's GitHub Releases, verifies the checksum and installs the tarball globally with npm (or bun/pnpm/yarn). The package name stays `@openchamber/web`, so existing paths, services and the `my-opencode` service checks keep working.

This build does **not** use upstream npm updates: `openchamber update` and the About update check report no update for `+oc.N` versions. Update by rerunning the installer after a new deployment release is published. On machines managed by [my-opencode](https://github.com/rasyidrafi/my-opencode), `openchamber:setup` should install this release tarball instead of `@openchamber/web` from npm.

## Patches

Only `@openchamber/web` is rebuilt: its CLI (`build/bin`), server (`build/server`), web UI (`dist`) and bundled OpenCode server ship in one tarball. Desktop, VS Code, mobile and the container image are not built here.

- [compact-control-tool.patch](patches/compact-control-tool.patch) shrinks the model-facing OpenChamber control tool family from 43 actions / 70 flat parameter properties (~20.7k schema chars) to:
  - `openchamber` — 21 ordinary actions with grouped `placement`, `options` and `filters` inputs (36 top-level parameter keys, ~14.2k chars).
  - `openchamber_lead` — 4 lead actions, shown only to sessions whose metadata has `openchamber.lead`.
  - `openchamber_pool` — 10 pool actions, shown to primary sessions and pool workers (`openchamber.poolId`), hidden from ordinary child/workflow sessions.
  - `openchamber_usage` — adds `usage.watch` for quota watches.

  The new tool names are registered in the chat UI (display name, icon, live status, tool presentation). `openchamber_lead` and `openchamber_pool` declare `options.permission: 'openchamber'`, so existing `openchamber` permission rules (including deny-all-plus-allow policies) cover them and no separate permission rows are needed; `openchamber_usage` keeps its own permission action. Settings → OpenChamber Tools keeps one toggle per capability: `Sessions and worktrees` covers `openchamber`, `openchamber_lead` and `openchamber_pool`; `Usage limits` covers `openchamber_usage`.

  The patch also removes the upstream `openchamber_report` tool and its per-turn status prompts from sessions another agent runs. Those sessions now end turns with their regular final answer; OpenChamber's existing dispatch-result delivery returns that answer to the parent session and wakes it, restoring the behavior from before upstream v2.9.0.

  The change is a thin adapter in the generated OpenCode plugin ([compact-control.ts](self-host/agent-tool/compact-control.ts) overlay plus hooks in `agent-tool/runtime.ts`). It maps new names and grouped inputs to the existing server handlers (`session.workState` → `session.track`/`session.markDone`, link remove → `session.unlink`, `wait.start` without source → `wait.list`, `folder.move` without folder → `folder.list`, `usage.watch` → `watch.start` quota mode), so server handlers, prompts and legacy action names remain compatible. `models.search` gains a `preferences` response from the same settings `models.list` read.
- [own-release.patch](patches/own-release.patch) makes `checkForUpdates()` treat `+oc.N` versions as non-updatable from upstream npm.
- [remote-machines.patch](patches/remote-machines.patch) gives paired machines the same project, file, Git, terminal, preview, provider/config and scheduled-task management as the hub, removes cross-boundary policy gates while keeping transport security and loop protection, and groups repositories across machines by Git repository identity.
- `self-host/agent-tool/` holds overlay files copied into the generated `.upstream` tree: the adapter and its unit tests.

`scripts/prepare-upstream` archives the clean submodule, applies the patches in order and copies the overlays; upstream files with the same name as an overlay fail the preparation so they can be reconciled first. `scripts/sync-upstream` selects the highest stable upstream tag by default. Keep the submodule clean and pinned to the upstream release commit.

## Build and release

```sh
scripts/sync-upstream v2.10.2   # fetch, prepare and pin the upstream release tag
RELEASE_VERSION=2.10.2+oc.1 scripts/build-release
```

`scripts/build-release` runs `bun install --frozen-lockfile` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`, sets `packages/web/package.json` to the release version, runs `bun run build:web`, packs with `bun pm pack` and writes `release/openchamber-web.tgz` plus `release/SHA256SUMS`.

Releases are published by [build.yml](.github/workflows/build.yml) on a `v*-oc.*` tag push (or `workflow_dispatch` with an existing `tag` input). The workflow checks out the pinned submodule, prepares the patched tree, builds only the `@openchamber/web` tarball, runs the targeted tests (`compact-control.test.js`, `runtime.test.js`), smoke-tests a global install and publishes the GitHub Release with `openchamber-web.tgz`, `SHA256SUMS` and `install.sh` using the GitHub CLI. Package versions use build metadata (`2.10.2+oc.1`) while git tags use `v2.10.2-oc.1`.

To publish a release, push the tag:

```sh
git tag v2.10.2-oc.1
git push origin main --tags
```

| Command | Effect |
| --- | --- |
| `scripts/sync-upstream --check [stable\|main\|vX.Y.Z]` | Fetch the target and verify patches and overlays in a temporary tree; leave the submodule and `.upstream` unchanged. |
| `scripts/sync-upstream [stable\|main\|vX.Y.Z]` | Switch the submodule to the target and rebuild `.upstream`. |
| `scripts/prepare-upstream [--check]` | Rebuild `.upstream` from the current submodule HEAD; `--check` leaves it unchanged. |
| `scripts/build-release` | Build and pack the patched `@openchamber/web` tarball into `release/`. |
| `scripts/verify` | Run deployment script tests, prepare, build, run targeted server tests and verify the tarball installs. Set `OPENCHAMBER_VERIFY_FAST=1` to only run the script tests and prepare. |
| `tests/deployment.sh` | Network-free checks of sync/prepare behavior against a temporary local origin. |

## Layout

| Path | Role |
| --- | --- |
| `openchamber/` | Clean upstream git submodule, pinned to the release commit. |
| `patches/` | Plain diffs applied to an archived upstream tree. |
| `self-host/agent-tool/` | Overlay files copied into `packages/web/server/lib/agent-tool/`. |
| `scripts/` | `prepare-upstream`, `sync-upstream`, `build-release`, `verify`, `lock.sh`. |
| `install.sh` | Public installer pointing at this repository's GitHub Releases. |
| `.github/workflows/build.yml` | CI build, tests, install smoke test and GitHub Release. |
| `.upstream/` | Generated patched tree (ignored). |
| `release/` | Generated tarball and checksum (ignored). |
