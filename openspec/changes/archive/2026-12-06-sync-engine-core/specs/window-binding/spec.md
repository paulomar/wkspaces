## ADDED Requirements

### Requirement: Apply workspace changes to an open window
When sync, import or restore changes the saved tabs of a workspace that is open, its window SHALL
be updated to match: missing tabs are opened, tabs no longer in the workspace are closed, changed
URLs are navigated, and order, pinned state and groups are applied, keeping the window bound and
tab IDs stable. Pages that are not saved in workspaces (browser-internal pages) SHALL be left
untouched. Automatic capture of that window SHALL be paused while the change is applied.

#### Scenario: Remote change to an open workspace
- **WHEN** a sync adds tab X and removes tab Y in a workspace open in this browser
- **THEN** its window opens X and closes Y, and the saved workspace equals the merged one

#### Scenario: Internal pages survive
- **WHEN** a change is applied to a window that also shows a browser settings page
- **THEN** the settings page stays open
