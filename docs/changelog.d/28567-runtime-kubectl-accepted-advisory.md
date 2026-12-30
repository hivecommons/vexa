- **Runtime image: CVE-2026-97044 in the bundled `kubectl` 1.38.0 is a reviewed, expiring exception.**
  A scanner will report `golang.org/x/net` 0.63.0 in that binary. No `kubectl` release carries the fix yet,
  and `kubectl` does not reach the affected code. The exception ends on 2027-01-18 and is removed when a
  `kubectl` release ships `golang.org/x/net` 0.64.0 or later. See
  [`security/known-advisories.md`](https://github.com/hivecommons/vexa/blob/main/security/known-advisories.md).
