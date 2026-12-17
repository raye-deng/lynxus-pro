#!/usr/bin/env bash
# Main packages use a reserved revision range, preserving bundle IDs and signing.
# Protected manual tag releases keep their exact, user-selected release version.
if [ -z "${CI_COMMIT_TAG:-}" ]; then
  if [ "${CI_COMMIT_REF_PROTECTED:-}" != true ] ||
     [ -z "${CI_DEFAULT_BRANCH:-}" ] ||
     [ "${CI_COMMIT_BRANCH:-}" != "$CI_DEFAULT_BRANCH" ]; then
    echo 'Branch packaging requires the protected default branch.' >&2
    return 1
  fi
  _build_date="${CI_COMMIT_TIMESTAMP:-}"
  _iid="${CI_PIPELINE_IID:-}"
  if ! [[ "$_build_date" =~ ^[0-9]{4}-(0[1-9]|1[0-2])-[0-9]{2}T && "$_iid" =~ ^[1-9][0-9]{0,4}$ && "$_iid" -lt 90000 ]]; then
    echo 'Cannot derive protected main package version (commit date or pipeline IID invalid).' >&2
    return 1
  fi
  _month=$((10#${_build_date:5:2}))
  export TAG="${_build_date:2:2}.$(((_month - 1) / 3 + 1)).$(((_month - 1) % 3 + 1))$((10000 + _iid))"
else
  export TAG="$CI_COMMIT_TAG"
fi
source ci/version_from_tag.sh
