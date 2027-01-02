- **Meeting-bot images build again on the Playwright 1.66.1 base (#28809).** The 1.66.1 image
  ships Node 26, which bundles no corepack and installs npm under `/usr/local`, so after the base
  move the bot image's builder could not activate pnpm and the env image's npm removal silently
  removed nothing — no `main-<sha>-quorum` bot images were published for the upgrade. pnpm now
  comes pinned from its registry tarball (digest-verified, like the aws CLI and uv fetches) and
  the package-manager removal covers both Node layouts.
