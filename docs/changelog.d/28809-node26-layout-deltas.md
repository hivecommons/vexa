- **Scan suppressions and package-manager removal now match the Node 26 base's real layout (#28809).**
  The Playwright 1.66.1 image installs Node from the nodejs.org tarball into `/usr/local`, so the
  third-party scan's `tar` suppressions — still pointing at the 1.56.0 NodeSource `usr/lib` paths —
  covered nothing and would have let a real npm-bundled `tar` advisory through the weekly raw-image
  scan; they now name `usr/local/lib/node_modules/npm/**`, where the image actually ships npm. The
  npm/npx/corepack/yarn removals in the env, bot and lite images drop both the `/usr/local` and
  `/usr` layout, so a future base that installs Node as a distro package stays stripped too, and CI
  says out loud that the bot image runs the base's Node 26 while the suite is validated on Node 22.
