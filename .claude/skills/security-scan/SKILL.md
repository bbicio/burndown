---
name: security-scan
description: Use when the user asks for a security scan, a vulnerability check of the whole codebase, a SAST/secret/dependency scan, or names Semgrep, Gitleaks or Trivy — runs the three tools in throwaway Docker containers and writes a triaged report. Use it instead of /security-review when the question is about the whole repository, its git history, or its Docker images rather than the current branch's diff.
---

# Security scan

Runs three external scanners, each in a `docker run --rm` container with the repository mounted read-only, then triages their output into a report. The findings come from the tools' own rules, not from this project's conventions; your job is to verify them, not to produce them.

| Tool | Finds |
|---|---|
| Semgrep | insecure code patterns in the application code: `api/`, `js/`, the root pages, Dockerfiles, compose files |
| Gitleaks | secrets in every commit of the git history, Markdown included (values redacted) |
| Trivy | known CVEs in npm lockfiles and in the stack's images, Dockerfile/compose misconfigurations, secrets in application files |

Semgrep and Trivy's file scan skip what is not part of the running app: `docs/`, `handbook/`, `scripts/`, `.claude/`, Markdown and tests. Gitleaks deliberately does not: a secret pasted into a plan or a test is just as leaked.

Semgrep reports `PartialParsing` errors on the root pages: its HTML parser does not understand Vue template expressions (`v-if="a && b"`). The `<script>` code is in `js/pages/`, which parses fully, so these errors are expected. List them under Coverage, and do not treat them as a tool failure.

**Verification only.** Do not fix anything during this skill, not even an obvious one-liner: a fix decided while triaging skips the design and review steps every other change goes through. Findings go to the report; fixes go through `audit-to-brief` afterwards.

## Step 1 — run the scanners

From the repo root (main checkout or a worktree), in the Bash tool:

```bash
bash .claude/skills/security-scan/scripts/scan.sh
```

- It needs Docker running and network access (images, Semgrep rule packs, Trivy's vulnerability DB). The first run pulls about 1 GB; later runs reuse the images and the `trivy-cache-pdash` volume.
- It never runs `docker compose` and never touches a running container or a data volume. It only reads local images with `docker save`. Do not change that: the main stack's Docker safety rules in CLAUDE.md apply to anything that touches the stack.
- Output goes to `security-reports/<timestamp>/` in the main checkout (gitignored). Pass another directory as the first argument to change it.
- It takes about 20 minutes (Semgrep alone about 10): run it with `run_in_background` and wait for the notification.
- To re-run only some steps, set `SCAN_ONLY` (any of `semgrep gitleaks trivy-fs trivy-images`), e.g. `SCAN_ONLY=semgrep bash …/scan.sh <dir>`.

Then read `run.log`. A non-zero exit or a missing JSON for a tool means that tool did not scan: look at `<tool>.stdout.log`, and if you cannot fix the invocation, say in the report that the tool did not run. A scanner that failed silently must not read as "no findings".

## Step 2 — digest

```bash
node .claude/skills/security-scan/scripts/summarize.mjs <output-dir> > <output-dir>/digest.md
```

The digest is the untriaged list: counts per tool and severity, one row per finding.

## Step 3 — triage

Go through every finding in the digest. For each one, open the cited code (or the package or image) and decide:

- **Confirmed**: the vulnerable pattern is reachable with attacker-influenced input, or the secret is real, or the vulnerable package is actually loaded at runtime.
- **False positive**: say exactly why, citing the code that makes it safe (e.g. the query is parameterised at `file:line`, the value comes from a constant). "The project has a guard test for this" counts only if you read the test and it covers that exact path.
- **Needs a human**: you cannot tell from the code alone.

Triage from evidence in the code, not from the project's docs or past review reports: those describe intent, and the point of this scan is a view that does not inherit it.

Group identical findings (the same rule across many files, or the same CVE in several images) into one entry with the list of locations. Triage the group once, and look at a sample of locations, not just one.

Specific guidance:
- **Gitleaks**: a secret found in history stays compromised even if a later commit deleted it, and it is worth knowing whether that commit reached Bitbucket. The remedy is rotation, not history rewriting. Test fixtures and example values are false positives only if they are visibly fake.
- **Trivy CVEs**: separate packages used at runtime from dev-only ones (vitest, jsdom and the root `package.json` are never served). For image CVEs, note whether a newer tag of the base image fixes them. Base-OS CVEs with no fix are listed, not escalated.
- **Semgrep**: most noise comes from generic rules on front-end code. A `v-html`/`innerHTML` finding is confirmed only if the value can carry user-supplied text without going through `esc()`.

Rate each confirmed finding Critical / High / Medium / Low by exploitability in this app (who can reach it: anonymous, any user, admin only), not by the tool's label. When you differ from the tool's label, say so.

## Step 4 — report

Write `<output-dir>/report.md` with this structure:

```markdown
# Security scan — <date>

Commit `<sha>` · tools: Semgrep <v>, Gitleaks <v>, Trivy <v> · <which tools ran / failed>

## Summary
<3–5 lines: confirmed counts by severity, the one or two that matter most, anything not scanned>

## Confirmed findings
### S-01 <title> — <Critical|High|Medium|Low>
- Tool / rule: …
- Where: `file:line` (+ other locations)
- Why it is exploitable: …
- Who can reach it: anonymous | any user | admin
- Suggested direction (not a fix): …

## Needs a human
…

## False positives
| Tool | Rule | Where | Why safe |

## Coverage
What was scanned, what was skipped (images not present locally, tools that failed) and what these tools cannot find: authorisation logic, IDOR, business-logic flaws. Those need ZAP, a cold-context review or a manual pentest.
```

The report holds vulnerability details: keep it in the gitignored `security-reports/`, and do not commit it, paste it into an issue or send it to an external service unless the user asks.

## Step 5 — hand back

Tell the user, in their language: where the report is, the confirmed counts by severity, the top items, and what did not run. Offer `audit-to-brief` to turn the confirmed findings into fix cycles. Stop there.

## Updating the tool versions

The image tags are pinned at the top of `.claude/skills/security-scan/scripts/scan.sh`. To update one, choose a release at least two weeks old, change the tag, and run the scan once to check that its JSON output still parses in `summarize.mjs`.
