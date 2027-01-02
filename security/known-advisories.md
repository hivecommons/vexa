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

[`.github/workflows/quorum-image-cve-scan.yml`](../.github/workflows/quorum-image-cve-scan.yml) scans every
image the repository pins ([`scripts/pinned-images.mjs`](../scripts/pinned-images.mjs) lists them) weekly, and
on any change to a Dockerfile or `deploy/`. It fails on any fixed CRITICAL or HIGH finding that is not in
[`.github/trivy-ignore-third-party.yaml`](../.github/trivy-ignore-third-party.yaml).

**The rule:** fix a finding by moving the image. An entry is only for a finding with no fixed build to move to,
or where the move is not possible yet. Each entry names one advisory, one image (or file inside it) and the
package version, gives its reason, and expires. On that date the scan goes red and the finding is read again.
Before renewing an entry, check whether a newer build exists.

Counts below are from the [scan of 2026-12-30 with an empty allow list](https://github.com/hivecommons/vexa/actions/runs/52806180518). "Not assessed" means nobody has
checked whether Vexa can reach the vulnerable code; read it as "assume it can".

`python:3.12-slim`, `valkey/valkey` and `searxng/searxng` have no findings and no entries.

### `postgres:17-alpine`

Database for Compose, Helm and Lite. 33 findings; the pin is the tag's current build.

- **`gosu` (30, Go standard library 1.24.6; expires 2027-02-08).** Not reachable. `gosu` runs once at container
  start to drop from root. `govulncheck` 1.11.0 (database of 2026-12-16) on the amd64 binary from the pinned
  image finds none of the 30 advisories' vulnerable functions, and the binary contains no `net`, `crypto`, `mime` or
  `encoding` package at all. The arm64 binary was not checked. 1.20 is the newest `gosu`, and the project
  [does not rebuild](https://github.com/tianon/gosu/blob/master/SECURITY.md) for advisories in code it does not
  call, so expect to renew this until a release uses a newer Go.
- **BusyBox (3, CVE-2026-124747; expires 2027-01-25).** The bug is in `wget` resuming an FTP download. Vexa does
  not run `wget` in this image. Clears when Docker rebuilds the tag with BusyBox 1.38.0-r12.

### `node:22-trixie-slim`

Build and runtime base of the terminal, source of Node for the agent worker, and base of the mock bot (a CI test
image that is never published). 36 findings, expires 2027-02-01; the pin is the tag's current build.

All are in packages bundled inside npm 10.9.9 (`tar`, `cross-spawn`, `brace-expansion`, `pacote`, `sigstore`,
`picomatch`, `ip-address`, `http-cache-semantics`). npm runs only while an image builds, on the repository's own
lockfile and pinned packages. The terminal and agent-worker images then delete npm, and both scan clean.

Moving npm would not clear them: npm 12.2.3, the newest, still asks for `tar` 7, and most of the `tar` advisories
are fixed only in 8. They clear when Node 22 bundles a fixed npm, or at the move off Node 22, whose support ends
2027-04-30.

### `nvidia/cuda:12.3.2-cudnn9-runtime-ubuntu22.04`

Base of the GPU transcription image. 20 findings in Ubuntu's OpenSSL, GnuPG, `apt` and glibc, expires 2027-01-25.

The tag is not rebuilt, so the base keeps them. The Dockerfile upgrades the Ubuntu packages, and the image built from
it (`vexa-transcription-gpu`) scans clean. The candidate move to a newer CUDA 12 base is prepared and default-off —
the base rides the Dockerfile's `CUDA_BASE` arg, [`quorum-transcription-cuda12.yml`](../.github/workflows/quorum-transcription-cuda12.yml)
builds the candidate image, and [`runbooks/transcription-cuda12-cutover.md`](../runbooks/transcription-cuda12-cutover.md)
carries the GPU-host test, the per-host driver check and the rollback — tracked in
[hive#28810](https://github.com/hivecommons/hive/issues/28810).

### `mcr.microsoft.com/playwright:v1.66.1-noble`

Base of the bot images and of Lite. 22 findings, expires 2027-02-01: all in `tar` 7.5.22 bundled inside npm.
Their allow-file suppressions are the `node:22-trixie-slim` section's entries, not a section of their own: both
images ship npm at the same `/usr/local` path, so one set of entries covers both.

The tag never changes, so the base keeps them. `Dockerfile.env` upgrades the Ubuntu packages and deletes npm, and
`vexa-bot` and `vexa-meet-join-env` scan clean. Lite upgrades the Ubuntu packages, uses npm only while building, and
removes it in the final stage ([#172](https://github.com/hivecommons/vexa/pull/172)); this repository does not
build or scan Lite's image. npm 12.2.3 still requests `tar` 7, and these findings are fixed only in `tar` 8.

This base and Playwright's npm package are upgraded together because Playwright expects its matching browser build.

### `livekit/livekit-server:v1.14.1`

Media server for calls, off by default. 12 findings, expires 2027-01-25.

- **Go code in the binary (6).** Treat as reachable: `govulncheck` 1.11.0 finds the vulnerable functions linked into
  the binary. They are the standard library's HTTP client, multipart and JSON code (Go 1.27.4) and
  `golang.org/x/net` 0.63.0. v1.14.1 is the newest release and none carries the fixes, which are in Go 1.27.5 and
  `golang.org/x/net` 0.64.0.
- **BusyBox (6, CVE-2026-124747 and CVE-2026-38754).** `wget` resuming an FTP download, and the shell splitting a crafted
  string. Vexa runs `wget` here only for a loopback health check, without resume. Whether outside input can reach a shell
  script was not assessed. Clears with the next LiveKit release.

### `versity/versitygw:v1.12.0`

Object storage for Compose and Lite. 9 findings, expires 2027-01-18.

- **Go code in the binary (6).** Treat as reachable: `govulncheck` 1.11.0 finds the vulnerable functions linked into
  the binary. They are the standard library's HTTP client, multipart and JSON code (Go 1.27.4) and
  `golang.org/x/net` 0.63.0. v1.12.0 is the newest release and none carries the fixes, which are in Go 1.27.5 and
  `golang.org/x/net` 0.64.0.
- **BusyBox (3, CVE-2026-124747).** `wget` resuming an FTP download. Vexa runs `wget` here only for a loopback health check,
  without resume. Clears with the next versitygw release.

### `edoburu/pgbouncer:latest`

Helm's optional connection pooler, PgBouncer 1.26.2. 13 findings, expires 2027-01-25; the pin is the tag's current build.

- **BusyBox (9: CVE-2026-124747, CVE-2026-140044, CVE-2026-38754).** `wget` resuming an FTP download, the built-in web server,
  and the shell splitting a crafted string. Vexa runs neither `wget` nor the web server here. Whether outside input can reach
  the shell was not assessed; it runs the image's start script, on values from the chart.
- **OpenSSL (4: CVE-2026-107494, CVE-2026-124709).** Both are in QUIC, which the chart does not configure.

Clears when the image is rebuilt on a newer Alpine 3.24.

### `nginx:alpine-slim`

Load balancer for the transcription stack, nginx 1.31.11. 9 BusyBox findings, expires 2027-01-18; the pin is the tag's
current build.

CVE-2026-124747 is `wget` resuming an FTP download and CVE-2026-140044 is the built-in web server; Vexa runs neither.
CVE-2026-38754 is the shell splitting a crafted string. The shell runs only the image's start scripts; whether outside
input can reach them was not assessed. Clears when Docker rebuilds the tag on a newer Alpine 3.24.
