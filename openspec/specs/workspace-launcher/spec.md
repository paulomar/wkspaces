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
The launcher and the settings page SHALL offer an "Import windows" action that opens the Import
windows page in a tab of the current window, reusing an already open Import windows tab when
there is one.

#### Scenario: Open the importer from the launcher
- **WHEN** the user chooses "Import windows" in the launcher
- **THEN** the Import windows page opens in a tab of the current window and the launcher closes

#### Scenario: Reuse an open importer
- **WHEN** an Import windows tab is already open and the user chooses "Import windows" again
- **THEN** that tab and its window are focused instead of opening another one

### Requirement: Update available indicator
A workspace with a deferred remote update SHALL show an "Update available" indicator in the
launcher with an Apply action.

#### Scenario: Apply from the launcher
- **WHEN** the user clicks Apply on a workspace marked "Update available"
- **THEN** the remote changes are applied to the workspace and its window
