# sync-engine Specification

## Purpose
Defines the provider-independent sync document, the per-tab three-way merge with tombstones,
the sync cycle with optimistic revisions, and the first-connection modes.

## Requirements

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

### Requirement: Three-way merge per tab
Local and remote documents SHALL be merged against the last synced base. A field changed on only
one side SHALL take that side's value; a field changed on both sides SHALL take the value of the
side whose workspace was updated last. Tabs and groups added on either side SHALL be kept. A tab
removed on one side SHALL be removed unless the other side changed it since the base. A deleted
workspace SHALL stay deleted. Tab order SHALL follow the side that reordered (the most recently
updated side if both did), with tabs added on the other side inserted after their neighbor, and
the result SHALL satisfy pinned-first and contiguous-group invariants.

#### Scenario: Independent edits on two devices
- **WHEN** device A adds tab X and device B renames the same workspace since the last sync
- **THEN** the merged workspace has tab X and the new name

#### Scenario: Concurrent tab edits
- **WHEN** device A navigates tab 1 and device B navigates tab 2 of the same workspace
- **THEN** the merged workspace has both new URLs

#### Scenario: Remove versus edit
- **WHEN** device A removes tab 1 and device B did not change it
- **THEN** tab 1 is removed everywhere
- **WHEN** device A removes tab 1 and device B navigated it
- **THEN** tab 1 is kept with B's URL

#### Scenario: Deleted workspace does not come back
- **WHEN** device A deletes a workspace and device B, which still has it, syncs later
- **THEN** the workspace is deleted on device B too

#### Scenario: Merge without a base
- **WHEN** two documents are merged without a base (first connection)
- **THEN** workspaces and tabs from both sides are kept, conflicting fields take the most recently updated side, and tombstones are honored

### Requirement: Sync engine
When a provider is connected, the engine SHALL synchronize by reading the remote document and its
revision, merging it with local data, applying the result locally, and writing it back only if
the remote revision is unchanged, retrying the whole cycle on a revision conflict (at most three
times). Local workspace changes SHALL trigger a sync after a short debounce. The engine SHALL do
nothing while no provider is connected. The last merged document SHALL be kept as the base for the
next merge.

#### Scenario: Two devices converge
- **WHEN** device A and device B edit different workspaces and both sync twice
- **THEN** both devices hold identical workspaces

#### Scenario: Concurrent write
- **WHEN** the remote document changes between the engine's read and write
- **THEN** the write is rejected, the engine re-reads, re-merges and writes the combined result

#### Scenario: Local changes are pushed
- **WHEN** a provider is connected and the user renames a workspace
- **THEN** the remote document contains the new name shortly after

#### Scenario: Errors are recorded
- **WHEN** the provider fails
- **THEN** local data is unchanged and the error and time are recorded in the engine state

### Requirement: First connection modes
The first sync with a provider (no base) SHALL support three modes: merge local and remote data,
replace local data with the remote data, or replace remote data with local data. Replacing local
data SHALL take a backup first.

#### Scenario: Replace local
- **WHEN** the first sync runs in "replace local" mode
- **THEN** local workspaces become exactly the remote ones and a backup of the previous local data exists

#### Scenario: Upload local
- **WHEN** the first sync runs in "upload local" mode
- **THEN** the remote document becomes exactly the local workspaces

### Requirement: Deferred apply for open workspaces
The user SHALL be able to choose that remote changes to open workspaces wait for confirmation.
In that mode, a sync SHALL keep the local tabs of an open workspace whose merged tabs differ,
mark it as having an update available, still publish the merged result for other devices, and not
treat the unapplied remote changes as local edits in later syncs. Applying SHALL update the
workspace and its window to the latest merged result. Closed workspaces SHALL always be updated.

#### Scenario: Update waits for confirmation
- **WHEN** confirm-before-apply is on and a remote change targets an open workspace
- **THEN** its window is unchanged, the workspace shows an update available, and the remote file keeps the remote change

#### Scenario: Apply the update
- **WHEN** the user applies the update
- **THEN** the window and the saved workspace show the merged tabs and the indicator disappears
