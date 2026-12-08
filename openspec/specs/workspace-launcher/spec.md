# workspace-launcher Specification

## Purpose
Defines the user-facing entry points to OpenWorkspaces: the left-pinned launcher tab, the
toolbar popup, the keyboard shortcut, status indicators, dismissal and localization.

## Requirements

### Requirement: Left-pinned launcher tab
When enabled, every normal browser window SHALL contain exactly one pinned launcher tab at the first position. Activating it SHALL show the launcher as a compact card anchored to the top-left over a dimmed backdrop.

#### Scenario: New window gets launcher tab
- **WHEN** a new normal window is created
- **THEN** it contains exactly one pinned launcher tab at index 0

#### Scenario: Duplicates are removed
- **WHEN** a window ends up with two launcher tabs (for example after session restore)
- **THEN** only one remains, pinned at index 0

#### Scenario: Popup windows untouched
- **WHEN** a window of type popup or app is created
- **THEN** no launcher tab is added to it

### Requirement: Launcher tab can be disabled
The user SHALL be able to disable the launcher tab in the settings page; disabling SHALL remove launcher tabs from all windows and enabling SHALL add them back. The setting SHALL default to enabled.

#### Scenario: Disable launcher tab
- **WHEN** the user turns off "Show launcher tab" in settings
- **THEN** all launcher tabs are closed and new windows do not get one

### Requirement: Toolbar popup and shortcut
The extension toolbar button and the keyboard shortcut (default `Alt+W`) SHALL open the same launcher as a popup.

#### Scenario: Open by shortcut
- **WHEN** the user presses `Alt+W`
- **THEN** the launcher popup opens with the filter input focused

### Requirement: Status indicators
The launcher SHALL mark the workspace bound to the window it was opened from as `Current` and workspaces bound to other open windows as `Open`.

#### Scenario: Current and open pills
- **WHEN** "Work" is bound to the current window and "Home" to another open window
- **THEN** "Work" shows `Current` and "Home" shows `Open`

### Requirement: Dismissal returns to previous tab
Dismissing the launcher tab card (Escape, clicking the backdrop, or the close button) SHALL activate the tab that was active before the launcher tab; if none exists it SHALL activate another tab of the window, or create a new tab.

#### Scenario: Escape returns
- **WHEN** the user was on tab T, activates the launcher tab and presses Escape
- **THEN** tab T becomes active

#### Scenario: Selecting a workspace also dismisses
- **WHEN** the user selects a workspace from the launcher tab
- **THEN** the launcher tab is no longer the active tab of its window

### Requirement: Keyboard operation
The launcher SHALL be fully operable by keyboard: filter focus on open, arrow keys to move the selection, Enter to open the selected workspace.

#### Scenario: Open by keyboard
- **WHEN** the user types a filter, presses ArrowDown and Enter
- **THEN** the highlighted workspace is opened or focused

### Requirement: Localized interface
All UI strings SHALL be localized; English SHALL be the default and Portuguese (Brazil) SHALL be used when the browser UI language is `pt-BR` or `pt`.

#### Scenario: Portuguese browser
- **WHEN** the browser UI language is `pt-BR`
- **THEN** launcher labels are shown in Portuguese

### Requirement: Import entry point
The launcher and the settings page SHALL offer an "Import" action that opens the import guide in
a tab of the current window, reusing an already open guide tab when there is one.

#### Scenario: Open the importer from the launcher
- **WHEN** the user chooses "Import" in the launcher
- **THEN** the import guide opens in a tab of the current window and the launcher closes

#### Scenario: Reuse an open importer
- **WHEN** a guide tab is already open and the user chooses "Import" again
- **THEN** that tab and its window are focused instead of opening another one

### Requirement: Update available indicator
A workspace with a deferred remote update SHALL show an "Update available" indicator in the
launcher with an Apply action.

#### Scenario: Apply from the launcher
- **WHEN** the user clicks Apply on a workspace marked "Update available"
- **THEN** the remote changes are applied to the workspace and its window

### Requirement: Manage view
The launcher header (toolbar popup and launcher tab) SHALL show Manage, Import and New actions,
in that order. Manage SHALL switch the list into a manage view offering, per workspace, a drag
handle, move up/down, inline rename, icon and color, plus a sort mode selector, a "Select" action
and Done. Select SHALL show a checkbox per workspace, "Delete (N)" and "Cancel"; Cancel or Done
SHALL leave select mode and clear the selection. Done SHALL return to the normal list.

#### Scenario: Enter and leave the manage view
- **WHEN** the user clicks Manage
- **THEN** the manage view lists all workspaces with their manage controls
- **AND WHEN** the user clicks Done
- **THEN** the normal list is shown again in the current order

#### Scenario: Keyboard reorder
- **WHEN** a row has focus in the manage view in Manual mode and the user presses Alt+Down
- **THEN** that workspace moves one position down and keeps focus

#### Scenario: Reorder disabled while sorted
- **WHEN** a sorted mode is selected
- **THEN** drag handles and move buttons are disabled and a hint explains that the list is sorted by name

#### Scenario: Checkboxes only in select mode
- **WHEN** the user opens the manage view
- **THEN** no selection checkboxes and no delete action are shown
- **AND WHEN** the user clicks Select
- **THEN** each workspace shows a checkbox and "Delete (0)" and "Cancel" are shown

#### Scenario: Cancel select mode
- **WHEN** "A" is selected in select mode and the user clicks Cancel
- **THEN** the checkboxes and the delete action are hidden and nothing is deleted
- **AND WHEN** the user clicks Select again
- **THEN** no workspace is selected

### Requirement: Launcher tab shows the window's workspace
The launcher tab of a window bound to a workspace SHALL use that workspace's icon as its favicon
and the workspace name as its title. In a window not bound to any workspace it SHALL show the
OpenWorkspaces icon in its default blue and the title "OpenWorkspaces". Changes to the binding, name, color or icon SHALL be reflected
without reloading the tab.

#### Scenario: Open a workspace
- **WHEN** the user opens workspace "Work" (red, "App icon with letter" with "W") in a window
- **THEN** that window's pinned launcher tab shows the red app icon with a "W" badge and its title is "Work"

#### Scenario: Unbound window
- **WHEN** a window is not bound to any workspace
- **THEN** its launcher tab shows the OpenWorkspaces icon and the title "OpenWorkspaces"

#### Scenario: Live update
- **WHEN** "Work" is open in a window with "Replacement icon" and Automatic, and the user renames it to "Office" and changes its color to blue
- **THEN** that window's launcher tab title becomes "Office" and its icon becomes a blue "O"

#### Scenario: Workspace deleted
- **WHEN** the workspace bound to a window is deleted
- **THEN** that window's launcher tab returns to the OpenWorkspaces icon and title
