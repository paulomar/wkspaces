## MODIFIED Requirements

### Requirement: Sync document
Shared workspace data SHALL be exchanged as a provider-independent sync document (format 1)
containing every workspace (name, color, icon, order key, tabs, groups, timestamps), tombstones of
deleted workspaces, per-workspace tombstones of removed tabs and a writer stamp (extension version,
time). Device data (bindings, settings) SHALL NOT be in it. Tombstones older than 30 days SHALL be
dropped. A missing icon SHALL NOT override the other side's icon; unknown icon values SHALL be kept.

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
- **THEN** the workspace is shown with the "App icon" style, the value is kept when this device writes the document, and nothing else is rejected

#### Scenario: Older device does not erase icons
- **WHEN** "Work" has the icon "B" and a device with an older version writes the document without icon fields
- **THEN** after the next sync "Work" still shows "B" on this device and in the document this device writes

#### Scenario: Reset to the app icon syncs
- **WHEN** "Work" has the icon "B" on device A and the user chooses "App icon"
- **THEN** after both devices sync, "Work" shows the app icon on device B

#### Scenario: Writer stamp
- **WHEN** this version writes the sync document
- **THEN** the document records the extension version and the write time
