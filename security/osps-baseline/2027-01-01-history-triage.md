# OSPS Baseline — history-only credential triage (2027-01-01)

The one-time triage that [quorum#560](https://github.com/hivecommons/quorum/issues/560) step 2
asked for and [quorum#569](https://github.com/hivecommons/quorum/issues/569) tracks: read the two
credential-bearing files that only history still holds — `.env.backup` and
`new_tests/demo_notebook.ipynb` — at every revision they appear in, decide whether each
credential-shaped value in them is live, and rotate anything live. **The OSPS scanner was not
re-run for this triage**; the 2026-07-02 assessment remains the latest scanner evidence.

**Verdict: all dead.** No value in either file's history is a live credential. Nothing to rotate
(nothing for [SECURITY.md](../../SECURITY.md) handling), and no history rewrite is warranted.

This record contains no credential values. Each is named by the environment variable or context
it appears in; the raw values remain only where they already were, in git history.

## Method

- Enumerate every revision of each file across every ref (`git rev-list --all -- <path>`),
  de-duplicate by blob SHA, and read each distinct blob in full.
- Classify every credential-shaped value by the service it authenticates to.
- Probe liveness with exactly one read-only call to the value's own service, where the service
  is reachable; a value whose service is unreachable by construction cannot be live off the
  machine it was captured on.
- Sweep every distinct blob for other credential shapes (AWS `AKIA`/`ASIA`, GitHub `ghp_`/
  `github_pat_`, OpenAI/Anthropic `sk-`/`sk-ant-`, Google `AIza`, Slack `xox*`, npm `npm_`,
  GitLab `glpat-`, JWTs, `BEGIN PRIVATE KEY` blocks): none found beyond the values below.
- Verify with gitleaks 8.30.1 (sha256-checked download, as the
  [`secret-scan` workflow](../../.github/workflows/quorum-secret-scan.yml) does) over every
  commit that created or modified either file, using this repository's own
  [`.gitleaks.toml`](../../.gitleaks.toml) and `--redact`: the findings are exactly the values
  classified below — the Telegram token (`telegram-bot-api-token`) and the transcription token
  (`generic-api-key`) in `.env.backup`, and `generic-api-key` hits on the locally-minted tokens
  in the notebook chain. The same pass also surfaced the adjacent notebooks recorded at the end.

## `.env.backup`

Copied from `deploy/env/env-example` (which is and was all placeholders) in e0175efe8
(2026-04-07) with real values pasted in, removed in 9d340cff1 (2026-04-09). Both commits reached
this repository's `main` through the upstream sync from `Vexa-ai/vexa`. Exactly one content
revision (blob `22ad08bd…`) exists in any ref; every other commit `git log --follow` lists only
touched the template the file was copied from.

| Value (by env name) | Authenticates to | Verdict | Evidence (probed 2027-01-01) |
|---|---|---|---|
| `TELEGRAM_BOT_TOKEN` (bot id 8573331281) | api.telegram.org | **Dead** | `GET /bot<token>/getMe` → `401 Unauthorized` |
| `VEXA_API_KEY` (a `vxa_bot_`-prefixed key) | api.cloud.vexa.ai | **Dead** | `GET /auth/me` with `X-API-Key` → `401 {"detail":"Invalid API key"}` |
| `BOT_API_TOKEN` (a `vxa_bot_`-prefixed key) | api.cloud.vexa.ai | **Dead** | Same probe → `401 {"detail":"Invalid API key"}` |
| `TRANSCRIPTION_SERVICE_TOKEN` | The transcription service at `http://172.17.0.1:8085` | **Not valid off the committer's host** | The URL is a Docker bridge address on the committer's own machine; the token never authenticated anything reachable from elsewhere, so history exposure grants nothing. Not probed — unroutable by construction. |
| `INTERNAL_API_SECRET` | The local compose stack's internal tier | **Not valid off the committer's host** | Not a template value: `git log -S` across every ref finds it only inside `.env.backup` itself, and the env templates ship `INTERNAL_API_SECRET` with no default. It is the compose stack's service-to-service secret — `deploy/compose/docker-compose.yml` passes it to the stack's containers, and the internal tier presents it as `X-Internal-Secret` — so the only services ever configured to accept it sat on the committer's own Docker network. Not probed — nothing reachable from elsewhere accepts it. |
| `ADMIN_API_TOKEN`/`ADMIN_TOKEN` (`changeme`), `DB_USER`/`DB_PASSWORD` (`postgres`), `MINIO_ACCESS_KEY`/`MINIO_SECRET_KEY` (repo defaults) | Local compose stack defaults | **Placeholders, not credentials** | Literal template values, published as defaults in `deploy/env/env-example` |

## `new_tests/demo_notebook.ipynb` → `nbs/1_load_tests.ipynb`

`git log --follow` chains this file into a rename: added as `new_tests/demo_notebook.ipynb`
2025-09-23 (ded57c31b2, "testing kit"), four distinct blobs under that path (modified 2025-09-24
twice and 2025-09-25), then renamed in the 2025-09-26 "cleanup" commit (34ba9583c) to
`nbs/1_load_tests.ipynb` at 99% similarity — the rename commit also rewrote the file (32
insertions, 38 deletions), so it mints a new blob rather than carrying the 2025-09-25 one
forward. As `nbs/1_load_tests.ipynb` it has eight more distinct blobs through 2025-11-27 and was
deleted 2026-04-05 (b9c8f14c3). All of it reached this repository through the upstream sync from
`Vexa-ai/vexa`. Thirteen distinct blobs in total, every one read in full.

| Value | Verdict | Evidence |
|---|---|---|
| 40-character user API keys minted at runtime by the notebook's own cells from the admin API of a `http://localhost:18056` dev instance, using the placeholder admin key `'token'`, and echoed back in recorded output — 20 distinct in the 2025-09-23 blob, 2 in the 2025-09-25 blob, the same 2 carried through the rename, 3 fresh in the 2025-11-27 blob | **Dead by construction** | The issuing instance was a throwaway localhost server, reachable only on the author's own machine; the tokens have no meaning anywhere else. |
| `ADMIN_API_KEY` set to a `vexa-admin-token-`-prefixed string, in two of the 2025-09-26 blobs, pointed at `https://devapi.cloud.vexa.ai` | **Published dev default, not a credential** | The value is one of the admin-key placeholders this repository itself has published: it sits in the published-value lists at HEAD (`deploy/compose/mint-dev-env.sh`, `deploy/helm/charts/vexa/templates/secret.yaml`, meeting-api's `config.v1.json` forbidden values — the services refuse exactly those at boot), so its presence in notebook history publishes nothing new. The `devapi.cloud.vexa.ai` host it was pointed at no longer resolves either (checked 2027-01-01; `api.cloud.vexa.ai` does, so it is not a resolver gap). |
| `meet.google.com` and `teams.live.com` URLs | Not credentials | Meeting links. |

## What was not checked

| Limit | Why |
|---|---|
| Liveness is as of 2027-01-01, from read-only probes only | A key answering `401` cannot later become live again, but the probe is a point-in-time check of the value's own service, nothing more. |
| The same commits exist in the upstream repository this fork syncs from (`Vexa-ai/vexa`) | Its history is that repository's own to triage; out of scope here. |
| `TRANSCRIPTION_SERVICE_TOKEN` not probed | Its service sits on a private Docker bridge address; unreachable from outside the committer's host by construction. |
| No fresh full-history sweep of every path | quorum#560's original full-history gitleaks run remains the reference for that. This triage covered the two named files' whole `--follow` chain and the same-class adjacent notebooks its verification pass surfaced, nothing beyond. |

## Adjacent findings (same class, outside the issue's named scope)

The gitleaks verification pass surfaced `generic-api-key` hits in four more history-only
notebooks of the same testing-kit family, none of which exists at `HEAD`:

| Path | Life on `main` | Content |
|---|---|---|
| `manual_tests/00.ipynb` | pre-2025-09-23 → deleted in the 2025-09-26 cleanup (34ba9583c) | recorded output against `http://localhost:18056`, locally-minted 40-character tokens, meeting links, `webhook-test.com` receiver URLs |
| `manual_tests/generic.ipynb` | same | same |
| `nbs/0_basic_test.ipynb` | added by the 2025-09-26 cleanup (34ba9583c) → deleted 2026-04-05 (b9c8f14c3) | same |
| `nbs/websockets.ipynb` | 2025-10-11 (e4cc490bf) → deleted 2026-04-05 (b9c8f14c3) | same |

No third-party credential shape appears in any of them, and every token in them was minted at
runtime from a throwaway `localhost:18056` dev instance. Same verdict: dead by construction. The
`webhook-test.com` URLs are receiver endpoints (test service — knowing the URL only lets you
post to it), not credentials. Recorded here so the next full-history pass does not rediscover
them as new.

## What this changes

Nothing in the repository's controls. The [`secret-scan` workflow](../../.github/workflows/quorum-secret-scan.yml)
(landed with [#158](https://github.com/hivecommons/vexa/pull/158)) already gates new commits, and
this triage closes the residual risk it could not reach: the history-only values are dead, so
there is nothing left to rotate and no reason to rewrite published history. [README.md](README.md)
records this outcome against `OSPS-BR-07.01`.
