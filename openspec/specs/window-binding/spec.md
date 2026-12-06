# window-binding Specification

## Purpose
Defines the one-to-one relationship between a workspace and a browser window: opening,
focusing, capturing tabs while bound, and releasing the binding when the window closes.

## Requirements

### Requirement: Open closed workspace in a new window
Selecting a workspace that is not open SHALL create a new normal window with the workspace's saved tabs in order and bind that window to the workspace. Saved pinned tabs SHALL be restored pinned and saved tab groups SHALL be restored with their title, color, collapsed state and member tabs. A workspace with no tabs SHALL open with the browser's default new-tab page.

#### Scenario: Restore saved tabs
- **WHEN** the user selects closed workspace "Work" with saved tabs A, B, C
- **THEN** a new focused window opens with tabs A, B, C in that order
- **AND** "Work" is bound to that window

#### Scenario: Empty workspace
- **WHEN** the user selects a closed workspace with zero tabs
- **THEN** a new window opens with the default new-tab page

#### Scenario: Pinned tabs and groups restored
- **WHEN** the user opens a closed workspace whose saved tab A is pinned and tabs B, C form the collapsed group "Docs" colored blue
- **THEN** in the new window A is pinned, and B and C belong to one collapsed blue group titled "Docs"

### Requirement: Focus already open workspace
Selecting a workspace that is already bound to an open window SHALL focus that window and SHALL NOT create another one.

#### Scenario: Switch to open workspace
- **WHEN** workspace "Work" is open in window W2 and the user selects it from window W1
- **THEN** window W2 is focused and no window is created

### Requirement: At most one window per workspace
A workspace SHALL be bound to at most one window, and a window SHALL be bound to at most one workspace.

#### Scenario: Double click on a closed workspace
- **WHEN** the user triggers open on the same closed workspace twice in quick succession
- **THEN** exactly one window is created for it

### Requirement: Automatic tab capture
While a window is bound, the system SHALL keep the workspace's saved tabs equal to the window's syncable tabs (URL, title, pinned state and group membership, in order) and its saved groups equal to the window's tab groups (title, color, collapsed), reflecting tab creation, navigation, title change, move, attach, detach, removal, pin changes and group changes. Capture SHALL be debounced and SHALL complete within 2 seconds of the last event.

#### Scenario: Navigation is captured
- **WHEN** a tab in a bound window navigates to `https://example.org/`
- **THEN** within 2 seconds the workspace's saved tab has that URL

#### Scenario: Closing the last web tab is captured
- **WHEN** the user closes every web tab of a bound window but keeps the window open
- **THEN** the workspace's saved tab list becomes empty

#### Scenario: Pin and group changes are captured
- **WHEN** the user pins tab A and groups tabs B and C into a group titled "Docs"
- **THEN** within 2 seconds the saved tab A is pinned and the workspace has a saved group "Docs" containing B and C

### Requirement: Non-syncable tabs are excluded
The system SHALL exclude from capture the launcher tab and URLs whose scheme is not `http`, `https` or `file`.

#### Scenario: Internal pages ignored
- **WHEN** a bound window contains `edge://settings` and `https://a.test/`
- **THEN** only `https://a.test/` is saved

### Requirement: Unbind on window close
When a bound window closes, the system SHALL remove the binding and SHALL keep the workspace's last captured tabs.

#### Scenario: Close workspace window
- **WHEN** the user closes the window of workspace "Work" that had tabs A and B
- **THEN** "Work" is shown as closed and still contains tabs A and B

### Requirement: Close and save workspace
The user SHALL be able to close an open workspace from the launcher. The system SHALL capture the window's tabs and groups before closing the window, and the workspace SHALL then be shown as closed with those tabs.

#### Scenario: Close an open workspace
- **WHEN** workspace "Work" is open with tabs A and B and the user chooses "Close workspace"
- **THEN** its window closes and "Work" is closed with saved tabs A and B

#### Scenario: Not offered for closed workspaces
- **WHEN** the user opens the overflow menu of a closed workspace
- **THEN** no "Close workspace" action is offered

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
