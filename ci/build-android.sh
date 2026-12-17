#!/usr/bin/env bash
set -euo pipefail
source ci/package-version.sh
bash ci/prepare-android-grammars.sh
export JAVA_HOME="$HOME/android-jdk17"
export PATH="$JAVA_HOME/bin:$PATH" GRADLE_USER_HOME="${CI_PROJECT_DIR:-$LYNUXS_WORKSPACE}/.ci-download-cache/gradle"
export ANDROID_HOME="$LYNUXS_WORKSPACE/sdk" ANDROID_USER_HOME="$LYNUXS_WORKSPACE/cache/android"
mkdir -p "$GRADLE_USER_HOME/init.d"
cp ci/android-repositories.gradle "$GRADLE_USER_HOME/init.d/repositories.gradle"
# Gradle may install the NDK or build tools required by Expo. Isolate those writes.
cp -cR "$HOME/Library/Android/sdk" "$ANDROID_HOME"
unset SDK_TEST_BASE_URL
export ANDROID_SDK_ROOT="$ANDROID_HOME" EXPO_NO_TELEMETRY=1 EXPO_NO_GIT_STATUS=1
export APP_VARIANT=production LYNXUS_PRO_MOBILE_VERSION="$APP_VERSION" LYNXUS_PRO_MOBILE_UPDATES_ENABLED=0
export NODE_ENV=production
cd apps/mobile
pnpm exec expo prebuild --platform android --no-install
cd android
python3 "$LYNUXS_WORKSPACE/source/ci/prepare-android-gradle.py"
cat > "$LYNUXS_WORKSPACE/release.gradle" <<'GRADLE'
allprojects {
    plugins.withId("com.android.application") {
        androidComponents.finalizeDsl { android ->
            android.defaultConfig.versionCode = System.getenv("APP_BUILD").toInteger()
            android.buildTypes.getByName("release").signingConfig = null
        }
    }
}
GRADLE
# Expo's generated react block sets the extension from this Gradle property.
# Setting the extension in an early plugin callback is overwritten by that block.
release_abi=arm64-v8a
./gradlew --no-daemon --build-cache --max-workers=6 --init-script "$LYNUXS_WORKSPACE/release.gradle" -Pandroid.builder.sdkDownload=false -Pandroid.enableBundleCompression=true \
  '-Dorg.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=2g' \
  -Pkotlin.compiler.execution.strategy=in-process "-PreactNativeArchitectures=$release_abi" :app:assembleRelease
apk=app/build/outputs/apk/release/app-release-unsigned.apk
test -s "$apk"
python3 "$LYNUXS_WORKSPACE/source/ci/android-verify-package-size.py" "$apk"
abis="$(unzip -Z1 "$apk" | sed -n 's|^lib/\([^/]*\)/[^/]*\.so$|\1|p' | sort -u)"
if [ "$abis" != "$release_abi" ]; then
  printf 'Expected only %s native libraries in the APK, found: %s\n' "$release_abi" "${abis:-none}" >&2
  exit 1
fi
printf 'Android APK ABI: %s\n' "$abis"
# Upload the maintainer-only artifact through the LAN origin, keeping GitLab TLS verification.
mkdir -p "$LYNUXS_WORKSPACE/artifact/release/android"
mv "$apk" "$LYNUXS_WORKSPACE/artifact/release/android/unsigned.apk"
cd "$LYNUXS_WORKSPACE/artifact"
shasum -a 256 release/android/unsigned.apk > release/android/unsigned.sha256
zip -0q "$LYNUXS_WORKSPACE/android.zip" release/android/unsigned.apk release/android/unsigned.sha256
curl --fail --silent --show-error --retry 3 --connect-to "$CI_SERVER_HOST:443:nuc.local:443" \
  --header "JOB-TOKEN: $CI_JOB_TOKEN" --form "file=@$LYNUXS_WORKSPACE/android.zip" \
  --form "artifact_type=archive" --form "artifact_format=zip" --form "expire_in=1 day" \
  "$CI_API_V4_URL/jobs/$CI_JOB_ID/artifacts"
