#!/usr/bin/env bash
set -euo pipefail
umask 077
source ci/package-version.sh
export JAVA_HOME="$HOME/android-jdk17" PATH="$HOME/android-jdk17/bin:$PATH"
bt="$HOME/Library/Android/sdk/build-tools/36.0.0"
w="$LYNUXS_WORKSPACE"
input="$CI_PROJECT_DIR/release/android/unsigned.apk"
(cd "$CI_PROJECT_DIR" && shasum -a 256 -c release/android/unsigned.sha256)
name="Lynxus-Pro-$APP_VERSION.apk"
printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -D > "$w/signing.keystore"
"$bt/zipalign" -P 16 -f 4 "$input" "$w/aligned.apk"
"$bt/apksigner" sign --ks "$w/signing.keystore" --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD --out "$w/$name" "$w/aligned.apk"
cert=$("$JAVA_HOME/bin/keytool" -exportcert -keystore "$w/signing.keystore" -alias "$ANDROID_KEY_ALIAS" \
  -storepass:env ANDROID_KEYSTORE_PASSWORD | shasum -a 256 | awk '{print $1}')
"$bt/apksigner" verify --verbose --print-certs "$w/$name" > "$w/signature"
grep -Fx "Signer #1 certificate SHA-256 digest: $cert" "$w/signature"
"$bt/aapt" dump badging "$w/$name" > "$w/badging"
grep -F "package: name='cn.makesall.lynxus.pro' versionCode='$APP_BUILD' versionName='$APP_VERSION'" "$w/badging"
sum=$(shasum -a 256 "$w/$name" | awk '{print $1}')
base="${CI_API_V4_URL}/projects/$CI_PROJECT_ID/packages/generic/lynxus-pro-android/$APP_VERSION"
curl --fail --silent --show-error --retry 3 --header "JOB-TOKEN: $CI_JOB_TOKEN" --connect-to "$CI_SERVER_HOST:443:nuc.local:443" --upload-file "$w/$name" "$base/$name"
actual=$(curl --fail --silent --show-error --header "JOB-TOKEN: $CI_JOB_TOKEN" "$base/$name" | shasum -a 256 | awk '{print $1}')
test "$actual" = "$sum"
printf '%s  %s\n' "$sum" "$name" > "$CI_PROJECT_DIR/release/android/SHA256SUMS"
printf '%s\n' "$base/$name" > "$CI_PROJECT_DIR/release/android/download.txt"
