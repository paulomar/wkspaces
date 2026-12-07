# Design

## Context

CI runs lint, typecheck, coverage, build and Chromium E2E (ubuntu). Distribution is unpacked
(no store). Motivation: see proposal.md - Why.

## Decisions

### D1. Edge E2E in CI
Matrix job `e2e` with `browser: [chromium, msedge]`; `playwright install --with-deps <browser>`
(Playwright installs stable Edge on ubuntu). Headless by default already.

### D2. Zip
`scripts/release-zip.mjs` zips `.output/chrome-mv3` with the system tool (`zip` on Linux/macOS,
PowerShell `Compress-Archive` on Windows) into the repo root. *Rejected:* `wxt zip` names the
file after the package and also produces a sources zip we do not need.

### D3. Release workflow
`.github/workflows/release.yml` on `push: tags: ['v*']`: install, `pnpm check`-equivalent
(lint, typecheck, coverage, build), zip, extract the changelog section for the version, `gh
release create <tag> <zip> --notes-file <section>` with `GITHUB_TOKEN` (`contents: write`).

### D4. Docs
README = user guide; CHANGELOG.md (Keep a Changelog style); docs/RELEASE.md = procedure and
manual checklist.

## Risks / Trade-offs
- [Edge install on CI runners can be slow] -> separate job, runs in parallel.
- [Real Google sign-in is not covered by automated tests] -> manual checklist before tagging.
