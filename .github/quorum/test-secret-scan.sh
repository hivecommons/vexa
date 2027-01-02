#!/usr/bin/env bash
# Test for secret-scan.sh with this repository's .gitleaks.toml. Needs git and gitleaks
# ($GITLEAKS, default: gitleaks on PATH). quorum-secret-scan.yml runs it before every scan, so a
# config change that stops catching a planted key, or a range that silently scans nothing,
# fails the gate. Keys are random and made at run time: no secret-shaped value is committed.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
SCAN="$HERE/secret-scan.sh"
export GITLEAKS="${GITLEAKS:-$(command -v gitleaks)}"
[ -x "$GITLEAKS" ] || { echo "FAIL: gitleaks not found (set GITLEAKS)"; exit 1; }
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
export OUT_DIR="$TMP/out"
mkdir -p "$OUT_DIR"
fails=0

key() { # a random 32-char value the scanner itself flags. generic-api-key's own allowlists drop
        # all-letter secrets (^[a-zA-Z_.-]+$) and secrets containing an English stopword ("side",
        # "agent", …), and a bare base64 filter draws such a value about one time in fifty —
        # enough to flake every scenario that plants a key (run 53255614522 drew one). Draw
        # until gitleaks flags the candidate against this repository's config, so the test keeps
        # proving what the config catches however the default rules move, and fail loudly when
        # nothing is flaggable rather than planting a key no scenario can catch.
  local k rc tries=0
  while [ "$tries" -lt 100 ]; do
    tries=$((tries + 1))
    k="$(head -c 64 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)"
    printf 'api_key = "%s"\n' "$k" > "$TMP/key-candidate"
    rc=0
    "$GITLEAKS" stdin --config "$ROOT/.gitleaks.toml" --no-banner --no-color --exit-code 1 \
      < "$TMP/key-candidate" > "$TMP/key-candidate.log" 2>&1 || rc=$?
    if [ "$rc" -eq 1 ]; then printf '%s' "$k"; return 0; fi
    if [ "$rc" -ne 0 ]; then
      echo "FAIL: gitleaks exited $rc validating a planted-key candidate (log: $TMP/key-candidate.log)" >&2
      return 1
    fi
  done
  echo "FAIL: generic-api-key flagged none of $tries random candidates — is the rule still active?" >&2
  return 1
}
plant() { # plant <file>: a line the default generic-api-key rule flags
  local name=api k
  mkdir -p "$(dirname "$1")"
  k="$(key)" || { echo "FAIL: cannot plant a key the scanner flags" >&2; exit 1; }
  printf '%s_key = "%s"\n' "$name" "$k" > "$1"
}
commit() { # commit <message> [<days ago>]
  local when="${2:-0}"
  git add -A
  GIT_AUTHOR_DATE="$(date -u -d "-${when} days" +%FT%TZ)" \
  GIT_COMMITTER_DATE="$(date -u -d "-${when} days" +%FT%TZ)" \
    git commit -q -m "$1"
}
# expect <pass|fail> <output pattern> <description> <env assignments...>: range + scan in the
# work clone; the output must also match the pattern, so a failure has the expected cause.
expect() {
  local want="$1" pattern="$2" what="$3" got=pass out
  shift 3
  rm -f "$OUT_DIR"/*
  out="$(env "$@" bash "$SCAN" range 2>&1 && env "$@" bash "$SCAN" scan 2>&1)" || got=fail
  if [ "$got" = "$want" ] && grep -Eq -- "$pattern" <<<"$out"; then
    echo "ok: $what ($got)"
  else
    echo "FAIL: $what: wanted $want matching /$pattern/, got $got"; printf '    %s\n' "${out//$'\n'/$'\n'    }"; fails=$((fails + 1))
  fi
}

git init -q --bare -b main "$TMP/origin.git"
git clone -q "$TMP/origin.git" "$TMP/work" 2>/dev/null && cd "$TMP/work"
git config user.email t@example.com && git config user.name t
cp "$ROOT/.gitleaks.toml" "$ROOT/.gitleaksignore" .
echo base > README.md && commit base 40
git push -q origin main
BASE="$(git rev-parse HEAD)"

# Pull request: a planted key fails; the same key in a test suite is allowlisted.
git checkout -q -b leak && plant src/leak.py && commit leak
expect fail "leaks found: 1" "planted key in a pull request" EVENT=pull_request PR_BASE="$BASE" PR_HEAD="$(git rev-parse HEAD)"
git checkout -q -b fixture "$BASE" && plant tests/fixture.py && commit fixture
expect pass "no leaks found" "key in tests/ is allowlisted" EVENT=pull_request PR_BASE="$BASE" PR_HEAD="$(git rev-parse HEAD)"
expect fail "selects no commits" "empty pull request range" EVENT=pull_request PR_BASE="$BASE" PR_HEAD="$BASE"

# Fail closed on scanner errors.
git checkout -q main
expect fail "git log no-such-ref failed" "dispatch with a ref that does not exist" EVENT=workflow_dispatch DISPATCH_LOG_OPTS=no-such-ref
expect pass "nothing to scan" "weekly run with nothing landed" EVENT=schedule

# gitleaks itself failing open (it logs ERR, reports 0 commits and exits 0) fails the run.
mkdir -p "$TMP/bin"
printf '#!/bin/sh\necho "INF 0 commits scanned."\necho "INF no leaks found"\n' > "$TMP/bin/empty"
printf '#!/bin/sh\necho "ERR [git] fatal: bad revision"\necho "INF 1 commits scanned."\n' > "$TMP/bin/err"
chmod +x "$TMP/bin/empty" "$TMP/bin/err"
git checkout -q leak
expect fail "gitleaks scanned 0 commits" "gitleaks scans nothing in a range that adds lines" \
  GITLEAKS="$TMP/bin/empty" EVENT=pull_request PR_BASE="$BASE" PR_HEAD="$(git rev-parse HEAD)"
expect fail "gitleaks reported an error" "gitleaks logs ERR and exits 0" \
  GITLEAKS="$TMP/bin/err" EVENT=pull_request PR_BASE="$BASE" PR_HEAD="$(git rev-parse HEAD)"
git checkout -q main

# Weekly run: a merge that lands today commits dated weeks ago is scanned (--since would skip it).
git checkout -q -b old-branch "$BASE" && plant src/old.py && commit old-leak 20
git checkout -q main && echo more >> README.md && commit mainline 30
GIT_COMMITTER_DATE="$(date -u +%FT%TZ)" git merge -q --no-ff -m "sync merge" old-branch
git push -q origin main && git fetch -q origin
[ -z "$(git log --format=%H --no-merges --since=8.days origin/main)" ] \
  || { echo "FAIL: setup: the merged commits should be older than the window"; fails=$((fails + 1)); }
expect fail "leaks found: 1" "weekly run catches an old-dated commit merged this week" EVENT=schedule
expect fail "leaks found: 1" "default dispatch uses the same range" EVENT=workflow_dispatch DISPATCH_LOG_OPTS=

# Push: before..after; a force push whose old tip cannot be fetched fails instead of under-scanning.
expect fail "leaks found: 1" "push range" EVENT=push PUSH_BEFORE="$BASE" PUSH_AFTER="$(git rev-parse HEAD)"
expect fail "cannot fetch the pre-push tip" "push with an unknown old tip" EVENT=push PUSH_BEFORE=1111111111111111111111111111111111111111 PUSH_AFTER="$(git rev-parse HEAD)"
expect fail "push created the branch" "push that created the branch" EVENT=push PUSH_BEFORE=0000000000000000000000000000000000000000 PUSH_AFTER="$(git rev-parse HEAD)"

[ "$fails" -eq 0 ] || { echo "$fails failed"; exit 1; }
echo "all ok"
