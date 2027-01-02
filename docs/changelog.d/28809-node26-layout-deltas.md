- **Scan suppressions and package-manager removal now match the Node 26 base's real layout (#28809).**
  The Playwright 1.66.1 image installs Node from the nodejs.org tarball into `/usr/local` — the same
  layout as `node:22-trixie-slim`, whose npm bundles the same `tar` 7.5.22 advisories — so the allow
  file's node:22 entries already suppressed this image's findings; the playwright section's `usr/lib`
  entries were dead paths that matched nothing, and retargeting them would have created a second set
  of entries with its own statement and expiry to drift. The section now defers to the node:22
  entries, which cover both images. The env image's npm/npx removal and the bot image's
  npm/npx/corepack/yarn removal drop both the `/usr/local` and `/usr` layout (lite kept npm for its
  build steps until #172 removed it from the final stage), so a future base that installs Node as
  a distro package stays stripped too, and CI says out loud that the bot image runs the base's
  Node 26 while the suite is validated on Node 22.
