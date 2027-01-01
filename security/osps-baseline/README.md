# OSPS Baseline — self-assessments

Dated results of running the [OSPS Baseline](https://baseline.openssf.org/) scanner
([`ossf/pvtr-github-repo-scanner`](https://github.com/ossf/pvtr-github-repo-scanner)) against this
repository, kept as evidence for the FINOS Incubation commitment to
[OSPS Baseline Maturity Level 2](https://baseline.openssf.org/) (see
[finos/community#422](https://github.com/finos/community/issues/422)).

| Date | Scanner | Applicability | Result |
|---|---|---|---|
| 2026-07-02 | pvtr-github-repo-scanner v0.24.0 · catalog `osps-baseline-2026-02` | ML1 + ML2 | **28 passed · 0 failed · 1 warning** ([full results](2026-07-02-assessment.yaml)) |
| 2026-10-14 | none: documentation review for v0.13.3, **scanner not re-run** | ML1 + ML2 | what 0.13 changed and what was and was not checked ([review](2026-10-14-v0.13.3-review.md)); the scanner result above is still the latest |
| 2027-01-01 | none: one-time triage of the history-only credential findings (hivecommons/quorum#569), **scanner not re-run** | ML1 + ML2 | all dead: every credential-shaped value in `.env.backup` and `new_tests/demo_notebook.ipynb` across all history was probed or classified and none is live, so nothing needed rotation ([triage record](2027-01-01-history-triage.md)) |

The single warning is `OSPS-AC-04.01` ("GitHub Actions is disabled — manual review required"), a
scanner false-positive on this repository: Actions are enabled and the
[`gates` workflow](../../.github/workflows/gates.yml) runs on every push and pull request.

`OSPS-BR-07.01` ("Secret scanning is enabled and prevents pushing secrets") in the 2026-07-02
result describes GitHub secret scanning on the scanned upstream repository, `Vexa-ai/vexa-core`. It
does not describe this fork: until `quorum-secret-scan.yml` landed, no CI job here scanned commits
for credentials, and a full-history gitleaks run found credential-shaped values in files that only
history still holds (hivecommons/quorum#560). The fork's control is now the
[`secret-scan` workflow](../../.github/workflows/quorum-secret-scan.yml), gitleaks over every pull
request, push to `main` and upstream-sync merge, tuned by [`.gitleaks.toml`](../../.gitleaks.toml).
It scans new commits only. The history findings were triaged once on 2027-01-01
([record](2027-01-01-history-triage.md)): every credential-shaped value in the two history-only
files is dead, so there was nothing to rotate and no reason to rewrite published history. The CI
workflow detects a secret after it reaches the remote, so it is not equivalent to a control that
prevents the push before the secret is stored remotely.

When re-recording BR-07.01, run the scanner's [Local
Usage](https://github.com/ossf/pvtr-github-repo-scanner#local-usage) flow with the repository in
`config.yml` set to `hivecommons/vexa` (not `Vexa-ai/vexa-core`) and catalog
`osps-baseline-2026-02`. Save the dated assessment as
`security/osps-baseline/<YYYY-MM-DD>-assessment.yaml`, add the dated result to the table above,
and update this BR-07.01 paragraph from the new finding. Strip the raw `payload` section before
commit as described below. Do not copy the upstream result or mark this control passed unless the
new fork assessment records that behavior and the repository evidence supports it.

Result files are sanitized before commit: the scanner's raw `payload` section (scraped repository
data, which embeds the API token used for the scan) is stripped; the `evaluation-suites` assessment
results are kept verbatim.

The 2026-07-02 assessment can be reproduced with the linked Local Usage flow by pointing
`config.yml` at `Vexa-ai/vexa-core` with catalog `osps-baseline-2026-02`.
