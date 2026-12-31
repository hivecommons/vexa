- **New guide: upgrading from 0.12 to 1.0 (hivecommons/hive#28891).** It replaces the 0.12 to 0.13 guide, which sent operators to
  releases that were never published. It covers Compose, Lite and Helm, what 1.0 removes, and how to go back. Old links lead to
  it. See [Upgrading from 0.12 to 1.0](/upgrade-to-1-0).
- **The upgrade guide's pinned release is checked (hivecommons/hive#28891).** `gate:docs-version` now fails when a literal in the
  guide names a release its `RELEASE` pin does not, so moving the pin cannot strand the page at a tag that was never published.
