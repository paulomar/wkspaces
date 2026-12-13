# Spec Delta

## MODIFIED Requirements

### Requirement: Connect a Google account
The settings page SHALL offer "Connect Google Drive" when an OAuth client ID is available (from
the build or entered in settings) and explain how to obtain one otherwise. Connecting SHALL sign
the user in through the browser's web authentication flow with the `drive.file` scope, then show
the connected account. Access tokens SHALL be kept in session storage only, except while the extension
restarts itself, and renewed silently for the connected account when they expire. When silent renewal
fails, sync SHALL pause, the settings page SHALL offer to sign in again, and the toolbar button and the
workspace list SHALL show that sync is paused.

#### Scenario: Missing client ID
- **WHEN** no OAuth client ID is configured
- **THEN** the connect button is disabled and the page explains how to configure one

#### Scenario: Successful connection
- **WHEN** the user connects and approves access
- **THEN** the settings page shows the account email and a first sync runs

#### Scenario: Expired session
- **WHEN** the token cannot be renewed silently
- **THEN** sync stops with a "sign in again" message, the toolbar button has a mark, the workspace list links
  to the settings, and all of it ends after the user signs in

#### Scenario: Several Google accounts in the browser
- **WHEN** the token expires while the browser is signed in to several Google accounts
- **THEN** the renewal asks Google for the connected account

#### Scenario: Extension restarts itself
- **WHEN** the extension restarts itself after the permission for the companion app
- **THEN** sync continues without a new sign-in

### Requirement: Drive storage
Shared data SHALL be stored as `openworkspaces-sync.json` inside a folder `OpenWorkspaces` in the
user's Drive, both created by the extension when missing. A write SHALL only replace the file if
its version is still the one read before; otherwise it SHALL be reported as a conflict so the
engine merges again. The workspace icons SHALL also be stored as `openworkspaces-icons.json` in the same
folder, which versions before icons do not know.

#### Scenario: First device creates the files
- **WHEN** the first device connects to an empty Drive
- **THEN** the folder and the file are created and contain the device's workspaces

#### Scenario: Concurrent write detected
- **WHEN** another device updated the file after this device read it
- **THEN** this device's write is rejected as a conflict and retried after a new merge

### Requirement: Sync status and controls
While connected, the settings page SHALL show the account, the time of the last successful sync,
the last error if any, a "Sync now" action and "Disconnect". Disconnecting SHALL stop syncing and
forget the token and sync state, keeping local workspaces. For 24 hours after a sync reads a
document written by another device without a writer stamp (an older version), the page SHALL warn
that a browser with an older OpenWorkspaces version is syncing, with the time it was last seen and how to
update it. While the older device keeps writing, the warning SHALL stay.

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
- **WHEN** no older device was seen for 10 minutes and a sync reads a document written by another device with a current version, or 24 hours pass without seeing an older device
- **THEN** the warning is no longer shown

#### Scenario: No warning after upgrading
- **WHEN** this device upgrades and reads the unstamped document it wrote itself before the upgrade
- **THEN** no warning is shown
