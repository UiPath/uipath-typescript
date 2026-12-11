#!/usr/bin/env bash
# Fetch ancestry for the checked commit and, for comparisons, its base branch.
set -euo pipefail

refs=("$GITHUB_SHA")
if [[ -n ${1:-} ]]; then
  refs+=("+refs/heads/$1:refs/remotes/origin/$1")
fi
set -- --no-tags
if [[ $(git rev-parse --is-shallow-repository) == true ]]; then
  set -- "$@" --unshallow
fi
git fetch "$@" origin "${refs[@]}"
