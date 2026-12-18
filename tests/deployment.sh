#!/usr/bin/env bash
# No network requests, live credentials, or changes to the deployment checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
bash -n install.sh scripts/build-release scripts/prepare-upstream scripts/sync-upstream
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -r scripts self-host install.sh "$work/"
cd "$work"
unset OPENCHAMBER_SOURCE_DIR OPENCHAMBER_DEPLOY_LOCK_HELD OPENCHAMBER_SKIP_INSTALL
reject() {
  if "$@" > output.log 2>&1; then
    echo "Unexpected success: $*" >&2
    exit 1
  fi
}

# A small local origin with two releases, a prerelease and a conflicting main.
git init -q -b main origin
git -C origin config user.name 'Deployment test'
git -C origin config user.email 'test@example.invalid'
mkdir -p origin/packages/web/server/lib/agent-tool origin/packages/web
echo '{"name":"@openchamber/web","version":"1.0.0"}' > origin/packages/web/package.json
echo original > origin/packages/web/server/lib/agent-tool/runtime.ts
git -C origin add .
git -C origin commit -qm initial
git -C origin tag v1.0.9
git -C origin commit --allow-empty -qm release
git -C origin tag v1.0.10
echo changed > origin/packages/web/server/lib/agent-tool/runtime.ts
git -C origin commit -qam incompatible
git -C origin tag v1.1.0-rc.1
git clone --quiet --no-tags origin openchamber

# Replace the real patches and overlays with tiny fixtures that apply here.
rm -rf self-host/agent-tool patches
mkdir -p self-host/agent-tool patches
echo 'export const overlay = true;' > self-host/agent-tool/compact-control.ts
previous=original
for patch in compact-control-tool own-release; do
  cat > "patches/$patch.patch" <<PATCH
--- a/packages/web/server/lib/agent-tool/runtime.ts
+++ b/packages/web/server/lib/agent-tool/runtime.ts
@@ -1 +1 @@
-$previous
+$patch
PATCH
  previous=$patch
done
cat > patches/remote-machines.patch <<'PATCH'
--- /dev/null
+++ b/packages/web/server/lib/agent-tool/remote.ts
@@ -0,0 +1 @@
+remote-machines
PATCH

scripts/sync-upstream v1.0.9
cp .upstream/.openchamber-source.json before
scripts/sync-upstream --check stable
cmp before .upstream/.openchamber-source.json
[[ $(git -C openchamber describe --tags --exact-match) == v1.0.9 ]]
node -e 'const s=require("./.upstream/.openchamber-source.json"); if(s.upstreamVersion!=="1.0.0"||s.tag!=="v1.0.9") process.exit(1)'
[[ $(cat .upstream/packages/web/server/lib/agent-tool/runtime.ts) == own-release ]]
[[ $(cat .upstream/packages/web/server/lib/agent-tool/compact-control.ts) == 'export const overlay = true;' ]]
[[ $(cat .upstream/packages/web/server/lib/agent-tool/remote.ts) == remote-machines ]]
scripts/sync-upstream
scripts/prepare-upstream
[[ $(git -C openchamber describe --tags --exact-match) == v1.0.10 ]]
node -e 'require("node:assert/strict").equal(require("./.upstream/.openchamber-source.json").upstreamVersion, "1.0.0")'
[[ $(cat .upstream/packages/web/server/lib/agent-tool/runtime.ts) == own-release ]]
[[ -z $(git -C openchamber status --porcelain) ]]
cp .upstream/.openchamber-source.json before

# A failing patch leaves the pin and the generated tree unchanged.
reject scripts/sync-upstream main
grep -q 'patch failed' output.log
cmp before .upstream/.openchamber-source.json
[[ $(git -C openchamber describe --tags --exact-match) == v1.0.10 ]]

# Upstream supplying one of our overlay files must be reconciled first.
git -C origin checkout -q main
echo original > origin/packages/web/server/lib/agent-tool/runtime.ts
echo 'export const overlay = "upstream";' > origin/packages/web/server/lib/agent-tool/compact-control.ts
git -C origin add .
git -C origin commit -qm 'add compact-control'
git -C origin tag v1.0.11
reject scripts/sync-upstream v1.0.11
grep -q 'Upstream now supplies compact-control.ts' output.log
cmp before .upstream/.openchamber-source.json
rm origin/packages/web/server/lib/agent-tool/compact-control.ts
git -C origin add -A
git -C origin commit -qm 'remove compact-control'
git -C origin tag v1.0.12

# A dirty checkout is refused before anything is generated.
touch openchamber/uncommitted
reject scripts/sync-upstream v1.0.12
grep -q 'uncommitted changes' output.log
rm openchamber/uncommitted

scripts/sync-upstream v1.0.12
[[ $(node -p 'require("./.upstream/.openchamber-source.json").tag') == v1.0.12 ]]
echo 'Deployment script checks passed.'
