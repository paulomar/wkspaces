# Spec Delta

## ADDED Requirements

### Requirement: Companion app releases
Pushing a `companion-v*` tag SHALL test and build the companion app in CI and publish a GitHub release
with the installer and its SHA-256 checksum. It SHALL NOT become the repository's latest release, which
stays the extension's, and SHALL NOT submit anything to the Chrome Web Store.

#### Scenario: Companion tag
- **WHEN** the tag `companion-v1.0.0` is pushed
- **THEN** that release has the installer and its checksum, and "latest release" still opens the extension
