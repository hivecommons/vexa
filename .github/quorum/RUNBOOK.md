# Runbook: fork sync, image builds, secret scans and backing out a bad image

Use this when the hivecommons fork stops tracking upstream, a `quorum-images` build or a
`secret-scan` run fails, or an image built here misbehaves on a deployment. How the tooling works
is in [README.md](README.md); this page is what to do when it goes wrong.

Nothing here upgrades or rolls back a cluster by itself. Deployments pin an exact tag and digest
in their own repository (for hive-oke: `deploy/base/values.yaml`, `deploy/base/transcription.yaml`
and `deploy/hive-oke/transcription-rt-cpu.yaml` in hivecommons/quorum), so a deployment only
changes when those pins change.

## Is the fork healthy?

```bash
gh run list --repo hivecommons/vexa --workflow quorum-upstream-sync.yml --limit 5
gh run list --repo hivecommons/vexa --workflow quorum-images.yml --limit 5
gh pr list  --repo hivecommons/vexa --state open --search '"Upstream sync conflict" in:title'
```

- The daily schedule is paused (hivecommons/hive#27368; see [README.md](README.md)), so the sync
  runs only when dispatched. No recent run and no conflict PR do not mean the fork is current.
  Its step summary shows `result:` (`up-to-date`, `merged` or
  `conflict`) and how many upstream commits were pulled.
- **A conflict does not fail the run.** It leaves a `::warning` annotation and a green run; the
  signal is an open "Upstream sync conflict" PR. Check for that PR, not only the run colour.
- While a conflict stays open, every run on a new day pushes a new `sync/upstream-<date>` branch, closes
  the previous conflict PR as superseded and opens a new one. A string of closed conflict PRs
  means the fork has stopped taking upstream changes for that many days.

## Upstream sync conflict

1. Open the newest "Upstream sync conflict" PR. Its body lists the conflicting files and the
   branch, which is upstream `main` plus one commit that keeps our `.github/workflows/`.
2. Resolve on that branch:
   ```bash
   git fetch origin
   git checkout sync/upstream-<date>
   git merge origin/main        # resolve the listed files
   git commit -s
   git push origin sync/upstream-<date>
   ```
   Keep our version of any file under `.github/`. The fork does not take upstream workflow
   files, and a push that changes `.github/workflows/` is refused for `GITHUB_TOKEN` and for
   tokens without the workflows permission.
3. Merge the PR **with a merge commit**. Never squash or rebase: a squash drops the upstream
   commits from our history, so the next sync sees them as unmerged again, and release builds
   (which diff against the merge-base with upstream `main`) treat upstream changes as our patches.
4. If the sync ran on a later day before you resolved, that run closed your PR and opened a new
   one on a new branch. Push your resolution to the new branch, or dispatch the sync right after
   your merge to confirm it reports `up-to-date`:
   ```bash
   gh workflow run quorum-upstream-sync.yml --repo hivecommons/vexa --ref main
   ```

## Sync run failed (red)

| Failing step / message | Cause | What to do |
| --- | --- | --- |
| `git merge did not start` | The merge aborted before creating `MERGE_HEAD` (unrelated histories, dirty tree) | Read the merge output above it in the log. Do not force-push `main`. |
| `<ref> changes workflow files vs <ref>` | The reset of `.github/workflows/` did not hold, so the push would touch workflow files | A bug in `keep-our-workflows.sh`; nothing was pushed. Fix the script, then dispatch the sync. |
| Push to `main` rejected | `main` moved during the run, or a rule on `main` now blocks `github-actions[bot]` | Dispatch the sync again. If it repeats, read the rejection text in the log. |
| "Run ci, osv-scan and secret-scan on the merged main" fails | The merge is already on `main`, but a dispatch was refused. Dispatching the sync again does not retry it when the result is `up-to-date` | Dispatch all three by hand. Immediately after the sync, fetch `main` and use its merge commit for the secret-scan range: `git fetch origin main && merge="$(git rev-parse origin/main)" && gh workflow run quorum-ci.yml --repo hivecommons/vexa --ref main && gh workflow run quorum-osv-scan.yml --repo hivecommons/vexa --ref main && gh workflow run quorum-secret-scan.yml --repo hivecommons/vexa --ref main -f log_opts="${merge}^1..${merge}"`. If `main` moved before recovery, use the sync run's merge SHA instead of `origin/main`. |
| `could not disable workflow` (warning) | An upstream workflow got registered and could not be disabled | Disable it by hand: `gh workflow disable <id> --repo hivecommons/vexa`. |
| "Build images for a new upstream release" fails | `gh api .../releases/latest` failed, or the dispatch was refused | Usually transient. Dispatch the sync again; it re-checks whether the release image exists. |

## `secret-scan` run failed (red)

A red `secret-scan` run on a push, sync merge or weekly scan means a credential may already be on
`main` and, on this public repository, already exposed. Treat a finding as real until shown
otherwise. Findings are redacted in the log: it names the commit, file, line and rule, not the
value.

| Failing step / message | Cause | What to do |
| --- | --- | --- |
| "Run gitleaks" fails with `leaks found: N` and `gitleaks exited 1: see the findings above` | gitleaks matched a possible credential in the scanned commits | Open the file at that commit and decide. **A real credential:** rotate or revoke it at its issuer first (removing it from git does not un-leak it), then report it privately as [SECURITY.md](../../SECURITY.md) says, then remove it from the code. Never add it to `.gitleaksignore` or `.gitleaks.toml`. **A false positive:** add a narrow rule to `.gitleaks.toml`, or its fingerprint (as the log prints it) to `.gitleaksignore` with a comment line saying why it is not a secret, in a reviewed pull request. |
| "Test the scan (planted key, ranges, fail-closed checks)" fails | `.gitleaks.toml` or `secret-scan.sh` no longer catches the planted key or a range case | The gate itself is broken; no scan ran. Fix the config or script before anything else merges. |
| `cannot fetch the pre-push tip` / `push created the branch` | A force push or branch creation left no earlier tip to scan from | Dispatch the scan over the range by hand: `gh workflow run quorum-secret-scan.yml --repo hivecommons/vexa --ref main -f log_opts="<old>..<new>"`. |
| `gitleaks reported an error`, `did not report a commit count`, `scanned 0 commits`, `git log ... failed` or `selects no commits` | The scan could not be trusted, so it failed closed | Read the log above the error. Re-run the failed jobs if it was transient; otherwise fix the cause. Do not treat the run as clean. |

## `quorum-images` build failed

If a `build` job failed, `publish` did not run: nothing was tagged, and the per-arch digests
already pushed are unused.

If `publish` itself failed, **some images are already tagged**. It tags one image at a time, in
name order, then reads it back, and stops at the first error. `vexa-bot` can carry the new tag while
later images such as `vexa-gateway` do not. Do not pin anything from a red run. **Re-run the failed
jobs**, which tags the same digests again; do not dispatch a new build, which can push different
bytes to the tags already published (`source: main`) or take the next `-quorum.N`
(`source: release`). The digests the re-run needs are kept for 7 days.

| Message | Cause | What to do |
| --- | --- | --- |
| `hivecommons patches do not apply cleanly onto <tag>` | `source: release` and our patches, made against upstream `main`, do not apply to the older release tag | Build from the fork instead: `gh workflow run quorum-images.yml --repo hivecommons/vexa --ref main -f source=main -f ref=main` |
| `'<tag>' is not an upstream release tag` / `is not a branch name or SHA` / `is neither a branch of this fork nor a known commit` | A typo in the dispatch input | Dispatch again with a correct `ref`. |
| `too many revisions for <tag>` | 200 patch sets already published for that upstream tag | Build with `source: main`, or move to a newer upstream tag. |
| `missing digest` or `missing amd64 digest for <img>` | One image x arch job did not record its push | Re-run the failed jobs. |
| `<ref> not readable after 5 attempts` | The registry accepted the tag but still did not serve it | Re-run the failed jobs. |
| `<img> manifest lacks a platform` | The manifest list is missing amd64, or an arm64 digest that was built | Re-run the failed jobs. Never pin an image that lacks a platform its `images.json` entry builds (both, except the amd64-only `vexa-transcription-gpu`). |
| `... is already published for every image; skipping` (notice, run green) | That commit or patch set was built before | Nothing to do. Dispatch with `-f force=true` only to rebuild on purpose. |

Confirm a build before pinning it: the run is green, and each image you pin resolves (one image
resolving says nothing about the others):

```bash
docker buildx imagetools inspect ghcr.io/hivecommons/vexa-bot:main-<short sha>-quorum
```

The run's step summary and `digests` artifact list every image's index digest; pin those.

## A bad image is running on a deployment

Pinned tags (`main-<short sha>-quorum`, `<tag>-quorum.N`) are never moved and nothing in this
tooling deletes images, so the last good build is still in the registry under the tag and digest
the deployment pinned before.

1. **Find the last good pin.** In the deploying repository, the previous pin-bump commit holds
   it. For hive-oke:
   ```bash
   git -C <quorum checkout> log -p -- deploy/base/values.yaml deploy/base/transcription.yaml \
     deploy/hive-oke/transcription-rt-cpu.yaml \
     deploy/hive-oke/values.yaml deploy/hive-oke/transcription.yaml
   ```
   `git log` does not follow the move onto the shared base, so the last two (the pre-move
   paths) are what reach the pin-bump history before it; without them the log stops at the
   move commit itself.
2. **Check for a schema or chart step.** If the bad bump crossed a chart minor version or ran an
   admin-api migration, follow "Leaving 0.13 for 0.12.x" in `runbooks/rollback.md` and
   the matching `core/identity/services/admin-api/src/admin_api/schema/MIGRATION-*.md` first. A
   plain image revert does not undo a schema change.
3. **Revert the pin bump** in the deploying repository (a revert PR restores `quorum.vexaCommit`
   and every tag and digest together), then apply it with a chart checked out at that same
   commit. For hive-oke, from `deploy/hive-oke/` in hivecommons/quorum:
   ```bash
   git clone https://github.com/hivecommons/vexa.git /tmp/hivecommons-vexa   # skip if already cloned
   git -C /tmp/hivecommons-vexa fetch origin
   git -C /tmp/hivecommons-vexa checkout <previous vexaCommit>
   KUBE_CONTEXT=hive-oke VEXA_CHART=/tmp/hivecommons-vexa/deploy/helm/charts/vexa ./install.sh
   KUBE_CONTEXT=hive-oke bash ../base/smoke.sh
   ```
4. **Fix forward here.** Revert or fix the change on `main`. The push builds a new
   `main-<short sha>-quorum` set, which the deployment can pin once it passes its smoke test.

Never pin the moving `main-quorum` tag, and never re-push an existing `main-<short sha>-quorum`
or `<tag>-quorum.N` tag to point at different bytes: deployments trust tag and digest together.
