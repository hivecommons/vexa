- **Terminal diagrams: KaTeX moves to 0.18.10, clearing GHSA-238p-pmpm-9mq7.** mermaid 11 still
  asks for KaTeX `^0.16`, which has no fixed release, so both the pnpm workspace and the terminal's
  npm lockfile now override it. Math in mermaid diagrams renders as before: the terminal uses
  KaTeX's MathML output, which is unchanged between 0.16.47 and 0.18.10. The advisory is gone from
  the OSV allow list (`security/known-advisories.md`).
