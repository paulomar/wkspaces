## MODIFIED Requirements

### Requirement: Sync status and controls
While connected, the settings page SHALL show the account, the time of the last successful sync,
the last error if any, a "Sync now" action and "Disconnect". Disconnecting SHALL stop syncing and
forget the token and sync state, keeping local workspaces. For 24 hours after a sync reads a
document written by another device without a writer stamp (an older version), the page SHALL warn
that a browser with an older OpenWorkspaces version is syncing, with the time it was last seen.

#### Scenario: Sync now
- **WHEN** the user clicks "Sync now"
- **THEN** a sync runs and the last sync time updates

#### Scenario: Disconnect
- **WHEN** the user disconnects
- **THEN** no further sync happens, local workspaces are unchanged, and connecting again shows the wizard if needed

#### Scenario: Older device warning
- **WHEN** a sync reads a remote document written by a device with an older version
- **THEN** the sync section warns that a browser with an older OpenWorkspaces version is syncing and should be updated or closed

#### Scenario: Warning clears
- **WHEN** the warning is shown and a later sync reads a document written by another device with a current version, or 24 hours pass without seeing an older device
- **THEN** the warning is no longer shown

#### Scenario: No warning after upgrading
- **WHEN** this device upgrades and reads the unstamped document it wrote itself before the upgrade
- **THEN** no warning is shown
