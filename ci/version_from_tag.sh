#!/bin/bash
# 由发布 Tag 推导跨平台版本。Tag 是唯一版本事实源。
# 格式：YY.Q.MREVISION，例如 26.4.1120 = 2026 年、第 4 季度、季度内第 1 月、小版本 120。
#
# 导出：
#   APP_VERSION          客户端展示/Android versionName，完整 Tag（26.4.1120）
#   APPLE_VERSION        Apple 三段营销版本（26.41.120）
#   APP_BUILD            单调整数构建号（264100120）
#   RELEASE_YEAR/QUARTER/MONTH/REVISION 分段值
set -eu

_tag="${TAG:-${CI_COMMIT_TAG:-}}"
if [ -z "$_tag" ]; then
  echo "✗ 无 tag（CI_COMMIT_TAG/TAG 均为空），无法推导版本号" >&2
  return 1 2>/dev/null || exit 1
fi

# 第三段首位固定为季度内月份（1–3），其余为规范化小版本号（0–99999，无前导零）。
if ! printf '%s' "$_tag" | grep -Eq '^[0-9]{2}\.[1-4]\.[1-3](0|[1-9][0-9]{0,4})$'; then
  echo "✗ tag 格式非法: $_tag（期望 YY.Q.MREVISION，如 26.4.1120）" >&2
  return 1 2>/dev/null || exit 1
fi

RELEASE_YEAR=${_tag%%.*}
_rest=${_tag#*.}
RELEASE_QUARTER=${_rest%%.*}
_tail=${_rest#*.}
RELEASE_MONTH=${_tail%${_tail#?}}
RELEASE_REVISION=${_tail#?}

# Android versionCode 上限内的 9 位单调整数：YY Q M RRRRR。
APP_VERSION=$_tag
APPLE_VERSION="${RELEASE_YEAR}.${RELEASE_QUARTER}${RELEASE_MONTH}.${RELEASE_REVISION}"
_year_number=${RELEASE_YEAR#0}
[ -n "$_year_number" ] || _year_number=0
APP_BUILD=$((_year_number * 10000000 + RELEASE_QUARTER * 1000000 + RELEASE_MONTH * 100000 + RELEASE_REVISION))

export APP_VERSION APPLE_VERSION APP_BUILD
export RELEASE_YEAR RELEASE_QUARTER RELEASE_MONTH RELEASE_REVISION
echo "版本号来自 tag $_tag → display=$APP_VERSION apple=$APPLE_VERSION build=$APP_BUILD"
