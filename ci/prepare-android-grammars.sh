#!/usr/bin/env bash
set -euo pipefail
module="$PWD/apps/mobile/node_modules/react-native-enriched-markdown"
vendor="$module/cpp/highlight/vendor"
if [ -f "$vendor/grammars/.stamp" ] && [ -f "$vendor/tree-sitter/src/lib.c" ]; then
  exit 0
fi

manifest="$module/cpp/highlight/grammar-versions.json"
src="$LYNUXS_WORKSPACE/cache/tree-sitter"
mkdir -p "$src"
url=$(node -p 'require(process.argv[1]).runtime.tarball' "$manifest")
digest=$(node -p 'require(process.argv[1]).runtime.sha256' "$manifest")
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
[[ "$url" =~ ^https://github.com/([[:alnum:]_.-]+/[[:alnum:]_.-]+)/archive/refs/tags/([[:alnum:]_.-]+)\.tar\.gz$ ]]
direct="https://codeload.github.com/${BASH_REMATCH[1]}/tar.gz/refs/tags/${BASH_REMATCH[2]}"
curl_args=(--fail --location --silent --show-error --connect-timeout 10)
if ! curl "${curl_args[@]}" --max-time 45 "$direct" -o "$src/runtime.tgz"; then
  curl "${curl_args[@]}" --retry 3 --retry-all-errors --max-time 240 \
    "https://proxy-cf.dalutone.cn/${url#https://}" -o "$src/runtime.tgz"
fi
(cd "$src" && printf '%s  runtime.tgz\n' "$digest" | shasum -a 256 -c -)
tar -xzf "$src/runtime.tgz" -C "$src" --strip-components 1
for attempt in 1 2 3; do
  if node "$module/vendor-grammars.mjs" --from-npm --runtime-src "$src/lib" --manifest "$manifest" --vendor-dir "$vendor"; then
    break
  fi
  if [ "$attempt" -eq 3 ]; then
    exit 1
  fi
done
test -f "$vendor/grammars/.stamp"
test -f "$vendor/tree-sitter/src/lib.c"
