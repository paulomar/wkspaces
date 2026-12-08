# settings-page Specification

## Purpose
Defines what the settings page tells the user about the installation, such as the installed version.

## Requirements

### Requirement: Installed version
The settings page SHALL show the installed extension version, read from the extension manifest,
next to its title.

#### Scenario: Version in the header
- **WHEN** the user opens the settings page of version 1.3.0
- **THEN** the header reads "OpenWorkspaces Settings" followed by "v1.3.0"
