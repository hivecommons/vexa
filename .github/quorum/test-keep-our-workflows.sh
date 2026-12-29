#!/usr/bin/env bash
# Test for keep-our-workflows.sh: run from anywhere, builds throwaway repos, needs only git.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=keep-our-workflows.sh
. "$HERE/keep-our-workflows.sh"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fails=0
check() { if ! "$@"; then echo "FAIL: $*"; fails=$((fails + 1)); fi; }

# A repo with our main (ci.yml, keep.yml) and an upstream branch that edits ci.yml,
# adds up.yml and deletes keep.yml while also changing a source file.
new_repo() {
  rm -rf "$TMP/r" && mkdir "$TMP/r" && cd "$TMP/r"
  git init -q -b main
  git config user.email t@example.com && git config user.name t
  mkdir -p .github/workflows
  echo ours > .github/workflows/ci.yml
  echo keep > .github/workflows/keep.yml
  echo base > src.txt
  git add -A && git commit -q -m base
}

new_repo
git checkout -q -b up
echo upstream > .github/workflows/ci.yml
echo new > .github/workflows/up.yml
git rm -q .github/workflows/keep.yml
echo upstream-src > src.txt
git add -A && git commit -q -m upstream
git checkout -q main
OURS="$(git rev-parse HEAD)"
git merge --no-commit --no-ff up >/dev/null 2>&1 || true
keep_our_workflows "$OURS"
check test "$(cat .github/workflows/ci.yml)" = ours
check test "$(cat .github/workflows/keep.yml)" = keep
check test ! -e .github/workflows/up.yml
check test "$(cat src.txt)" = upstream-src
git commit -q -m merge
assert_workflows_unchanged "$OURS" HEAD || { echo "FAIL: assert rejected a clean merge"; fails=$((fails + 1)); }

# assert_workflows_unchanged fails and names the file when a workflow differs.
echo drift > .github/workflows/ci.yml && git commit -q -am drift
if assert_workflows_unchanged "$OURS" HEAD 2>"$TMP/err"; then
  echo "FAIL: assert accepted a changed workflow"; fails=$((fails + 1))
fi
check grep -q 'ci.yml' "$TMP/err"

# Our main has no workflows directory: upstream's must be dropped entirely.
rm -rf "$TMP/r" && mkdir "$TMP/r" && cd "$TMP/r"
git init -q -b main && git config user.email t@example.com && git config user.name t
echo base > src.txt && git add -A && git commit -q -m base
git checkout -q -b up && mkdir -p .github/workflows && echo u > .github/workflows/up.yml
git add -A && git commit -q -m up && git checkout -q main
OURS="$(git rev-parse HEAD)"
git merge --no-commit --no-ff up >/dev/null 2>&1 || true
keep_our_workflows "$OURS"
check test ! -e .github/workflows

[ "$fails" -eq 0 ] && echo "ok" || { echo "$fails failure(s)"; exit 1; }
