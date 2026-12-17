#!/bin/bash
set -euo pipefail
: "${LYNUXS_WORKSPACE:?Set the task workspace}"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
export CI=true DO_NOT_TRACK=1 LYNXUS_PRO_TELEMETRY_ENABLED=false
export npm_config_registry="${LYNUXS_NPM_REGISTRY:-https://registry.npmjs.org}"
export NPM_CONFIG_REGISTRY="$npm_config_registry"
export npm_config_replace_registry_host=always
export pnpm_config_registry="$npm_config_registry"
export pnpm_config_network_concurrency=8
export pnpm_config_fetch_timeout=60000 pnpm_config_fetch_retries=2
export pnpm_config_state_dir="$LYNUXS_WORKSPACE/cache/pnpm-state"
export NPM_CONFIG_USERCONFIG="$LYNUXS_WORKSPACE/tools/empty.npmrc"
export npm_config_fetch_timeout=60000 npm_config_fetch_retries=2
export npm_config_cache="${CI_PROJECT_DIR:-$LYNUXS_WORKSPACE}/.ci-download-cache/npm"
export pnpm_config_store_dir="$LYNUXS_WORKSPACE/cache/pnpm-store"
export pnpm_config_cache_dir="$LYNUXS_WORKSPACE/cache/pnpm-metadata"
export ELECTRON_CACHE="${CI_PROJECT_DIR:-$LYNUXS_WORKSPACE}/.ci-download-cache/electron"
export ELECTRON_BUILDER_CACHE="${CI_PROJECT_DIR:-$LYNUXS_WORKSPACE}/.ci-download-cache/electron-builder"
export XDG_CACHE_HOME="$LYNUXS_WORKSPACE/cache/xdg"
export TMPDIR="$LYNUXS_WORKSPACE/tmp/"
export VP_HOME="$LYNUXS_WORKSPACE/tools/vp"
export CARGO_HOME="${CI_PROJECT_DIR:-$LYNUXS_WORKSPACE}/.ci-download-cache/cargo"
export RUSTUP_HOME="${CI_PROJECT_DIR:-$LYNUXS_WORKSPACE}/.ci-download-cache/rustup"
export RUSTUP_DIST_SERVER="${RUSTUP_DIST_SERVER:-https://rsproxy.cn}"
export RUSTUP_UPDATE_ROOT="${RUSTUP_UPDATE_ROOT:-https://rsproxy.cn/rustup}"
mkdir -p "$TMPDIR" "$LYNUXS_WORKSPACE/tools" "$npm_config_cache"
touch "$NPM_CONFIG_USERCONFIG"
case "$(uname -sm)" in
  'Darwin arm64') node_target=darwin-arm64 ;;
  'Darwin x86_64') node_target=darwin-x64 ;;
  'Linux aarch64') node_target=linux-arm64 ;;
  'Linux x86_64') node_target=linux-x64 ;;
  *) exit 1 ;;
esac
node_version=$(python3 -c 'import json; print(json.load(open("package.json"))["engines"]["node"])')
node_archive="node-v${node_version}-${node_target}.tar.gz"
download_with_resume() {
  curl --fail --location --show-error \
    --continue-at - \
    --retry 5 --retry-all-errors --retry-delay 2 --retry-max-time 900 \
    --connect-timeout 20 --speed-time 30 --speed-limit 1024 \
    "$1" -o "$2"
}
node_cache="${CI_PROJECT_DIR:-$LYNUXS_WORKSPACE}/.ci-download-cache/node"
node_dist="${LYNUXS_NODE_DIST_URL:-https://npmmirror.com/mirrors/node}"
mkdir -p "$node_cache"
download_with_resume "$node_dist/v${node_version}/SHASUMS256.txt" "$TMPDIR/SHASUMS256.txt"
node_checksum=$(awk -v name="$node_archive" '$2 == name { print $1 }' "$TMPDIR/SHASUMS256.txt")
[[ "$node_checksum" =~ ^[0-9a-f]{64}$ ]]
if [ -f "$node_cache/$node_archive" ] && ! printf '%s  %s\n' "$node_checksum" "$node_cache/$node_archive" | shasum -a 256 -c -; then
  rm -f -- "$node_cache/$node_archive"
fi
if [ ! -f "$node_cache/$node_archive" ]; then
  download_with_resume "$node_dist/v${node_version}/${node_archive}" "$node_cache/$node_archive"
fi
printf '%s  %s\n' "$node_checksum" "$node_cache/$node_archive" | shasum -a 256 -c -
tar -xzf "$node_cache/$node_archive" -C "$LYNUXS_WORKSPACE/tools"
export PATH="$LYNUXS_WORKSPACE/tools/node-v${node_version}-${node_target}/bin:$LYNUXS_WORKSPACE/tools/npm/bin:$PATH"
# pnpm's install script replaces its placeholder with the native executable.
# electron-builder spawns pnpm directly, so a shell-only fallback is insufficient.
npm install --registry="$npm_config_registry" --prefix "$LYNUXS_WORKSPACE/tools/npm" --no-audit --no-fund --ignore-scripts=false pnpm@12.14.0
export PATH="$LYNUXS_WORKSPACE/tools/npm/node_modules/.bin:$PATH"
node -e 'const r = require("node:child_process").spawnSync("pnpm", ["--version"], { stdio: "inherit" }); if (r.error) throw r.error; process.exit(r.status ?? 1);'
# Vite+ 1.8 dispatches to the explicitly installed package manager on PATH.
export VP_ENV_FORBIDDEN=1
if [ "${CI_JOB_NAME:-}" = build-android ]; then
  (
    cp package.json "$LYNUXS_WORKSPACE/package.json.original"
    trap 'cp "$LYNUXS_WORKSPACE/package.json.original" package.json' EXIT
    node -e 'const fs = require("fs"); const p = JSON.parse(fs.readFileSync("package.json")); p["enriched-markdown"] = { enableCodeHighlight: false, enableMath: false }; fs.writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");'
    pnpm install --frozen-lockfile --registry "$npm_config_registry"
  )
else
  pnpm install --frozen-lockfile --registry "$npm_config_registry"
fi
export PATH="$PWD/node_modules/.bin:$PATH"
