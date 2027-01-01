- **Storage runs versitygw v1.12.0 (hivecommons/hive#28758).** Lite and Compose's `storage` sidecar (and the Helm test S3
  fixture) move from v1.11.0, pinned by digest. It carries newer OpenSSL and BusyBox packages and many fixes to the
  file-backed storage Vexa uses. `STORAGE_IMAGE` overrides it in Lite as before.
