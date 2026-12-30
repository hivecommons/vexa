# Known advisories — what the CVE scanners are told to accept, and why

The scanners in [`.github/workflows/quorum-osv-scan.yml`](../.github/workflows/quorum-osv-scan.yml) fail on any
vulnerability that is not listed in an allow file. Each allowed advisory is listed here with the reason and
the date it comes back for review. An entry is removed when the dependency that carries it moves.

## Dependencies (OSV-Scanner)

Allow files: [`osv-scanner.toml`](../osv-scanner.toml) (for `pnpm-lock.yaml`),
[`clients/terminal/osv-scanner.toml`](../clients/terminal/osv-scanner.toml),
[`services/dashboard/osv-scanner.toml`](../services/dashboard/osv-scanner.toml) and
[`core/identity/services/admin-api/osv-scanner.toml`](../core/identity/services/admin-api/osv-scanner.toml). OSV-Scanner reads the
file beside each lockfile.

| Advisory | Package | Severity | Why it is accepted | Review by |
|---|---|---|---|---|
| [GHSA-g3hv-75wg-m249](https://osv.dev/GHSA-g3hv-75wg-m249) | `minimatch` 10.2.6 (`services/dashboard`) | Medium | Fixed only in 11.0.1, a major outside its parent's range: a dev-only transitive dependency of `@typescript-eslint/typescript-estree` (through `eslint-config-next` → `typescript-eslint`), which requires `minimatch ^10.2.2`. Run at lint time over the repository's own globs; not in the dashboard image. Revisit when upstream bumps. | 2027-01-25 |
| [GHSA-474x-hrwr-fgx4](https://osv.dev/GHSA-474x-hrwr-fgx4) | `fast-xml-parser` 5.7.3 (`services/dashboard`) | Low | Fixed in 5.12.0, which its parent does not admit: a dev-only transitive dependency pinned exactly to 5.7.3 by `@aws-sdk/xml-builder` 3.972.24 (through `@aws-sdk/core`). Later `@aws-sdk/xml-builder` releases drop `fast-xml-parser`, so this clears with the next AWS SDK bump. Not in the dashboard image. | 2027-01-25 |
| [GHSA-c859-jr93-m5j4](https://osv.dev/GHSA-c859-jr93-m5j4) | `minimatch` 10.2.6 (`services/dashboard`) | Medium | Fixed in 11.0.8, a major outside its parent's range: the same dev-only transitive path as GHSA-g3hv-75wg-m249 above. Run at lint time; not in the dashboard image. | 2027-01-25 |
| [GHSA-7cfw-w2rf-f3jc](https://osv.dev/GHSA-7cfw-w2rf-f3jc) | `fast-xml-parser` 5.7.3 (`services/dashboard`) | Low | Quadratic-time attribute scan, fixed in 5.12.1: the same dev-only transitive path as GHSA-474x-hrwr-fgx4 above (pinned to 5.7.3 by `@aws-sdk/xml-builder`). Not in the dashboard image, and nothing here calls the parser on attacker-controlled input. | 2027-01-25 |
| [GHSA-c6wh-w8c3-cv3g](https://osv.dev/GHSA-c6wh-w8c3-cv3g) | `glob` 7.2.3 (`pnpm-lock.yaml`) | Medium | Fixed only in 14.0.6, a major outside its parent's range: transitive of `rimraf` 3.0.2, pinned by `puppeteer-extra-plugin-user-data-dir` 2.4.1. Used to delete the bot's own temp browser profile, never over attacker-supplied patterns. Revisit when puppeteer-extra moves off `rimraf` 3. | 2027-01-25 |
| [GHSA-rr9w-vmjp-9cg9](https://osv.dev/GHSA-rr9w-vmjp-9cg9) | `pillow` 13.0.0 (`core/identity/services/admin-api`) | Medium | No fixed release yet (affects `<= 13.0.0`). The crash needs `ImageMath` integer divide or modulo over a mode-`I` image (reachable from a crafted TIFF). admin-api only decodes, transposes, converts and re-encodes person photos (`person_photos.clean`), which `sniff` restricts to JPEG, PNG and WebP, and nothing in the repository calls `ImageMath`. Bump `pillow` when a patched release ships. | 2027-01-25 |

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

## Published images (Trivy)

The same workflow scans every image this repository publishes, weekly and on dispatch, and those are
expected to scan clean: a finding is fixed by moving the package. The one exception is a prebuilt upstream
binary with no fixed release to move to, whose vulnerable code is not reached. Allow file:
[`.github/trivy-ignore-built.yaml`](../.github/trivy-ignore-built.yaml), each entry scoped to one file and one
package version, with an expiry that turns the scan red again.

| Advisory | Where | Severity | Why it is accepted | Expires |
|---|---|---|---|---|
| [CVE-2026-97044](https://pkg.go.dev/vuln/GO-2026-7051) | `golang.org/x/net` 0.63.0 in the `kubectl` 1.38.0 release binary (`vexa-runtime`, `usr/local/bin/kubectl`) | High | Fixed in `golang.org/x/net` 0.64.0. 1.38.0 is the newest kubectl release and none carries the fix (checked 2026-12-30). Not reachable in this binary, see below. | 2027-01-18 |

The advisory is excessive CPU use when `golang.org/x/net/idna` converts a long, invalid Unicode hostname. In
kubectl 1.38.0:

- The only code that calls that package is `authorityAddr` in `golang.org/x/net/http2`, used only by
  `roundTripViaPool`, which runs only when the program supplies its own HTTP/2 connection pool. Kubernetes'
  client (`k8s.io/apimachinery/pkg/util/net`) does not, and no module in the build sets one.
- Ordinary requests have their hostname converted by Go's own `net/http`. The same advisory covers that copy
  and lists it as fixed in Go 1.27.5, the version the release binary is built with.
- The hostname is not user input either: the runtime's Kubernetes backend and the chart's password hook call
  the cluster's own API server, and meeting or user data never chooses the host.

This was read from the source of the pinned modules and the symbols linked into the release binary, not from a
run of `govulncheck`. OSV also lists [CVE-2026-97047](https://pkg.go.dev/vuln/GO-2026-7052) for
`golang.org/x/net` 0.63.0. Trivy did not report it on this image on 2026-12-30, so it has no entry; it is in
the HTTP/2 server's response writer, which is not linked into kubectl.

**To clear it:** when a kubectl release ships `golang.org/x/net` 0.64.0 or later (`go version -m kubectl` lists
it; 1.38.1 is scheduled for 2027-01-12), move `KUBECTL_VERSION` in
[`core/runtime/Dockerfile`](../core/runtime/Dockerfile) and delete the entry. The first weekly scan after that
date is 2027-01-18, when the entry has expired. If 1.38.1 does not carry the fix, repeat the check above
before renewing.

## Third-party images (Trivy)

[`.github/workflows/quorum-image-cve-scan.yml`](../.github/workflows/quorum-image-cve-scan.yml) scans
these images weekly and on any change to a Dockerfile, `deploy/` or the pinned-image list, failing on
any fixed CRITICAL or HIGH finding not listed here. Allow file: [`.github/trivy-ignore-third-party.yaml`](../.github/trivy-ignore-third-party.yaml), used only for the
third-party images the repository pins ([`scripts/pinned-images.mjs`](../scripts/pinned-images.mjs): every compose
file and Helm chart under `deploy/`, every tracked Dockerfile's base, `docker run` in `deploy/` scripts), never for
Vexa's own images. Each entry is a fixed CRITICAL or HIGH advisory inside an upstream image, scoped by
package URL to the package it was found in, and expires on the date it comes back for review. There are two
tiers. Findings that should clear with an upstream rebuild expire 2026-12-19, two weeks out, so the next scan
re-reads them promptly. Findings that cannot clear under the present rules (an abandoned upstream, an
immutable version tag, an end-of-life base) expire 2026-12-31. Produced from a Trivy 0.74.0 scan on
2026-10-10, updated 2026-12-02: six digest-only pins refreshed (`edoburu/pgbouncer`, `nginx:alpine-slim`,
`node:22-trixie-slim`, `postgres:17-alpine`, `python:3.12-slim`, `valkey/valkey`), new fixed findings
surfaced on the six images below that had no newer digest or an incompatible newer version available.
Updated 2026-12-05: a newer Trivy database surfaced fixed findings on five images whose pinned tag still
resolves to the same digest upstream (`docker buildx imagetools inspect` and `crane digest` agree with every
pin): `certifi` in `fedirz/faster-whisper-server`, `cross-spawn` in `mcr.microsoft.com/playwright` and
`node:22-trixie-slim`, and Debian OpenSSL in `node:22-trixie-slim`, `python:3.12-slim` and `python:3.10-slim`.

| Image | Role | Findings | Why it is accepted |
|---|---|---|---|
| `postgres:17-alpine` | Compose and Helm database | Go standard library inside `gosu` (1 critical, 24 high) | `gosu` runs once at container start to drop from root before exec'ing postgres and reads no network input. Clears when Docker rebuilds `gosu` with a newer Go; the digest pin moves with it. |
| `mcr.microsoft.com/playwright:v1.56.0-noble` | Base of `vexa-lite` and `vexa-bot` | npm's bundled `tar`, `glob`, `minimatch`, `brace-expansion`, `picomatch`, `sigstore`, `pacote`, `ip-address`, `cross-spawn` 7.0.6 (CVE-2026-137198); Ubuntu `apt`, `libbrotli1`, OpenSSL and GnuPG | npm runs only while those images build. Moving the base moves the browser the bot joins meetings with, which is a release decision. `cross-spawn` 7.0.6 is npm's own bundled copy; the `v1.56.0` tag is immutable, so the fix (7.1.0) arrives only with a Playwright version bump, which is a release decision. Expires 2026-12-31. |
| `litellm/litellm:v1.103.9` | `llm-shim`, off by default (Compose profile) | Python `filelock`, `dnspython`, `oauthlib`, `pyasn1`, `pypdf` and Wolfi `libexpat1`, `nodejs-26`, `openssl-4.0`, `py3-pip-wheel` in LiteLLM's image | Every LiteLLM release scanned on 2026-10-27 (v1.103.9 to v1.106.4) carries the `filelock` finding; the fix is a filelock major. v1.104 and later refuse to start without a master key, which this stateless shim does not set (llm-shim/README.md), so the pin stays on the v1.103 line until that is decided. |
| `livekit/livekit-server:v1.13.11` | Compose and Helm's WebRTC SFU | Alpine `busybox`, `libcrypto3`; Go's `golang.org/x/net` and `github.com/klauspost/compress` | v1.13.11 is the latest release (2026-10-25); the next release is taken when it is published. |
| `fedirz/faster-whisper-server:latest-cpu` (by digest) | Lite `LOCAL_STT`, opt-in | Python and Ubuntu packages, Pillow 10.4.0 and `certifi` 2024.8.30 (CVE-2026-144304) among them; Ubuntu `apt`, `libbrotli1` | The image is no longer maintained upstream (its last CPU build is from 2024-10-01; the project continues as `ghcr.io/speaches-ai/speaches`). Pinned by digest so every install runs the bytes scanned here. speaches is not a drop-in replacement: it configures and loads models differently, and its `0.8.3-cpu` image scanned with more fixed CRITICAL and HIGH findings (45) than this one (19) on 2026-10-22. `certifi`'s fix is 2026.10.18, which only a rebuild of the abandoned image would carry. Replacing the sidecar with speaches is a separate change, and is the only route to clearing it. Expires 2026-12-31. |
| `node:22-trixie-slim` (by digest) | Base of the terminal and of the mock-bot CI image | npm's bundled `brace-expansion`, `pacote`, `ip-address`, `picomatch`, `sigstore`, `cross-spawn` 7.0.6 (CVE-2026-137198); Debian 13.8 `libssl3t64` and `openssl-provider-legacy` 3.5.9 (CVE-2026-107494, CVE-2026-124709) | The terminal's runtime stage removes npm, and the built terminal image scans clean (`quorum-image-cve-scan.yml`). The mock bot is a CI test image, never published; it moved off `node:20-slim` (6 critical, 33 high) for this base. The OpenSSL fix is 3.5.10-1~deb13u1, published in Debian but not yet in a Docker Library build for this tag; it clears on the next rebuild, so it expires 2026-12-19. `cross-spawn` clears with the same rebuild's newer npm, but shares its entry with the immutable Playwright tag, so it expires 2026-12-31. |
| `nginx:alpine-slim` (by digest) | Transcription stack load balancer (`deploy/transcription`) | none | `nginx:alpine` of 2026-10-22 carried fixed `curl` and `brotli` advisories with no newer build; the stack moved to `nginx:alpine-slim` of 2026-10-24 (core modules only, all `nginx.conf` uses), which has no fixed CRITICAL or HIGH finding. |
| `python:3.10-slim` | Base of the operator-built CPU transcription image | `wheel`, `jaraco.context` shipped with the base's packaging tools; Debian `apt`, `libzstd1`, `zlib1g`; Debian 13.7 `libssl3t64`, `openssl`, `openssl-provider-legacy` 3.5.7 (CVE-2026-107494, CVE-2026-124709) | Vexa publishes no transcription image; the operator's build inherits them. `python:3.10` reached end of life in October 2026 and Docker Library no longer rebuilds the `3.10-slim` tag with Debian security updates, so the OpenSSL fix (3.5.10-1~deb13u1) will not arrive; a 3.12 or 3.13 base, or a replacement transcription image, is needed. Part of the transcription image decision (S72). Expires 2026-12-31. |
| `python:3.12-slim` (by digest) | Base of every Python service image | Debian 13.8 `libssl3t64`, `openssl`, `openssl-provider-legacy` 3.5.9 (CVE-2026-107494, CVE-2026-124709) | The fix is OpenSSL 3.5.10-1~deb13u1, published in Debian but not in the digest Docker Library built for this tag; every Python service image Vexa publishes is built FROM it. Clears on the next Docker Library rebuild, which is expected within days. Expires 2026-12-19. |
| `nvidia/cuda:12.3.2-cudnn9-runtime-ubuntu22.04` | Base of the operator-built GPU transcription image | Ubuntu 22.04 OpenSSL, GnuPG and `apt` | As above; moving the CUDA base is part of the transcription image decision (S72). |

`valkey/valkey`, `edoburu/pgbouncer` and `searxng/searxng` had no fixed CRITICAL or HIGH finding. `versity/versitygw:v1.11.0` (built with Go 1.27.3) and `searxng/searxng:2026.10.24-ef0ec03da` scanned the same on 2026-12-02; they replace v1.9.0, which still carried CVE-2026-111943, and 2026.9.5, which carried `certifi` GHSA-6q48-6c7w-9gw2.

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

On 2026-12-05 a newer Trivy database turned five of the pinned images red again, with no digest change upstream
(verified per tag: the current digest equals the pin). None is fixable by moving a pin. The Debian OpenSSL
findings in `node:22-trixie-slim` and `python:3.12-slim` clear when Docker Library rebuilds those tags with
OpenSSL 3.5.10-1~deb13u1 and are re-read on 2026-12-19. The other three need a decision, not a rebuild:
`mcr.microsoft.com/playwright` carries `cross-spawn` 7.0.6 until the Playwright version is bumped,
`fedirz/faster-whisper-server` carries `certifi` 2024.8.30 until it is replaced (speaches), and
`python:3.10-slim` carries OpenSSL 3.5.7 because the 3.10 line is end of life; those expire 2026-12-31.

On 2026-12-10 newly published advisories turned six pinned images red on every pull request: glibc
(`libc-bin`, `libc6`, CVE-2026-136270) in `python:3.12-slim`, `python:3.10-slim`, `node:22-trixie-slim`,
`mcr.microsoft.com/playwright`, `nvidia/cuda` and `fedirz/faster-whisper-server`; `dbus` (CVE-2026-143951)
in `mcr.microsoft.com/playwright` and `fedirz/faster-whisper-server`; and npm's bundled `tar`
(CVE-2026-140118, CVE-2026-140119) in `mcr.microsoft.com/playwright` and `node:22-trixie-slim`. Each tag was
resolved against its registry: only `node:22-trixie-slim` has a newer digest (a Node 22.24.0 rebuild of
2026-12-09), and the pin moves to it, but it sits on the same Debian layer (glibc 2.41-12+deb13u5) and
bundles the same npm 10.9.9 with `tar` 7.5.22, so it does not clear these findings. Every other pin is still
the current digest of its tag. The Debian 13.8 glibc finding in `node:22-trixie-slim` and `python:3.12-slim`
clears on the next Docker Library rebuild (fix 2.41-12+deb13u6) and is re-read on 2026-12-19; the rest
follow each image's existing reasoning above (immutable Playwright tag, end-of-life `python:3.10`,
unmaintained `fedirz/faster-whisper-server`, the S72 transcription image decision for `nvidia/cuda`) and
expire 2026-12-31.

On 2026-12-14 two newly published advisories turned two pinned images red on every pull request, both
against pins that are already the current digest of their tag (`crane digest` reports the same digest as
the pin for `litellm/litellm:v1.103.9` and `livekit/livekit-server:v1.13.11`), so neither is fixable by
moving a pin. `nodejs-26` in `litellm` (CVE-2026-143941 on the first scan; the current Trivy database
reports the same package as CVE-2026-143942, CVE-2026-143943 and CVE-2026-143948, all fixed in 26.15.0-r0)
follows the v1.103 freeze above: v1.104 and later refuse to start without a master key.
`github.com/klauspost/compress` in `livekit-server`
(CVE-2026-116591, fixed 1.20.2) is linked into the upstream binary and clears with the next release. Both
expire 2026-12-31. The same run also hit Trivy's default 5m analysis timeout on the large
`mcr.microsoft.com/playwright` image (a timeout, not a finding); `quorum-image-cve-scan.yml` now passes a
20m `timeout` for every third-party image and allows the job 30 minutes.


On 2026-12-24 the weekly scan's new findings were re-read. `python:3.12-slim`, `node:22-trixie-slim`,
`postgres:17-alpine` and `valkey/valkey:8-alpine` had newer digests carrying fixes, and the pins move to
them. Accepted until 2026-12-31, with no build carrying the fix: `busybox` in `livekit-server`,
`nginx:alpine-slim`, `edoburu/pgbouncer` and `versitygw` v1.11.0; Go `golang.org/x/net` and standard
library in `livekit-server`, `versitygw` and postgres' `gosu`; shadow (CVE-2026-150246) in
`python:3.10-slim` and Playwright; glibc and `nodejs-26` in `litellm` (v1.103 freeze above). `versitygw`
v1.12.0 has a newer `busybox` but not the Go fixes; moving the object store's version is left as its own
change.

The pull request run of the same 2026-12-24 re-read surfaced four more findings the weekly run could
not see, all against pins that are the current digest of their tag (checked 2026-12-24): a second
`litellm` glibc advisory (CVE-2026-146838, the same 2.44-r9 packages as CVE-2026-136270, fixed
2.44-r34) and `litellm`'s `pypdf` 6.21.2 (CVE-2026-150312, fixed 7.2.0), both under the v1.103 freeze
above; `busybox` 1.38.0-r9 in the freshly re-pinned `postgres:17-alpine` (CVE-2026-124747, fixed
1.38.0-r12, not yet in a Docker Library build of the tag); and npm's bundled
`http-cache-semantics` 4.2.0 (CVE-2026-93750, fixed 4.3.0) in `node:22-trixie-slim` and Playwright,
which no npm release bundled in those bases carries. All are accepted until 2026-12-31.
