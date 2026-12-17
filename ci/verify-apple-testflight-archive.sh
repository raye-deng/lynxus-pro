#!/usr/bin/env bash
set -euo pipefail

platform=${1:?platform is required}
archive=${2:?archive path is required}
bundle_id=${3:-cn.makesall.lynxus}
team_id=${4:-SASMKU853H}
expected_version=${5:-}
expected_build=${6:-}

test -f "$archive"
work_dir=$(mktemp -d "${TMPDIR:-/tmp}/lynxus-testflight-verify.XXXXXX")
profile_keychain="$work_dir/profile-decode.keychain-db"
profile_keychain_password="profile-decode-$RANDOM-$$"
profile_keychain_created=0

cleanup() {
  if [ "$profile_keychain_created" -eq 1 ]; then
    security delete-keychain "$profile_keychain" >/dev/null 2>&1 || true
  fi
  rm -rf -- "$work_dir"
}
trap cleanup EXIT

ensure_profile_keychain() {
  if [ "$profile_keychain_created" -eq 0 ]; then
    security create-keychain -p "$profile_keychain_password" "$profile_keychain"
    security unlock-keychain -p "$profile_keychain_password" "$profile_keychain"
    profile_keychain_created=1
  fi
}

bundle_value() {
  local plist="$1/Info.plist"
  if [ -f "$1/Contents/Info.plist" ]; then plist="$1/Contents/Info.plist"; fi
  plutil -extract "$2" raw "$plist"
}

bundle_executable() {
  local executable
  executable=$(bundle_value "$1" CFBundleExecutable)
  if [ -x "$1/Contents/MacOS/$executable" ]; then
    printf '%s\n' "$1/Contents/MacOS/$executable"
  else
    printf '%s\n' "$1/$executable"
  fi
}

verify_bundle() {
  local bundle=$1
  local expected_id=$2
  codesign --verify --deep --strict --verbose=2 "$bundle"
  test "$(bundle_value "$bundle" CFBundleIdentifier)" = "$expected_id"
  test -x "$(bundle_executable "$bundle")"
  if [ -n "$expected_version" ]; then
    test "$(bundle_value "$bundle" CFBundleShortVersionString)" = "$expected_version"
  fi
  if [ -n "$expected_build" ]; then
    test "$(bundle_value "$bundle" CFBundleVersion)" = "$expected_build"
  fi
}

verify_profile() {
  local bundle=$1
  local expected_id=$2
  local profile="$bundle/embedded.mobileprovision"
  local decoded="$work_dir/$(basename "$bundle").mobileprovision.plist"
  test -f "$profile"
  ensure_profile_keychain
  security cms -D -k "$profile_keychain" -i "$profile" > "$decoded"
  test "$(/usr/libexec/PlistBuddy -c 'Print :TeamIdentifier:0' "$decoded")" = "$team_id"
  test "$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:application-identifier' "$decoded")" = "$team_id.$expected_id"
  /usr/libexec/PlistBuddy -c 'Print :Entitlements:com.apple.security.application-groups' "$decoded" |
    grep -Fq "group.$bundle_id"
}

case "$platform" in
  ios)
    ditto -x -k "$archive" "$work_dir/ipa"
    apps=("$work_dir/ipa/Payload"/*.app)
    test "${#apps[@]}" -eq 1
    app=${apps[0]}
    verify_bundle "$app" "$bundle_id"
    verify_profile "$app" "$bundle_id"
    lipo "$(bundle_executable "$app")" -verify_arch arm64

    extensions=("$app/PlugIns"/*.appex)
    test "${#extensions[@]}" -eq 2
    expected_extensions=("$bundle_id.sharing" "$bundle_id.widgets")
    for expected_id in "${expected_extensions[@]}"; do
      matched=0
      for extension in "${extensions[@]}"; do
        if [ "$(bundle_value "$extension" CFBundleIdentifier)" = "$expected_id" ]; then
          verify_bundle "$extension" "$expected_id"
          verify_profile "$extension" "$expected_id"
          matched=1
        fi
      done
      test "$matched" -eq 1
    done
    ;;
  mac)
    pkgutil --check-signature "$archive"
    pkgutil --expand-full "$archive" "$work_dir/pkg"
    apps=()
    while IFS= read -r -d '' app; do apps+=("$app"); done < <(find "$work_dir/pkg" -type d -name '*.app' -prune -print0)
    test "${#apps[@]}" -eq 1
    app=${apps[0]}
    verify_bundle "$app" "$bundle_id"
    lipo "$(bundle_executable "$app")" -verify_arch arm64 x86_64
    codesign -d --xml --entitlements - "$app" 2>/dev/null |
      sed -n '/^<?xml/,$p' > "$work_dir/mac-entitlements.plist"
    test "$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.app-sandbox' "$work_dir/mac-entitlements.plist")" = true
    ;;
  *)
    echo "Unsupported Apple platform: $platform" >&2
    exit 2
    ;;
esac
