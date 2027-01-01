# hivecommons/vexa: Quorum build and sync tooling

Everything under `.github/quorum/` and every `.github/workflows/quorum-*.yml` file belongs to
hivecommons. Upstream Vexa never ships files with these names, so upstream merges do not touch
them. `.github/workflows/` holds ONLY our `quorum-*` workflows and `ci-rerun-request.yml`, which
keeps its name because the hive looks it up by that name: the fork does not keep or run
upstream Vexa-ai/vexa workflows (they need upstream secrets and publish to upstream registries).

## Upstream sync and workflow files

**The daily schedule is paused** (hivecommons/hive#27368): upstream merged its 1.0 tree into
`main`, which the sync cannot merge, and the fork stays on the current line until the patches are
ported onto upstream stable `v1.0.0` (hivecommons/hive#27483). Meanwhile upstream fixes arrive only
by cherry-pick, and nothing mirrors release tags or builds images for a new upstream release. To
build a release by hand, where `vX.Y.Z` is the upstream tag:

    gh workflow run quorum-images.yml --repo hivecommons/vexa --ref main -f source=release -f ref=vX.Y.Z

The sync can still be dispatched by hand, but while upstream `main` conflicts that opens a new
conflict PR. To resume after the port, restore the `schedule:` trigger (`cron: "23 5 * * *"`) in
`workflows/quorum-upstream-sync.yml` and update this note and the runbook.

The sync runs with the built-in `GITHUB_TOKEN`; no extra secret is needed. GitHub refuses
a `GITHUB_TOKEN` push whose ref update changes files under `.github/workflows/`, so the sync
never takes upstream workflow files:

1. `git merge --no-commit --no-ff upstream/main`
2. `keep_our_workflows` (`quorum/keep-our-workflows.sh`) resets `.github/workflows/` in the
   index and work tree to exactly what our `main` has. Upstream-added workflows are dropped,
   upstream edits are reverted, and a modify/delete conflict on an upstream workflow we deleted
   is resolved by keeping it deleted.
3. If no other conflicts remain, commit the merge, check that it changes no
   `.github/workflows/` path, and push to `main`. Otherwise abort, push upstream main plus one
   commit that applies the same reset to `sync/upstream-<date>`, and open or update the
   "Upstream sync conflict" PR. Nothing is pushed to `main`.

GitHub starts no `push` workflow for a `GITHUB_TOKEN` push, so after a merge the sync
dispatches `quorum-ci.yml` and `quorum-osv-scan.yml` on `main`, and `quorum-secret-scan.yml`
over the merge's own range (`<merge>^1..<merge>`: every commit it brought in, whatever its
date). It does not dispatch
`quorum-images.yml` for the merge, so no `main-<short sha>-quorum` images are built for it; to
build them, use the command under "Image tags" below.

Only the pushed tip's tree counts: upstream commits in the merge's history may touch their
workflows. Disabling non-`quorum-*` workflows stays in the sync as a safety net.

| File | Purpose |
|---|---|
| `workflows/quorum-images.yml` | Builds multi-arch (amd64 + arm64) images to `ghcr.io/hivecommons/` |
| `quorum/images.json` | The image catalog: build context and Dockerfile per image |
| `workflows/quorum-upstream-sync.yml` | Merge of upstream `main` (dispatch only; daily schedule paused), release mirroring, workflow disabling |
| `workflows/quorum-ci.yml` | Build and unit tests for the TypeScript packages this fork patches, plus the `admin-api` and `core/signals` pytest suites, the helm template test and the `clients/extension` tests; job `bot build and test` is the required check |
| `workflows/quorum-osv-scan.yml` | OSV-Scanner over every lockfile, on pull requests, pushes to `main`, weekly (Monday 06:17 UTC) and dispatch; fails on any advisory not listed in an `osv-scanner.toml` beside the lockfile |
| `workflows/quorum-secret-scan.yml` | gitleaks over the commits a pull request or a push to `main` adds, over each sync merge (dispatched by the sync as `<merge>^1..<merge>`), weekly (Monday 06:51 UTC) over everything that landed on `main` in the last eight days (selected by reachability, not commit date), and dispatch (any git log range; `--all` for the whole history). Fails on any finding not allowed by `.gitleaks.toml` or `.gitleaksignore` at the repository root, and fails closed on a git or gitleaks error or a range gitleaks reports as empty; findings are redacted in the log. A pull request run uses the pull request's entire gate from its merge ref, including the workflow and config. Runs on `main` use the gate committed to `main`, so they do not independently catch a gate weakening merged with a secret; review every gate change explicitly |
| `workflows/quorum-dependency-review.yml` | Dependency review on pull requests: fails a runtime dependency with a HIGH/CRITICAL advisory or a licence outside FINOS Categories A and B |
| `workflows/quorum-image-cve-scan.yml` | Trivy HIGH/CRITICAL scan of the pinned third-party images and the published Quorum images, on Dockerfile/deploy changes, weekly (Monday 06:43 UTC) and dispatch |
| `workflows/quorum-codeql.yml` | CodeQL for the TypeScript packages this fork patches, on pull requests, pushes to `main` and weekly (Monday 06:29 UTC) |
| `workflows/quorum-hive-workflow-applier.yml` | Runs only on a hive `repository_dispatch` (`hive.workflow-apply.v1`) after `/hive approve`: validates a maintainer-approved diff for `.github/workflows/` and uploads it as the `validated-diff` artifact for a maintainer to push. It never pushes and never opens a PR |
| `workflows/ci-rerun-request.yml` | Runs only on a hive `repository_dispatch` (`hive.ci-rerun.v1`): re-runs the failed CI jobs of an open pull request through the shared workflow in hivecommons/infra |
| `quorum/plan.sh` | Resolves the source (release or main), image set, and image tags for a build |
| `quorum/prepare-source.sh` | Materialises "upstream tag + our patches" into a build directory |
| `quorum/transcription-cpu.overlay.Dockerfile` | Appended to upstream `Dockerfile.cpu`: bakes the Whisper model |
| `quorum/transcription-gpu.overlay.Dockerfile` | Appended to upstream CUDA `Dockerfile`: bakes the realtime model for the GPU tier (amd64 only; `platforms` in `images.json` skips the arm64 leg) |
| `quorum/upstream-sync.sh` | The merge logic used by the sync workflow |
| `quorum/secret-scan.sh` | Chooses the commits `quorum-secret-scan.yml` scans and runs gitleaks over them, failing closed |
| `quorum/test-secret-scan.sh` | Test for `secret-scan.sh` with the repository's `.gitleaks.toml` (planted key, ranges, fail-closed checks); run by `quorum-secret-scan.yml` before each scan |
| `quorum/keep-our-workflows.sh` | Resets `.github/workflows/` to our main during a sync merge |
| `quorum/disable-upstream-workflows.sh` | Safety net: disables every registered workflow whose file is not `quorum-*` or `ci-rerun-request.yml` |
| `quorum/RUNBOOK.md` | What to do when the sync conflicts or fails, an image build or a secret scan fails, or a deployed image must be backed out |

Besides the suites named in its row above, `quorum-ci.yml`'s required `bot build and test` job
also runs the pytest suites of the other fork-patched Python packages (`core/runtime`,
`meeting-api`, `gateway`, `conformance`, `core/flows`, `transcription`, `core/agent`, `core/crm`,
`mcp`, `clients/slim`) and the `gmeet-capture`, `mixed-capture-core` and `transcribe-whisper`
module tests.

## Two sources

`quorum-images.yml` has an input `source`:

- `release` (default for dispatch, and what `quorum-upstream-sync.yml` dispatches for a new
  upstream release): upstream tag + our patches, below. Input `images`: `bot` (default:
  vexa-meet-join-env, vexa-bot, vexa-transcription-cpu, vexa-transcription-gpu) or `all` (those
  plus the control plane).
- `main`: a commit of this fork as committed, no patching (input `ref`: a branch or SHA, default
  `main`). Always builds every image in `images.json`. A push to `main` (outside docs/, *.md and
  .github/) runs this for the pushed commit. The upstream sync's own push does not (see above).

Our patches are merged on top of upstream `main`, which is ahead of the latest upstream release,
so they may not apply to a release tag. Then use `source: main`.

The image catalog (`images.json`) follows upstream's release build plan
(`node release/candidate-image-map.mjs emit-build-plan - <sha>`): bot, bot base, CPU
transcription, gateway, admin-api, meeting-api, runtime, mcp, agent-api, agent-worker,
credential-broker, flows, terminal, crm, signals. Not built: vexa-lite (not used by the Helm
chart) and the dashboard (`services/dashboard`, a separate client).
When upstream adds an image to its build plan, add it to `images.json`.

Each image x arch builds on a native runner (`ubuntu-24.04`, `ubuntu-24.04-arm`) and pushes by
digest. An image builds for linux/amd64 and linux/arm64 unless its `platforms` list in
`images.json` says otherwise (`vexa-transcription-gpu` is amd64 only). The publish job makes one
manifest list per image; it fails if the amd64 digest is missing, or if an arm64 digest was
recorded but is not in the list. The run's step summary and its `digests` artifact
(`digests.json`) list every image's index digest and per-platform digests.

## What "upstream tag + our patches" means

Our patches are the net diff between our `main` and the upstream commit it last merged:

    BASE  = git merge-base upstream/main <our commit>
    PATCH = git diff BASE <our commit> -- . ':(exclude).github'

The build checks out the upstream release tag (fetched from Vexa-ai/vexa, not from this fork)
and applies PATCH with `git apply --3way`. If it does not apply, the build fails; nothing is
published. `.github/` is excluded because it holds only CI files, which do not go into images.

## Image tags

For upstream tag `vX.Y.Z` each image gets:

- `vX.Y.Z-quorum.N`: N starts at 1 and increments each time the patch set changes for that tag.
- `vX.Y.Z-<short sha>`: the hivecommons commit the patch set came from.
- `vX.Y.Z-patch-<sha256 of PATCH, 12 hex>`: idempotency key. If it already exists for all
  images, the build is skipped (unless dispatched with `force: true`).

Deployments pin `vX.Y.Z-quorum.N` plus its digest.

For `source: main` at commit `<sha>` each image gets:

- `main-<short sha>-quorum`: immutable. Deployments pin this tag plus its digest. It is also the
  idempotency key: a commit already published is skipped unless dispatched with `force: true`.
- `main-quorum`: moves to the newest build of the tip of `main`. For people only; never deploy it.

Build from main by hand:

    gh workflow run quorum-images.yml --repo hivecommons/vexa --ref main -f source=main -f ref=main

## Deployment settings the fork's code expects

- **Listening tone trigger.** The bot plays its listening chime for the `speak` line set in
  `BOT_LISTENING_TONE_TRIGGER` (default `[[listening-tone]]`). Quorum's Vexa adapter
  (hivecommons/quorum `src/vexa/adapter.ts`, `LISTENING_TONE_TEXT`) sends `[[hive:listening-tone]]`.
  A Quorum deployment that moves `quorum.vexaCommit` to a commit with this setting must either set
  `runtime.listeningToneTrigger: "[[hive:listening-tone]]"` in its Helm values, or ship a Quorum
  that sends `[[listening-tone]]`. Otherwise the bot reads the token aloud as speech.
