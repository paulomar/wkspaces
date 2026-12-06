## ADDED Requirements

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
