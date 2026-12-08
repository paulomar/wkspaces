## MODIFIED Requirements

### Requirement: Sync document
Shared workspace data SHALL be exchanged as a provider-independent sync document (format 1)
containing every workspace (name, color, icon, order key, tabs, groups, timestamps), tombstones of
deleted workspaces, and per-workspace tombstones of removed tabs. Device-specific data (window
bindings, settings) SHALL NOT be part of it. Tombstones older than 30 days SHALL be dropped. A
missing or unknown icon SHALL be read as the default "App icon" style.

#### Scenario: Device data stays local
- **WHEN** a sync document is produced
- **THEN** it contains no window bindings and no settings

#### Scenario: Deletions become tombstones
- **WHEN** a workspace or a tab that was present at the last sync is gone locally
- **THEN** the next sync document records a tombstone for it with the deletion time

#### Scenario: Tombstones expire
- **WHEN** a tombstone is older than 30 days
- **THEN** it is no longer included in the sync document

#### Scenario: Icon syncs
- **WHEN** the user picks "Replacement icon" with "7" for "Work" on device A and both devices sync
- **THEN** "Work" shows the same icon on device B

#### Scenario: Unknown icon from another device
- **WHEN** a sync document contains an icon value this version does not know
- **THEN** the workspace is shown with the "App icon" style and nothing else is rejected
