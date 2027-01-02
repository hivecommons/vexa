- **The bot image builds again on the Playwright 1.66.1 base.** The new base ships Node from the
  nodejs.org tarball, which bundles no corepack, so the bot image's build failed with
  `corepack: not found` after the browser upgrade. The meet-join env image now installs a pinned
  corepack before stripping npm, and the npm/yarn cleanup steps in the bot and env images target
  the tarball's `/usr/local` paths — the old NodeSource paths removed nothing.
