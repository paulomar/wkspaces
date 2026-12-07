# Proposal

## Why

All v1 capabilities are implemented (workspaces, session fidelity, import, sync engine, Google
Drive sync; v0.1.0-v0.5.0). What is missing for a 1.0 release is release engineering: Edge in
CI as planned, a downloadable build attached to a GitHub release (distribution is unpacked), a
user-facing guide and changelog, and a manual check of the parts automated tests cannot reach
(real Google sign-in).

## What Changes

- CI also runs the E2E suite on Microsoft Edge.
- `pnpm release:zip` builds `openworkspaces-<version>.zip` (the unpacked extension); tagging
  `v*` publishes a GitHub release with that zip via CI.
- README becomes a user guide (install, daily use, import, sync, backups, shortcuts) and a
  `CHANGELOG.md` lists 0.1.0-1.0.0.
- `docs/RELEASE.md`: release procedure and the manual checklist (real Google sign-in on Chrome,
  Edge and Brave, restart restore, import from Edge).
- Version 1.0.0.

## Capabilities

### New Capabilities
- `release`: distributable build and release publication.

### Modified Capabilities
- None.

## Impact

- `.github/workflows/` (Edge job, release workflow), `package.json` scripts, docs.
- No runtime code changes.
