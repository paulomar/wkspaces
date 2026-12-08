# google-drive-sync Specification

## Purpose
Defines connecting a Google account, storing the shared document in the user's Drive, the
first-connect wizard, sync status and controls, and sync scheduling.

## Requirements

### Requirement: Connect a Google account
The settings page SHALL offer "Connect Google Drive" when an OAuth client ID is available (from
the build or entered in settings) and explain how to obtain one otherwise. Connecting SHALL sign
the user in through the browser's web authentication flow with the `drive.file` scope, then show
the connected account. Access tokens SHALL be kept in session storage only and renewed silently
when they expire; when silent renewal fails, sync SHALL pause and the settings page SHALL offer to
sign in again.

#### Scenario: Missing client ID
- **WHEN** no OAuth client ID is configured
- **THEN** the connect button is disabled and the page explains how to configure one

#### Scenario: Successful connection
- **WHEN** the user connects and approves access
- **THEN** the settings page shows the account email and a first sync runs

#### Scenario: Expired session
- **WHEN** the token cannot be renewed silently
- **THEN** sync stops with a "sign in again" message and resumes after the user signs in

### Requirement: Drive storage
Shared data SHALL be stored as `openworkspaces-sync.json` inside a folder `OpenWorkspaces` in the
user's Drive, both created by the extension when missing. A write SHALL only replace the file if
its version is still the one read before; otherwise it SHALL be reported as a conflict so the
engine merges again.

#### Scenario: First device creates the files
- **WHEN** the first device connects to an empty Drive
- **THEN** the folder and the file are created and contain the device's workspaces

#### Scenario: Concurrent write detected
- **WHEN** another device updated the file after this device read it
- **THEN** this device's write is rejected as a conflict and retried after a new merge

### Requirement: First-connect wizard
When the Drive already holds data and this browser has workspaces, connecting SHALL ask how to
combine them: merge both (default), keep the Drive data (replace local, with a backup), or keep
this browser's data (replace Drive). When either side is empty, the data SHALL be merged without
asking.

#### Scenario: Both sides have data
- **WHEN** the user connects a browser with workspaces to a Drive that already has workspaces
- **THEN** the wizard offers merge, keep Drive data and keep this browser's data, and applies the choice

#### Scenario: New browser
- **WHEN** a browser without workspaces connects
- **THEN** the Drive workspaces appear without any question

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

### Requirement: Sync scheduling
While connected, local workspace changes SHALL be pushed about 2 seconds after the last change;
the remote file version SHALL be checked every 30 seconds, at browser startup and when a browser
window gains focus (at most every 10 seconds), and a full sync SHALL run when it changed.

#### Scenario: Change on another device
- **WHEN** another device renames a workspace
- **THEN** this browser shows the new name within about 30 seconds without user action
