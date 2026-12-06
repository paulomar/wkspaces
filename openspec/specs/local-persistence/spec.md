# local-persistence Specification

## Purpose
Defines how workspace data is durably stored on the device: a versioned schema with
migrations, consistency under concurrent browser events, and sync-ready identifiers.

## Requirements

### Requirement: Durable local storage
Workspaces and their tabs SHALL persist across service worker restarts, browser restarts and extension updates.

#### Scenario: Browser restart
- **WHEN** the browser is restarted
- **THEN** all workspaces, names, colors, order and saved tabs are unchanged

### Requirement: No lost updates
Concurrent mutations (tab events, user actions in several launcher surfaces) SHALL be applied in order without overwriting each other.

#### Scenario: Concurrent rename and tab capture
- **WHEN** a rename of workspace A and a tab capture of workspace B happen at the same time
- **THEN** both changes are present in storage

### Requirement: Versioned schema with migrations
Stored data SHALL carry a schema version. On startup the system SHALL migrate older versions to the current one and SHALL refuse to overwrite data with a newer, unknown version.

#### Scenario: Newer data from a future version
- **WHEN** storage contains schema version greater than the version the extension supports
- **THEN** the extension does not modify the stored data and shows an error state in the launcher

### Requirement: Stable identifiers and change metadata
Each workspace and each saved tab SHALL have a globally unique identifier that never changes, and each workspace SHALL record when it was created and last modified.

#### Scenario: Identifier stability
- **WHEN** a workspace is renamed and its tabs navigate
- **THEN** the workspace identifier and the identifiers of the existing tabs are unchanged

### Requirement: Per-device state kept separate
Window bindings and device settings SHALL be stored separately from workspace content so that they are never treated as shared data.

#### Scenario: Binding is local
- **WHEN** a workspace is bound to a window
- **THEN** the workspace content record does not contain any window identifier

### Requirement: Migration to schema version 2
On first start after updating, data stored with schema version 1 SHALL be migrated to version 2 without losing workspaces, tabs, names, colors, order, bindings or settings. Migrated tabs SHALL be unpinned and ungrouped, and migrated workspaces SHALL have no groups.

#### Scenario: Upgrade from v0.1.0
- **WHEN** the extension starts with data written by schema version 1
- **THEN** every workspace and tab is still present with the same identifiers
- **AND** the stored schema version is 2
