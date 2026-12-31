#!/usr/bin/env bash
# Test for plan.sh: run from anywhere, needs git, jq and bash. docker and gh are stubbed;
# upstream is a throwaway local repo.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CATALOG_SRC="$HERE/images.json"
PLAN="$HERE/plan.sh"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fails=0
check() { if ! "$@"; then echo "FAIL: $*"; fails=$((fails + 1)); fi; }

# Stubs: `docker buildx imagetools inspect <ref>` succeeds only for refs listed in $PUBLISHED
# (one per line); `gh api .../releases/latest -q .tag_name` prints $LATEST_TAG.
mkdir -p "$TMP/bin"
cat > "$TMP/bin/docker" <<'STUB'
#!/usr/bin/env bash
if [ -n "${REGISTRY_DOWN:-}" ]; then echo "ERROR: unauthorized: authentication required" >&2; exit 1; fi
grep -qxF "${@: -1}" "$PUBLISHED" || { echo "ERROR: ${@: -1}: not found" >&2; exit 1; }
STUB
cat > "$TMP/bin/gh" <<'STUB'
#!/usr/bin/env bash
echo "$LATEST_TAG"
STUB
chmod +x "$TMP/bin/docker" "$TMP/bin/gh"
export PATH="$TMP/bin:$PATH"
export PUBLISHED="$TMP/published"
export IMAGE_NS="ghcr.io/example"
export UPSTREAM_API="repos/example/up"
export CATALOG="$CATALOG_SRC"

# upstream: one commit tagged v1.2.3. The fork clone adds one commit on top of it.
git init -q -b main "$TMP/up"
git -C "$TMP/up" config user.email t@example.com
git -C "$TMP/up" config user.name t
echo base > "$TMP/up/a.txt"
git -C "$TMP/up" add -A && git -C "$TMP/up" commit -q -m base
git -C "$TMP/up" tag v1.2.3
git clone -q "$TMP/up" "$TMP/fork"
cd "$TMP/fork"
git config user.email t@example.com && git config user.name t
echo patch > patch.txt
git add -A && git commit -q -m patch
export UPSTREAM_REPO="$TMP/up"
SHORT="$(git rev-parse --short=7 HEAD)"
# Pretend the fork's origin/main is the tip, as in a CI checkout.
git update-ref refs/remotes/origin/main HEAD

# plan <name> [VAR=value ...]: run plan.sh, leaving $TMP/out.<name> and the status in $rc.
plan() {
  local name="$1"; shift
  : > "$TMP/out.$name"
  rc=0
  env GITHUB_OUTPUT="$TMP/out.$name" "$@" bash "$PLAN" >"$TMP/log.$name" 2>&1 || rc=$?
}
out() { grep -m1 "^$2=" "$TMP/out.$1" | cut -d= -f2-; }
eq() { [ "$1" = "$2" ] || { echo "  want '$2' got '$1'"; return 1; }; }

: > "$PUBLISHED"

# main at the branch tip: immutable pin tag plus the moving main-quorum tag, every image built.
plan main SOURCE=main
check eq "$rc" 0
check eq "$(out main version)" "main-$SHORT-quorum"
check eq "$(out main tags)" "main-$SHORT-quorum main-quorum"
check eq "$(out main skip)" false
check eq "$(out main rev)" ""
check eq "$(jq -r '[.[].image.set] | unique | join(",")' <<<"$(out main matrix)")" "bot,control"

# main at a commit that is not the tip: pin tag only.
git checkout -q -b side HEAD~1
plan old SOURCE=main REF_INPUT="$(git rev-parse HEAD)"
check eq "$rc" 0
check eq "$(out old tags)" "main-$(git rev-parse --short=7 HEAD)-quorum"
git checkout -q -

# The amd64-only image never gets an arm64 leg.
if jq -e '.images[] | select(.platforms == ["amd64"])' "$CATALOG_SRC" >/dev/null; then
  amd_only="$(jq -r '.images[] | select(.platforms == ["amd64"]) | .name' "$CATALOG_SRC" | head -1)"
  check eq "$(jq -r --arg n "$amd_only" '[.[] | select(.image.name == $n) | .platform.arch] | join(",")' <<<"$(out main matrix)")" amd64
fi

# Idempotency: skip only when every image already carries the tag; FORCE overrides.
repos="$(out main repositories)"
: > "$PUBLISHED"
for r in $repos; do echo "$IMAGE_NS/$r:main-$SHORT-quorum" >> "$PUBLISHED"; done
plan skip SOURCE=main
check eq "$(out skip skip)" true
plan force SOURCE=main FORCE=true
check eq "$(out force skip)" false
first="$(echo "$repos" | cut -d' ' -f1)"
grep -vxF "$IMAGE_NS/$first:main-$SHORT-quorum" "$PUBLISHED" > "$TMP/p2" || true
cp "$TMP/p2" "$PUBLISHED"
plan partial SOURCE=main
check eq "$(out partial skip)" false
: > "$PUBLISHED"

# Release: next free -quorum.N, patch hash in the idempotency tag, bot set only by default.
plan rel SOURCE=release REF_INPUT=v1.2.3
check eq "$rc" 0
check eq "$(out rel version)" "v1.2.3-quorum.1"
check eq "$(out rel base)" "$(git -C "$TMP/up" rev-parse HEAD)"
check eq "$(jq -r '[.[].image.set] | unique | join(",")' <<<"$(out rel matrix)")" bot
phash="$(out rel phash)"
check eq "${#phash}" 12
check eq "$(out rel tags)" "v1.2.3-quorum.1 v1.2.3-$SHORT v1.2.3-patch-$phash"
echo "$IMAGE_NS/vexa-bot:v1.2.3-quorum.1" > "$PUBLISHED"
echo "$IMAGE_NS/vexa-bot:v1.2.3-quorum.2" >> "$PUBLISHED"
plan rev SOURCE=release REF_INPUT=v1.2.3
check eq "$(out rev version)" "v1.2.3-quorum.3"
plan latest SOURCE=release REF_INPUT=latest LATEST_TAG=v1.2.3
check eq "$(out latest tag)" v1.2.3
plan all SOURCE=release REF_INPUT=v1.2.3 IMAGE_SET=all
check eq "$(jq -r '[.[].image.set] | unique | join(",")' <<<"$(out all matrix)")" "bot,control"
: > "$PUBLISHED"

# A registry error is not "absent": the plan stops instead of picking -quorum.1 again.
echo "$IMAGE_NS/vexa-bot:v1.2.3-quorum.1" > "$PUBLISHED"
plan down SOURCE=release REF_INPUT=v1.2.3 REGISTRY_DOWN=1
check eq "$rc" 1
check test ! -s "$TMP/out.down"
check grep -q 'cannot tell whether' "$TMP/log.down"
: > "$PUBLISHED"

# Rejected inputs fail without writing outputs.
for bad in "SOURCE=nightly" "SOURCE=release REF_INPUT=main" "SOURCE=release REF_INPUT=v1.2.3 IMAGE_SET=some" \
           "SOURCE=main REF_INPUT=a;b" "SOURCE=main REF_INPUT=no-such-branch"; do
  # shellcheck disable=SC2086
  plan bad $bad
  check eq "$rc" 1
  check test ! -s "$TMP/out.bad"
done

if [ "$fails" -ne 0 ]; then echo "$fails check(s) failed"; exit 1; fi
echo "plan.sh: all checks passed"
