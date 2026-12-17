#!/usr/bin/env bash
# Run from the repository root after installing the locked desktop dependencies.
set -euo pipefail
dist=${LYNXUS_PRO_MAS_ELECTRON_DIST:?missing MAS distribution directory}
mkdir -p "$dist"
version=$(node -p 'require("./apps/desktop/node_modules/electron/package.json").version')
for arch in x64 arm64; do
  archive="electron-v$version-mas-$arch.zip"
  digest=$(node -p 'require("./apps/desktop/node_modules/electron/checksums.json")[process.argv[1]]' "$archive")
  [[ "$digest" =~ ^[0-9a-f]{64}$ ]]
  verified=false
  for base in "https://cdn.npmmirror.com/binaries/electron/v$version" "https://github.com/electron/electron/releases/download/v$version"; do
    if curl --fail --location --silent --show-error --connect-timeout 20 --max-time 1200 --retry 2 \
      "$base/$archive" --output "$dist/$archive.part" &&
      (cd "$dist" && printf '%s  %s\n' "$digest" "$archive.part" | shasum -a 256 -c -); then
      mv "$dist/$archive.part" "$dist/$archive"
      verified=true
      break
    fi
  done
  if [ "$verified" != true ]; then
    echo "Could not download and verify $archive" >&2
    exit 1
  fi
done
