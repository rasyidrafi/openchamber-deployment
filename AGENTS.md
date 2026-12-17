# Repository instructions

- Keep the `openchamber` submodule clean and pinned to an upstream release commit. Never commit generated `.upstream` or `release` output.
- Patches must stay as small as possible and apply to the clean upstream tag. Put new adapter code and tests in `self-host/agent-tool/` overlays rather than growing the patches.
- Limit every build and Vitest run to at most 10 GB of memory. Enforce the limit on the actual build or test processes; use a lower limit when practical. Do not run an unbounded build or Vitest process.

## Local verification: targeted only

- Locally, run `tests/deployment.sh`, `scripts/prepare-upstream --check`, the targeted server checks (`bun run --cwd packages/web type-check:server` and the two agent-tool Vitest files) and `scripts/build-release` when touching the package. Do not run whole-repo test suites locally.
- Leave full-repo verification to CI (`build.yml` / `scripts/verify`). If a full local check is unavoidable, say so before running it and keep it inside the 10 GB cap.
- The upstream `@openchamber/web` version must match the release tag base (`vX.Y.Z-oc.N` ↔ `X.Y.Z+oc.N`); `scripts/build-release` enforces this.
