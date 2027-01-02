- **vexa-lite no longer ships `npm` or `npx`.** The all-in-one image kept the npm its Playwright
  base bundles after using it to install Claude Code; npm's bundled dependencies (tar among them)
  carry advisories no npm release clears, so the final stage now removes npm right after that
  install — the same shape as the agent-worker image.
