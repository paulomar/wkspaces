# Tasks

## 1. Prepare

- [ ] 1.1 Set the no-reply address in this repository's local Git configuration
- [ ] 1.2 Back up a mirror clone and download all releases (archives and notes)
- [ ] 1.3 Clean a copy with `git filter-repo` as in design D2

## 2. New repository

- [ ] 2.1 Rename the old repository to `wkspaces-private`; create `wkspaces`, private, with Actions disabled
- [ ] 2.2 Push branches and tags, recreate the releases, copy the repository variable and description
- [ ] 2.3 Run the publication gate (design D3) on a fresh clone and record the result; stop on any failure

## 3. Publish

- [ ] 3.1 Make the repository public and enable Actions; confirm that a CI run starts
- [ ] 3.2 Turn on secret scanning, push protection, private vulnerability reports and approval for first-time contributors
- [ ] 3.3 Point the local folder to the new repository and realign the branches; confirm that `.keys/` and `.env.local` are intact
- [ ] 3.4 Archive the old repository

## 4. Project files

- [ ] 4.1 On `chore/prepare-public-repository`: `secrets` CI job with `.gitleaks.toml`, pinned actions, Dependabot
- [ ] 4.2 `SECURITY.md` and `CONTRIBUTING.md`; update `openspec/config.yaml`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md` and `docs/RELEASE.md` where affected
- [ ] 4.3 Prove that the `secrets` job fails on a fake secret in a temporary pull request, then close it

## 5. Close

- [ ] 5.1 Archive this change on the branch; open the pull request, including the POC findings and the plans
- [ ] 5.2 Full suites green on the new repository; squash-merge (no tag: no product change)
- [ ] 5.3 Add the `main` ruleset with the required checks and verify that a direct push is rejected
