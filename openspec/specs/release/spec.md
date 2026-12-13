# release Specification

## Purpose
How OpenWorkspaces is packaged and released: a versioned zip of the unpacked extension, CI on Chromium and Edge, and tag-driven GitHub releases with changelog notes.

## Requirements

### Requirement: Distributable build
The project SHALL produce a zip of the unpacked extension named `openworkspaces-<version>.zip`
with one command, containing the manifest at its root, so users can extract it and load it
unpacked in Chrome, Edge or Brave.

#### Scenario: Build the zip
- **WHEN** a maintainer runs `pnpm release:zip`
- **THEN** `openworkspaces-<version>.zip` exists and contains `manifest.json` at its root with that version

### Requirement: Release publication
Pushing a `v*` tag SHALL run the checks and publish a GitHub release for that tag with the zip
attached and the matching changelog section as notes.

#### Scenario: Tag pushed
- **WHEN** the tag `v1.0.0` is pushed
- **THEN** a GitHub release `v1.0.0` exists with `openworkspaces-1.0.0.zip` attached

### Requirement: Cross-browser continuous integration
Every pull request SHALL run the end-to-end suite on Chromium and on Microsoft Edge.

#### Scenario: Pull request
- **WHEN** a pull request is opened
- **THEN** CI reports E2E results for both Chromium and Edge

### Requirement: Secret scanning
Every pull request and every push to `main` SHALL be scanned for secrets. A finding SHALL fail the
checks. Values that are public by design, such as the extension's public key, SHALL be listed as
explicit exceptions.

#### Scenario: Secret in a pull request
- **WHEN** a pull request adds a private key or an access token
- **THEN** the checks fail and the report names the file without printing the secret

#### Scenario: Public key
- **WHEN** the checks run on the repository with the extension's public key in it
- **THEN** the public key is not reported
