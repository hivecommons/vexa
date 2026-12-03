- **Refreshed pinned third-party image digests; `quorum-image-cve-scan` and `quorum-osv-scan` green again (#95).**
  `edoburu/pgbouncer`, `nginx:alpine-slim`, `node:22-trixie-slim`, `postgres:17-alpine`,
  `python:3.12-slim` and `valkey/valkey` move to the latest digest at their pinned tag, and
  `versity/versitygw` moves v1.10.0 to v1.11.0 (also by digest): all seven scan with no fixed
  CRITICAL or HIGH finding (Trivy 0.74.0). The six images with no newer digest or a version bump
  that would change behaviour (`fedirz/faster-whisper-server`, `litellm/litellm`,
  `livekit/livekit-server`, `mcr.microsoft.com/playwright`, `nvidia/cuda`, `python:3.10-slim`) stay
  on their pin; their newly-fixed findings are allow-listed in
  `.github/trivy-ignore-third-party.yaml` with the same reasoning already recorded for each image
  in `security/known-advisories.md`. Separately, `services/dashboard`'s `fast-xml-parser` 5.7.3
  dev-only transitive dependency picks up GHSA-7cfw-w2rf-f3jc in `osv-scanner.toml`, on the same
  not-in-the-image basis as its sibling fast-xml-parser advisory.
