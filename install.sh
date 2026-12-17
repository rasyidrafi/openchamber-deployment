#!/usr/bin/env bash
# OpenChamber deployment installer.
# Usage: curl -fsSL https://raw.githubusercontent.com/rasyidrafi/openchamber-deployment/main/install.sh | bash
#
# Installs the patched @openchamber/web tarball from this repository's GitHub
# Releases. OPENCHAMBER_VERSION (for example 2.10.2-oc.1) pins a release;
# without it the latest release is installed.
set -euo pipefail

REPO="${OPENCHAMBER_DEPLOY_REPO:-rasyidrafi/openchamber-deployment}"
RELEASE="${OPENCHAMBER_VERSION:-latest}"
BIN_NAME="openchamber"
MIN_NODE_MAJOR=24
MIN_NODE_MINOR=14
MIN_NODE_VERSION="$MIN_NODE_MAJOR.$MIN_NODE_MINOR"

info() { echo -e "\033[0;34minfo\033[0m  $1"; }
success() { echo -e "\033[0;32msuccess\033[0m  $1"; }
error() { echo -e "\033[0;31merror\033[0m  $1"; }

if [[ "$RELEASE" == "latest" ]]; then
  BASE_URL="https://github.com/$REPO/releases/latest/download"
else
  BASE_URL="https://github.com/$REPO/releases/download/v${RELEASE#v}"
fi

command_exists() { command -v "$1" >/dev/null 2>&1; }

node_ok() {
  command_exists node || return 1
  local version major minor
  version=$(node -v 2>/dev/null || true)
  version=${version#v}
  [[ "$version" =~ ^([0-9]+)\.([0-9]+) ]] || return 1
  major=${BASH_REMATCH[1]}
  minor=${BASH_REMATCH[2]}
  [ "$major" -gt "$MIN_NODE_MAJOR" ] || { [ "$major" -eq "$MIN_NODE_MAJOR" ] && [ "$minor" -ge "$MIN_NODE_MINOR" ]; }
}

if ! node_ok; then
  error "Node.js $MIN_NODE_VERSION+ is required but not found."
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
tarball="$work/openchamber-web.tgz"
sums="$work/SHA256SUMS"

info "Downloading OpenChamber ($RELEASE) from $REPO..."
if command_exists curl; then
  curl -fsSL "$BASE_URL/openchamber-web.tgz" -o "$tarball"
  curl -fsSL "$BASE_URL/SHA256SUMS" -o "$sums"
elif command_exists wget; then
  wget -q "$BASE_URL/openchamber-web.tgz" -O "$tarball"
  wget -q "$BASE_URL/SHA256SUMS" -O "$sums"
else
  error "curl or wget is required."
  exit 1
fi

expected=$(awk '$2 == "openchamber-web.tgz" { print $1 }' "$sums")
if [[ -z "$expected" ]]; then
  error "SHA256SUMS has no entry for openchamber-web.tgz."
  exit 1
fi
if command_exists sha256sum; then
  actual=$(sha256sum "$tarball" | awk '{ print $1 }')
else
  actual=$(shasum -a 256 "$tarball" | awk '{ print $1 }')
fi
if [[ "$actual" != "$expected" ]]; then
  error "Checksum mismatch for openchamber-web.tgz."
  exit 1
fi

if command_exists npm; then
  info "Installing with npm globally..."
  npm install -g --no-audit --no-fund "$tarball"
elif command_exists bun; then
  info "Installing with bun globally..."
  bun add -g "$tarball"
elif command_exists pnpm; then
  info "Installing with pnpm globally..."
  pnpm add -g --allow-build=msgpackr-extract --allow-build=node-pty "$tarball" 2>/dev/null \
    || pnpm add -g "$tarball"
elif command_exists yarn; then
  info "Installing with yarn globally..."
  yarn global add "$tarball"
else
  error "No package manager found (npm, bun, pnpm, or yarn)."
  exit 1
fi

if command_exists "$BIN_NAME"; then
  success "OpenChamber $(openchamber --version 2>/dev/null || echo installed). Restart any running OpenChamber service to use it."
else
  error "The openchamber binary is not on PATH after install."
  exit 1
fi
