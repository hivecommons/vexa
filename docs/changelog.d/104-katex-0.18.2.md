- **The terminal's diagram rendering drops the vulnerable KaTeX build.** KaTeX, which Mermaid uses to
  render `$$…$$` math inside diagrams, was held at 0.16.47, the release GHSA-238p-pmpm-9mq7
  (prototype pollution through settings, Low) names. Both the workspace and the terminal's own
  npm lockfile now force it to 0.18.10 via an override, so the advisory no longer matches either
  lockfile and the two reviewed OSV ignore entries are gone. The math Mermaid renders is unchanged:
  it calls the same `renderToString` options, and Mermaid 12.2.0+ itself ships against KaTeX
  `^0.18`. See [hivecommons/quorum#104](https://github.com/hivecommons/quorum/issues/104).
