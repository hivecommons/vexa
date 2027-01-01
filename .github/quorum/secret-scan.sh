#!/usr/bin/env bash
# Used by .github/workflows/quorum-secret-scan.yml; tested by test-secret-scan.sh.
#
#   secret-scan.sh range   picks the commits to scan for the event and writes the git log
#                          options to $OUT_DIR/log-opts ($OUT_DIR/allow-empty is 1 when an empty
#                          range is a normal result rather than a mistake).
#   secret-scan.sh scan    runs $GITLEAKS over those commits and fails closed: a git error, an
#                          ERR line from gitleaks, or a range with added lines that gitleaks
#                          reports as 0 commits scanned all fail the run, as does any finding.
#
# Commits are chosen by reachability, never by commit date: a merge can bring in commits dated
# long before it landed, and `git log --since` would prune them.
#   pull_request   base..head
#   push           before..after. After a force push `before` is no longer on a branch, so it is
#                  fetched by id; if that fails the run fails instead of scanning less.
#   schedule, and workflow_dispatch with no log_opts: everything that landed on main in the last
#                  $WINDOW: <main as it was $WINDOW ago>..origin/main. "Main as it was" is the
#                  newest first-parent commit of main dated before the window; first-parent
#                  commits are the ones made on main (merge button, sync merge), dated when
#                  they landed.
#   workflow_dispatch with log_opts: those options verbatim (--all: the whole history).
set -euo pipefail

OUT_DIR="${OUT_DIR:?}"
WINDOW="${WINDOW:-8.days}"

die() { echo "::error ::$*" >&2; exit 1; }

landed_since() {
  local base
  base="$(git rev-list --first-parent -1 --before="$WINDOW" origin/main)" \
    || die "git rev-list failed on origin/main"
  if [ -n "$base" ]; then echo "${base}..origin/main"; else echo "origin/main"; fi
}

range() {
  local log_opts allow_empty=0
  case "${EVENT:?}" in
    pull_request)
      log_opts="${PR_BASE:?}..${PR_HEAD:?}" ;;
    push)
      [[ "${PUSH_BEFORE:?}" =~ ^0+$ ]] \
        && die "push created the branch: no earlier tip to scan from. Dispatch this workflow with log_opts set to the range to scan."
      if ! git cat-file -e "${PUSH_BEFORE}^{commit}" 2>/dev/null; then
        git fetch --quiet --no-tags origin "$PUSH_BEFORE" 2>/dev/null || true
        if ! git cat-file -e "${PUSH_BEFORE}^{commit}" 2>/dev/null; then
          die "cannot fetch the pre-push tip $PUSH_BEFORE (force push?). Dispatch this workflow with log_opts set to the range to scan."
        fi
      fi
      log_opts="${PUSH_BEFORE}..${PUSH_AFTER:?}" ;;
    workflow_dispatch)
      if [ -n "${DISPATCH_LOG_OPTS:-}" ]; then
        log_opts="$DISPATCH_LOG_OPTS"
      else
        log_opts="$(landed_since)"; allow_empty=1
      fi ;;
    schedule)
      log_opts="$(landed_since)"; allow_empty=1 ;;
    *)
      die "unexpected event $EVENT" ;;
  esac
  echo "Scanning: git log ${log_opts}"
  # Files, not step outputs: the dispatch input is free text and is never put in a run block.
  printf '%s' "$log_opts" > "$OUT_DIR/log-opts"
  printf '%s' "$allow_empty" > "$OUT_DIR/allow-empty"
}

scan() {
  local log_opts allow_empty commits added out rc scanned
  log_opts="$(cat "$OUT_DIR/log-opts")"
  allow_empty="$(cat "$OUT_DIR/allow-empty")"
  # gitleaks splits --log-opts on whitespace; split the same way here (no globbing).
  set -f
  # shellcheck disable=SC2086
  commits="$(git log --format=%H $log_opts)" || die "git log ${log_opts} failed"
  # shellcheck disable=SC2086
  added="$(git log --no-merges --numstat --format= $log_opts | awk '$1 ~ /^[0-9]+$/ { n += $1 } END { print n + 0 }')"
  set +f
  if [ -z "$commits" ]; then
    [ "$allow_empty" = 1 ] || die "git log ${log_opts} selects no commits"
    echo "Nothing landed in the range; nothing to scan."
    return 0
  fi
  echo "$(wc -l <<<"$commits") commits in range, ${added} added lines"

  # .gitleaksignore at the repository root is read automatically.
  rc=0
  out="$("${GITLEAKS:?}" git --config .gitleaks.toml --log-opts "$log_opts" \
    --redact --no-banner --no-color --verbose --exit-code 1 . 2>&1)" || rc=$?
  printf '%s\n' "$out"
  [ "$rc" -eq 0 ] || die "gitleaks exited $rc: see the findings above"
  grep -Eq '(^|[[:space:]])ERR([[:space:]]|$)' <<<"$out" \
    && die "gitleaks reported an error (ERR above), so the scan cannot be trusted"
  scanned="$(sed -nE 's/.*[[:space:]]([0-9]+) commits scanned.*/\1/p' <<<"$out" | tail -1)"
  [ -n "$scanned" ] || die "gitleaks did not report a commit count"
  if [ "$added" -gt 0 ] && [ "$scanned" -eq 0 ]; then
    die "the range adds ${added} lines but gitleaks scanned 0 commits"
  fi
}

case "${1:-}" in
  range) range ;;
  scan) scan ;;
  *) echo "usage: $0 range|scan" >&2; exit 2 ;;
esac
