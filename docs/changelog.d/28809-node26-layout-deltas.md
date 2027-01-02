- **Scan suppressions and package-manager removal now match the Node 26 base's real layout (#28809).**
  The Playwright 1.66.1 image installs Node from the nodejs.org tarball into `/usr/local`, so the
  third-party scan's `tar` suppressions — still pointing at the 1.56.0 NodeSource `usr/lib` paths —
  matched nothing: an unmatched entry leaves the finding unsuppressed, so the weekly raw-image scan
  would have gone red on npm's bundled `tar` advisories instead of recording them as accepted. They
  now name `usr/local/lib/node_modules/npm/**`, where the image actually ships npm. The env image's
  npm/npx removal and the bot image's npm/npx/corepack/yarn removal drop both the `/usr/local` and
  `/usr` layout (lite keeps npm for its build steps by design), so a future base that installs Node
  as a distro package stays stripped too, and CI says out loud that the bot image runs the base's
  Node 26 while the suite is validated on Node 22.
