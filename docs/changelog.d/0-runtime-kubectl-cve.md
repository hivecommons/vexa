- **The runtime image ships `kubectl` 1.38.0.** This clears eight of the nine HIGH advisories the
  image scan reports in the bundled binary. `kubectl` supports API servers 1.37 to 1.39 at this
  version, so check the Kubernetes backend on an older cluster before upgrading.
