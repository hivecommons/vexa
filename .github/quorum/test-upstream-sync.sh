#!/usr/bin/env bash
# Test for upstream-sync.sh: a failed close of a superseded conflict PR must surface as a
# warning annotation and must not fail the run. Needs only git; `gh` is a stub.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git init -q --bare -b main "$TMP/origin.git"
git init -q -b main "$TMP/up" && cd "$TMP/up"
git config user.email t@example.com && git config user.name t
echo a > f.txt && git add -A && git commit -q -m base
git remote add origin "$TMP/origin.git" && git push -q origin main
echo b > g.txt && git add -A && git commit -q -m upstream-change

git clone -q "$TMP/origin.git" "$TMP/work" && cd "$TMP/work"
git config user.email t@example.com && git config user.name t
mkdir -p .github/workflows "$TMP/bin"
cat > "$TMP/bin/gh" <<'GH'
#!/usr/bin/env bash
case "$1 $2" in
  "pr list") echo 7 ;;
  "pr close") echo "gh: close failed" >&2; exit 1 ;;
esac
GH
chmod +x "$TMP/bin/gh"

out="$(PATH="$TMP/bin:$PATH" GITHUB_OUTPUT="$TMP/out" GITHUB_RUN_ID=1 GITHUB_SERVER_URL=x \
  UPSTREAM_REPO="$TMP/up" GH_REPO=o/r BOT_NAME=bot BOT_EMAIL=bot@example.com \
  bash "$HERE/upstream-sync.sh" 2>&1)" || { echo "FAIL: run exited non-zero"; echo "$out"; exit 1; }
grep -q '::warning ::could not close the superseded conflict PR #7' <<<"$out" \
  || { echo "FAIL: no warning for the failed close"; echo "$out"; exit 1; }
grep -q 'result=merged' "$TMP/out" || { echo "FAIL: merge result missing"; exit 1; }
echo "ok"
