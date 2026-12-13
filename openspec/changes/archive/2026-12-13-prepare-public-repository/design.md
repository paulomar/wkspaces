# Design: prepare-public-repository

## Context

See proposal.md for the audit. Two facts decide the approach: GitHub keeps the commits of old pull
requests (`refs/pull/*`) even after a history rewrite, and owners cannot delete them; and the release
workflow runs for every pushed `v*` tag.

## Goals / Non-Goals

**Goals:** nothing private becomes public; history, tags, releases and the repository address survive;
every step before publishing can be undone.

**Non-Goals:** preserving commit hashes or pull requests in the public repository.

## Decisions

### D1. New repository instead of a rewrite in place

Rewriting and force-pushing would leave the email in the old pull request commits. A new repository
never contains them. The old one is renamed, not deleted, so nothing is lost.
Rejected: asking GitHub Support to purge the old commits (slow, and Support only helps when the risk
cannot be solved by rotating a credential); one squashed commit (loses useful history).

### D2. Cleaning

`git filter-repo` runs on a fresh mirror clone, never on the working folder:

- the personal address becomes the GitHub no-reply address `1527077+paulomar@users.noreply.github.com`
  for authors, committers and taggers; GitHub's and co-authors' addresses stay;
- `Claude-Session:` lines are removed from commit and tag messages;
- only `main`, `poc/taskbar-helper`, the plan branch and the `v*` tags are pushed.

### D3. Publication gate

The new repository is created **private**, filled and audited. It becomes public only if all of these
pass on a fresh clone of it:

1. no personal address and no session link in any commit, tag or file;
2. gitleaks finds nothing besides the allowed public key;
3. the file tree of every tag equals the original one;
4. the release archives are byte-identical to the original ones, which were audited.

Any failure stops the process while everything is still private. The user authorized publishing
without another confirmation when this gate passes (2026-12-12).

### D4. Order of operations

1. Back up a mirror clone outside the repositories.
2. Rename the old repository; create the new one, private, with Actions disabled, so pushing 11 tags
   does not start 11 releases.
3. Push, recreate the releases from the original archives and notes, copy the repository variable.
4. Run the gate, make the repository public, enable Actions and the protections.
5. Point the local folder to the new repository and realign the branches.
6. Archive the old repository.

Until step 4 makes it public, undoing means deleting the new repository and renaming the old one back.

### D5. Continuous integration

- A `secrets` job runs gitleaks with `.gitleaks.toml`, which allows only the `key` value of
  `extension-key.json`.
- Actions are pinned by commit; Dependabot updates them and the npm packages weekly.
- The ruleset on `main` requires a pull request and the checks `check`, `secrets`, `e2e (chromium)` and
  `e2e (msedge)`, and blocks force pushes and deletion. No approval is required, because there is a
  single maintainer.

## Risks / Trade-offs

- [Something private is missed] → two audits, the second on the final copy.
- [Billing also blocks public repositories] → CI is tried right after publishing; if it is still
  blocked, work pauses until the user fixes the account.
- [Future commits expose the email again] → this repository's local Git configuration uses the no-reply
  address, and the user is advised to turn on "Block command line pushes that expose my email".
- [The POC branch also becomes public] → it has been through the same audit; the companion app change
  uses it as a reference.

## Test strategy

The gate in D3 is the test of the migration. The secret scan is tested with a temporary pull request
that contains a fake secret and must fail, then is closed. The full unit, integration and E2E suites
run on the first pull request of the new repository.

## Outcome (2026-12-13)

The first attempt published the private address for about 22 seconds: the squash merge of the first pull
request was written by GitHub with the account's address, which the gate had not covered. That repository
was deleted. The second one was published after two additions to the gate: a test merge while still
private, and a scan of every object, including the commits GitHub keeps for pull requests. The
repository ruleset for `main` (D5) was verified in the first repository and has to be added again.
