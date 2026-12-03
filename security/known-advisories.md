# Known advisories — what the CVE scanners are told to accept, and why

The scanners in [`.github/workflows/quorum-osv-scan.yml`](../.github/workflows/quorum-osv-scan.yml) fail on any
vulnerability that is not listed in an allow file. Each allowed advisory is listed here with the reason and
the date it comes back for review. An entry is removed when the dependency that carries it moves.

## Dependencies (OSV-Scanner)

Allow files: [`osv-scanner.toml`](../osv-scanner.toml) (for `pnpm-lock.yaml`),
[`clients/terminal/osv-scanner.toml`](../clients/terminal/osv-scanner.toml) and
[`services/dashboard/osv-scanner.toml`](../services/dashboard/osv-scanner.toml). OSV-Scanner reads the
file beside each lockfile.

| Advisory | Package | Severity | Why it is accepted | Review by |
|---|---|---|---|---|
| [GHSA-g3hv-75wg-m249](https://osv.dev/GHSA-g3hv-75wg-m249) | `minimatch` 10.2.6 (`services/dashboard`) | Medium | Fixed only in 11.0.1, a major outside its parent's range: a dev-only transitive dependency of `@typescript-eslint/typescript-estree` (through `eslint-config-next` → `typescript-eslint`), which requires `minimatch ^10.2.2`. Run at lint time over the repository's own globs; not in the dashboard image. Revisit when upstream bumps. | 2027-01-25 |
| [GHSA-474x-hrwr-fgx4](https://osv.dev/GHSA-474x-hrwr-fgx4) | `fast-xml-parser` 5.7.3 (`services/dashboard`) | Low | Fixed in 5.12.0, which its parent does not admit: a dev-only transitive dependency pinned exactly to 5.7.3 by `@aws-sdk/xml-builder` 3.972.24 (through `@aws-sdk/core`). Later `@aws-sdk/xml-builder` releases drop `fast-xml-parser`, so this clears with the next AWS SDK bump. Not in the dashboard image. | 2027-01-25 |
| [GHSA-c859-jr93-m5j4](https://osv.dev/GHSA-c859-jr93-m5j4) | `minimatch` 10.2.6 (`services/dashboard`) | Medium | Fixed in 11.0.8, a major outside its parent's range: the same dev-only transitive path as GHSA-g3hv-75wg-m249 above. Run at lint time; not in the dashboard image. | 2027-01-25 |
| [GHSA-7cfw-w2rf-f3jc](https://osv.dev/GHSA-7cfw-w2rf-f3jc) | `fast-xml-parser` 5.7.3 (`services/dashboard`) | Low | Quadratic-time attribute scan, fixed in 5.12.1: the same dev-only transitive path as GHSA-474x-hrwr-fgx4 above (pinned to 5.7.3 by `@aws-sdk/xml-builder`). Not in the dashboard image, and nothing here calls the parser on attacker-controlled input. | 2027-01-25 |

### katex (the advisory this issue closed)

[GHSA-238p-pmpm-9mq7](https://osv.dev/GHSA-238p-pmpm-9mq7) (prototype pollution through settings) was
open against `katex` 0.16.47, reached through `mermaid` in the terminal's diagram rendering. Both
`pnpm-workspace.yaml` and `clients/terminal/package.json` now carry a `katex@<0.18.2` override to
`>=0.18.2 <0.18.11`, so the trees resolve to 0.18.10 and no advisory is open against it. The override
crosses the dependent's major deliberately: mermaid 11 declares `katex ^0.16.47`, but mermaid 12.2.0+
itself depends on `katex ^0.18.0` and calls the same `renderToString` options, so the cross-major jump is
the smaller, reversible change versus mermaid's 11→12 breaking release. The upper bound excludes 0.18.11,
which upstream published by mistake and deprecated. See [hivecommons/quorum#104](https://github.com/hivecommons/quorum/issues/104).

### adm-zip (the advisory the report left open)

[GHSA-vwc7-r8mq-g2x9](https://github.com/advisories/GHSA-vwc7-r8mq-g2x9) (extraction follows destination
symlinks) and six other `adm-zip` advisories are fixed in 0.6.1, published 2026-09-11. The workspace
override in [`pnpm-workspace.yaml`](../pnpm-workspace.yaml) now holds `adm-zip` at `^0.6.1`, and no
advisory is open against it. The exposure was narrow in any case: the only consumer is
`onnxruntime-node`'s postinstall, which unpacks the ONNX runtime archive it downloads itself into its own
package directory at install time. No Vexa code imports `adm-zip`, and nothing extracts a user-supplied
archive with it at runtime.

## Dependency review (pull requests)

[`.github/workflows/quorum-dependency-review.yml`](../.github/workflows/quorum-dependency-review.yml)
fails a pull request that adds a runtime dependency with a HIGH or CRITICAL advisory, or one licensed
outside FINOS Categories A and B (LGPL is Category X there, and in ADR-0004 since 2026-10-10).
`gate:licenses` holds its `allow-licenses` list to the same classifier. Its reviewed exceptions:

- **`typing-extensions`** is PSF-2.0 (its own `license_expression`); GitHub's licence detector reads the
  history section of the PSF licence file and reports GPL-1.0-or-later.
- **libvips behind `sharp`** (`@img/sharp-libvips-*`, and the `@img/sharp-wasm32` / `@img/sharp-win32-*`
  builds that bundle it; LGPL-3.0-or-later, Category X) remains only in
  `services/dashboard/package-lock.json`, the retiring 0.10 dashboard, which this line does not build and
  whose `next/image` uses it. The pnpm tree, and so the bot and Lite, load
  `core/meetings/modules/no-image-backend` instead, and the terminal's npm project loads its byte-identical
  copy (`clients/terminal/no-image-backend`), so neither installs libvips in any stage.
- **`json-schema`** 0.4.0 (the dashboard, through `@ai-sdk/provider`) declares `(AFL-2.1 OR BSD-3-Clause)`
  and is taken under BSD-3-Clause; GitHub's detector reads its licence files as an AND.
- **`robust-predicates`** 3.0.3 (the terminal, through `mermaid` → `d3` → `d3-delaunay` → `delaunator`)
  declares `Unlicense`, which is Category A and on the allow list. GitHub's detector reports
  `LicenseRef-scancode-public-domain AND Unlicense`, the first term read from the Unlicense's own
  public-domain dedication.

## Third-party images (Trivy)

[`.github/workflows/quorum-image-cve-scan.yml`](../.github/workflows/quorum-image-cve-scan.yml) scans
these images weekly and on any change to a Dockerfile, `deploy/` or the pinned-image list, failing on
any fixed CRITICAL or HIGH finding not listed here. Allow file: [`.github/trivy-ignore-third-party.yaml`](../.github/trivy-ignore-third-party.yaml), used only for the
third-party images the repository pins ([`scripts/pinned-images.mjs`](../scripts/pinned-images.mjs): every compose
file and Helm chart under `deploy/`, every tracked Dockerfile's base, `docker run` in `deploy/` scripts), never for
Vexa's own images. Each entry is a fixed CRITICAL or HIGH advisory inside an upstream image, scoped by
package URL to the package it was found in, and expires on 2026-12-31. Produced from a Trivy 0.74.0 scan
on 2026-10-10, updated 2026-12-02: six digest-only pins refreshed (`edoburu/pgbouncer`, `nginx:alpine-slim`,
`node:22-trixie-slim`, `postgres:17-alpine`, `python:3.12-slim`, `valkey/valkey`), new fixed findings
surfaced on the six images below that had no newer digest or an incompatible newer version available.

| Image | Role | Findings | Why it is accepted |
|---|---|---|---|
| `postgres:17-alpine` | Compose and Helm database | Go standard library inside `gosu` (1 critical, 24 high) | `gosu` runs once at container start to drop from root before exec'ing postgres and reads no network input. Clears when Docker rebuilds `gosu` with a newer Go; the digest pin moves with it. |
| `mcr.microsoft.com/playwright:v1.56.0-noble` | Base of `vexa-lite` and `vexa-bot` | npm's bundled `tar`, `glob`, `minimatch`, `brace-expansion`, `picomatch`, `sigstore`, `pacote`, `ip-address`, `cross-spawn`; Ubuntu `apt`, `libbrotli1`, OpenSSL and GnuPG | npm runs only while those images build. Moving the base moves the browser the bot joins meetings with, which is a release decision. |
| `litellm/litellm:v1.103.9` | `llm-shim`, off by default (Compose profile) | Python `filelock`, `dnspython`, `oauthlib`, `pyasn1`, `pypdf` and Wolfi `libexpat1`, `nodejs-26`, `openssl-4.0`, `py3-pip-wheel` in LiteLLM's image | Every LiteLLM release scanned on 2026-10-27 (v1.103.9 to v1.106.4) carries the `filelock` finding; the fix is a filelock major. v1.104 and later refuse to start without a master key, which this stateless shim does not set (llm-shim/README.md), so the pin stays on the v1.103 line until that is decided. |
| `livekit/livekit-server:v1.13.11` | Compose and Helm's WebRTC SFU | Alpine `busybox`, `libcrypto3`; Go's `golang.org/x/net` | v1.13.11 is the latest release (2026-10-25); the next release is taken when it is published. |
| `fedirz/faster-whisper-server:latest-cpu` (by digest) | Lite `LOCAL_STT`, opt-in | Python and Ubuntu packages, Pillow 10.4.0 among them; Ubuntu `apt`, `libbrotli1` | The image is no longer maintained upstream (its last CPU build is from 2024-10-01; the project continues as `ghcr.io/speaches-ai/speaches`). Pinned by digest so every install runs the bytes scanned here. speaches is not a drop-in replacement: it configures and loads models differently, and its `0.8.3-cpu` image scanned with more fixed CRITICAL and HIGH findings (45) than this one (19) on 2026-10-22. Replacing the sidecar is a separate change. |
| `node:22-trixie-slim` (by digest) | Base of the terminal and of the mock-bot CI image | npm's bundled `brace-expansion`, `pacote`, `ip-address`, `picomatch`, `sigstore` | The terminal's runtime stage removes npm, and the built terminal image scans clean (`quorum-image-cve-scan.yml`). The mock bot is a CI test image, never published; it moved off `node:20-slim` (6 critical, 33 high) for this base. |
| `nginx:alpine-slim` (by digest) | Transcription stack load balancer (`deploy/transcription`) | none | `nginx:alpine` of 2026-10-22 carried fixed `curl` and `brotli` advisories with no newer build; the stack moved to `nginx:alpine-slim` of 2026-10-24 (core modules only, all `nginx.conf` uses), which has no fixed CRITICAL or HIGH finding. |
| `python:3.10-slim` | Base of the operator-built CPU transcription image | `wheel`, `jaraco.context` shipped with the base's packaging tools; Debian `apt`, `libzstd1`, `zlib1g` | Vexa publishes no transcription image; the operator's build inherits them. Part of the transcription image decision (S72). |
| `nvidia/cuda:12.3.2-cudnn9-runtime-ubuntu22.04` | Base of the operator-built GPU transcription image | Ubuntu 22.04 OpenSSL, GnuPG and `apt` | As above; moving the CUDA base is part of the transcription image decision (S72). |

`valkey/valkey`, `edoburu/pgbouncer`, `searxng/searxng` and `python:3.12-slim` (the base of every Python service image) had no fixed CRITICAL or HIGH finding. `versity/versitygw:v1.11.0` (built with Go 1.27.3) and `searxng/searxng:2026.10.24-ef0ec03da` scanned the same on 2026-12-02; they replace v1.9.0, which still carried CVE-2026-111943, and 2026.9.5, which carried `certifi` GHSA-6q48-6c7w-9gw2.

Later the same day, re-running the scan against those digests (a newer Trivy database) surfaced further fixed
findings, none with a newer digest published yet: OpenSSL (`libssl3`/`libcrypto3`/`openssl`) across
`livekit/livekit-server`, `nginx:alpine-slim`, `edoburu/pgbouncer`, `postgres:17-alpine`, `valkey/valkey` and
`versity/versitygw`; `busybox` (`busybox-binsh`, `ssl_client`) across the same six Alpine images; `libapt-pkg`
(the shared-library split of `apt`) on `nvidia/cuda`, `fedirz/faster-whisper-server`,
`mcr.microsoft.com/playwright` and `python:3.10-slim`; PostgreSQL client libraries `libpq` and
`postgresql18-client` bundled in `edoburu/pgbouncer`; `libxml2` in `postgres:17-alpine`; and `zlib`/`musl` in
`edoburu/pgbouncer`. `node:22-trixie-slim`'s refreshed digest also carries a newer bundled npm `tar` (7.5.22,
up from 6.2.1), which newly fails on the same node-tar advisories `mcr.microsoft.com/playwright`'s own bundled
`tar` (7.4.3) already carries; both are accepted under the existing npm reasoning above.
