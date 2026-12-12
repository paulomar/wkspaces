# Spec Delta

## ADDED Requirements

### Requirement: Store package
The project SHALL produce a Chrome Web Store package of the same build as the GitHub release. It SHALL
NOT contain the manifest `key`, private keys, source maps or files outside the build. The extension
installed from the store SHALL have the same ID as the unpacked build.

#### Scenario: Build the store package
- **WHEN** a maintainer builds the store package of version 1.5.0
- **THEN** the package has `manifest.json` at its root with version 1.5.0 and without `key`

#### Scenario: Forbidden file
- **WHEN** the build folder contains a private key
- **THEN** building the store package fails

#### Scenario: Same ID
- **WHEN** the extension is installed from the store
- **THEN** its ID is `bblpicoebkcelbigkaebbggeonbpogan`

### Requirement: Store submission
Pushing a `v*` tag SHALL submit that version to the Chrome Web Store after the GitHub release is
published. A store failure SHALL be reported as a failed run and SHALL NOT remove or block the GitHub
release. Submitting the same version again SHALL be possible without a new tag.

#### Scenario: Tag pushed
- **WHEN** the tag `v1.5.1` is pushed and the checks pass
- **THEN** version 1.5.1 is in review or published in the store

#### Scenario: Store unavailable
- **WHEN** the store rejects the upload
- **THEN** the run fails with the store's message, and the GitHub release stays available

#### Scenario: Retry
- **WHEN** a maintainer starts the store submission again for an existing tag
- **THEN** that version is submitted without creating another release
