# Tasks

## 1. Release engineering

- [x] 1.1 Add the Edge E2E job to CI; verify CI green on both browsers
- [x] 1.2 Add `pnpm release:zip` and the tag-triggered release workflow; verify the zip locally (manifest at root, version)

## 2. Documentation

- [x] 2.1 Rewrite README as a user guide, add CHANGELOG.md and docs/RELEASE.md; verify against the product

## 3. Release

- [x] 3.1 Bump to 1.0.0, run the full local gate and the E2E matrix; verify all green
- [x] 3.2 Archive, PR, green CI, manual checklist (real Google sign-in), squash-merge, tag `v1.0.0`; verify the GitHub release has the zip
