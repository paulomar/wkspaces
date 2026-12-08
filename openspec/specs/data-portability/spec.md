# data-portability Specification

## Purpose
Defines exporting all workspaces to a JSON file and importing such files, merging with or
replacing local workspaces.

## Requirements

### Requirement: Export workspaces as JSON
The settings page SHALL export all workspaces (names, colors, icons, order, tabs, pinned state,
groups) as a JSON file named `openworkspaces-<date>.json` with a format identifier and version,
without device-specific data.

#### Scenario: Export
- **WHEN** the user exports
- **THEN** a JSON file with every workspace and its tabs and groups is downloaded

#### Scenario: Export keeps icons
- **WHEN** "Work" uses "Replacement icon" with "7" and the user exports and then imports the file in replace mode on another browser
- **THEN** "Work" shows the same icon there

### Requirement: Import workspaces from JSON
The settings page SHALL import an exported file in one of two modes: merge (workspaces and tabs
from the file are added or merged into local ones) or replace (local workspaces become exactly the
file's, after confirmation). Both modes SHALL take a backup first when they change anything. Files
that are not valid exports SHALL be rejected without changes; unsupported tab URLs, colors, icons
or group colors SHALL be dropped or replaced by defaults.

#### Scenario: Merge import from another browser
- **WHEN** the user imports, in merge mode, a file containing workspace "Travel" that does not exist locally
- **THEN** "Travel" is added and existing workspaces are kept

#### Scenario: Replace import
- **WHEN** the user confirms a replace import
- **THEN** local workspaces become exactly the file's and a backup of the previous state exists

#### Scenario: Invalid file
- **WHEN** the user imports a file that is not an OpenWorkspaces export
- **THEN** an error is shown and nothing changes

#### Scenario: Unknown icon in a file
- **WHEN** an imported file has a workspace with an icon this version does not know, or a file from before icons existed
- **THEN** that workspace is imported with the "App icon" style
