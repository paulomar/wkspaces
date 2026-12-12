# Proposal: prepare-public-repository

## Why

The repository has to be public so that other people can download the companion app, the privacy
policy can be hosted, free code signing can be requested and CI can run without private-repository
billing (CI has been blocked by billing since 2026-12-12). Publishing cannot be undone, so it follows
an audit and starts from a cleaned copy.

### Audit results (2026-12-12)

| Check                                          | Result                                                                                                     |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Secrets in all commits, including old PRs      | None. gitleaks reports only the manifest's public key in `extension-key.json` (2 hits, not a secret)       |
| Extension private key                          | Only in the ignored local folder `.keys/`; never committed                                                 |
| Personal email                                 | The owner's private email is in the commits, also in old PR commits that GitHub keeps after a rewrite      |
| Session links                                  | 20 links to private Claude sessions in commit messages; noise rather than a leak                           |
| Tracked files, POC archive, 6 release archives | No local paths, emails, tokens or source maps. Releases contain the OAuth client ID, which is public by design |
| Pull request texts                             | No local paths, emails or session links. One CI log sampled, clean; logs stay in the private archive       |
| Vulnerable dependencies                        | None known (`pnpm audit`)                                                                                  |
| Repository settings                            | Workflow token is read-only; branch rules are unavailable while private; actions use version tags          |

## What Changes

- The current repository is renamed to `wkspaces-private`, kept private and archived.
- A new public `paulomar/wkspaces` gets the same history, tags and releases, with the owner's GitHub
  no-reply address and without session links. The address of the repository does not change.
- A second audit, on the cleaned copy, must pass before anything becomes public.
- CI scans for secrets, third-party actions are pinned to exact commits, and Dependabot proposes
  updates.
- `main` is protected by a ruleset; secret scanning and push protection are on; workflows from
  first-time contributors need approval.
- `SECURITY.md` and `CONTRIBUTING.md` are added, and docs that call the repository private are updated.
- The taskbar POC findings (PR #13) and these plans reach `main` through the new repository.

### Out of scope

- Old pull requests and their discussions: they stay only in the private archive.
- The name in `LICENSE` and the GitHub user name, which stay visible.
- Product changes, a version bump or a tag.

No change has to be merged before this one.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release`: adds secret scanning to continuous integration.

## Impact

- GitHub: repository renamed, new repository, releases recreated, repository variable copied.
- All commit hashes change. The local folder is kept and pointed to the new repository; `.keys/` and
  `.env.local` are not touched.
- Links to old pull requests or commits stop working for everyone except the owner.
