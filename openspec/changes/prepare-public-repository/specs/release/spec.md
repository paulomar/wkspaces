# Spec Delta

## ADDED Requirements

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
