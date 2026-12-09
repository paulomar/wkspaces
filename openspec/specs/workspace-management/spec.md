# workspace-management Specification

## Purpose
Defines how users create, customize, list, filter and remove workspaces, the named
collections of tabs that OpenWorkspaces manages.

## Requirements

### Requirement: Default color assignment
The system SHALL assign each new workspace a color from a fixed preset palette of 12 colors, rotating through the palette.

#### Scenario: Color assigned on creation
- **WHEN** a workspace is created
- **THEN** its color is one of the 12 preset colors

### Requirement: Rename workspace
The system SHALL let the user rename a workspace inline. Leading and trailing whitespace SHALL be trimmed; an empty result SHALL keep the previous name.

#### Scenario: Rename commits on Enter
- **WHEN** the user renames "Research" to "  Deep Research " and presses Enter
- **THEN** the workspace name is "Deep Research"

#### Scenario: Escape cancels rename
- **WHEN** the user edits the name and presses Escape
- **THEN** the previous name is kept

### Requirement: Recolor workspace
The system SHALL let the user change a workspace color to any preset color or to a custom color expressed as a `#RRGGBB` value.

#### Scenario: Pick custom color
- **WHEN** the user selects custom color `#123abc`
- **THEN** the workspace color is `#123abc` and its icon reflects it immediately

### Requirement: Delete workspace
The system SHALL let the user delete a workspace after an explicit confirmation. Deleting SHALL remove the workspace and its binding but SHALL NOT close the bound window.

#### Scenario: Delete an open workspace
- **WHEN** the user deletes workspace "A" that is open in a window and confirms
- **THEN** "A" no longer appears in the list and the window stays open, unbound

#### Scenario: Cancel deletion
- **WHEN** the user chooses delete and then cancels the confirmation
- **THEN** the workspace is unchanged

### Requirement: List and filter workspaces
The system SHALL list all workspaces in the device's order (manual, or sorted by name) with name, color, tab count and status. A filter input SHALL narrow the list by name as the user types, ignoring case and accents (diacritics), so a query typed without accents matches accented names and vice versa.

#### Scenario: Filter by substring
- **WHEN** workspaces "Home", "Work" and "Homelab" exist and the user types "HOME"
- **THEN** only "Home" and "Homelab" are listed

#### Scenario: Filter ignores accents
- **WHEN** workspaces "Música", "Musicals" and "Work" exist and the user types "musica"
- **THEN** "Música" and "Musicals" are listed
- **AND WHEN** the user types "MÚSICA"
- **THEN** the same two workspaces are listed

#### Scenario: Empty state
- **WHEN** no workspace exists
- **THEN** the launcher shows an empty-state message inviting the user to create one

### Requirement: User text is never interpreted as markup
Workspace names and tab titles SHALL always be rendered as plain text.

#### Scenario: Name containing HTML
- **WHEN** a workspace is named `<img src=x onerror=alert(1)>`
- **THEN** the literal text is displayed and no script executes

### Requirement: Reorder workspaces
The system SHALL let the user change the manual order of workspaces by dragging a row or with
move up/down actions. The manual order SHALL be stored with the workspaces and synced like other
workspace data.

#### Scenario: Move down
- **WHEN** the list is "A, B, C" in manual mode and the user moves "A" down
- **THEN** the list is "B, A, C" on this device and, after sync, on other devices

#### Scenario: Drag to the end
- **WHEN** the user drags "A" below "C"
- **THEN** the list is "B, C, A"

### Requirement: Keep workspaces sorted
The system SHALL offer the sort modes Manual, Name A-Z and Name Z-A as a per-device setting. In
a sorted mode, every workspace list on the device SHALL be ordered by name (case-insensitive,
accent-aware, numeric), and manual reordering SHALL be unavailable. Switching back to Manual SHALL
show the stored manual order unchanged.

#### Scenario: Sorted ascending
- **WHEN** the workspaces are "beta, Alpha, Project 10, Project 2" and the user picks Name A-Z
- **THEN** the list shows "Alpha, beta, Project 2, Project 10"

#### Scenario: New workspace in a sorted list
- **WHEN** Name A-Z is on and the user creates "Gamma"
- **THEN** "Gamma" appears in its sorted position instead of at the end

#### Scenario: Back to manual
- **WHEN** the user switches from Name Z-A to Manual
- **THEN** the list shows the manual order it had before sorting

### Requirement: Delete several workspaces
The system SHALL let the user select several workspaces and delete them after one confirmation
that states how many will be deleted. Before deleting, the system SHALL take an automatic backup
of all workspaces. Open workspaces among them SHALL be unbound from their windows, as with a
single delete.

#### Scenario: Bulk delete with backup
- **WHEN** the user selects "A" and "B" in the manage view, chooses Delete and confirms "Delete 2 workspaces?"
- **THEN** "A" and "B" are deleted
- **AND** Settings -> Backups lists a new backup taken before the deletion, which restores them

#### Scenario: Cancel bulk delete
- **WHEN** the user cancels the confirmation
- **THEN** nothing is deleted and the selection is kept

### Requirement: Workspace icon
Every workspace SHALL have an icon in its workspace color, in one of three styles: "App icon"
(the OpenWorkspaces icon drawn in the workspace color), "App icon with letter" (the same icon with
a letter A-Z or digit 0-9 overlaid in a badge) or "Replacement icon" (a rounded square in the
workspace color showing a letter, a digit or a catalog symbol). New workspaces SHALL use "App
icon". Workspace lists SHALL show each workspace's icon.

#### Scenario: Default style
- **WHEN** a workspace is created
- **THEN** its icon is the OpenWorkspaces icon drawn in the workspace color

#### Scenario: Recolor keeps the style
- **WHEN** workspace "Work" uses "App icon with letter" with "W" and its color changes to blue
- **THEN** its icon is the blue app icon with a blue "W" badge

### Requirement: Automatic letter
In the styles "App icon with letter" and "Replacement icon" the user SHALL be able to choose
"Automatic" instead of a fixed letter: the first letter or digit of the name, without accents and
upper-cased, which follows renames. When the name has no letter or digit, "App icon with letter"
SHALL show no badge and "Replacement icon" SHALL show a generic workspace symbol.

#### Scenario: Automatic letter from the name
- **WHEN** workspaces "work", "Música" and "2024 taxes" use "App icon with letter" with Automatic
- **THEN** their badges show "W", "M" and "2"

#### Scenario: Automatic follows rename
- **WHEN** "Work" uses Automatic and is renamed to "Home"
- **THEN** its icon shows "H"

#### Scenario: Fixed letter survives rename
- **WHEN** "Work" uses "Replacement icon" with "7" and is renamed to "Office"
- **THEN** its icon still shows "7"

#### Scenario: Name without letters or digits
- **WHEN** a workspace named "★★" uses "Replacement icon" with Automatic
- **THEN** its icon shows the generic workspace symbol

### Requirement: Choose a workspace icon
The manage view SHALL offer, per workspace, an icon button that opens an icon picker with the
three styles. For "App icon with letter" it SHALL list Automatic, A-Z and 0-9; for "Replacement
icon" it SHALL list Automatic, A-Z, 0-9 and the catalog symbols. Every entry SHALL have an
accessible label. A choice SHALL be saved immediately; Escape SHALL close the picker without
leaving the manage view. The color stays editable next to it.

#### Scenario: Pick a letter badge
- **WHEN** the user opens the icon picker of "Work", chooses "App icon with letter" and "B"
- **THEN** "Work" shows the app icon with a "B" badge in the launcher list and in its window's launcher tab

#### Scenario: Pick a replacement symbol
- **WHEN** the user chooses "Replacement icon" and the airplane symbol for "Travel"
- **THEN** "Travel" shows the airplane icon in its color

#### Scenario: Back to the app icon
- **WHEN** "Work" has a replacement icon and the user chooses "App icon"
- **THEN** "Work" shows the OpenWorkspaces icon in its color

### Requirement: Create a named workspace
The system SHALL let the user create a workspace with a non-empty name from the launcher. When the
current window is already bound to a workspace, the new workspace SHALL be created in a new empty
window without asking.

#### Scenario: Reject blank name
- **WHEN** the user confirms the new-workspace form with an empty or whitespace-only name
- **THEN** no workspace is created and the form remains open

#### Scenario: Window already bound
- **WHEN** the user creates a workspace from a window already bound to workspace "A"
- **THEN** the new workspace is created in a new empty window without asking, and "A" keeps its binding

### Requirement: Create in a window without tabs
When the current window is not bound to a workspace and has no syncable tabs, the new workspace
SHALL be created without tabs and bound to that window without asking.

#### Scenario: Create in an empty window
- **WHEN** the user enters "Research" in the new-workspace form of an unbound window that only has the launcher tab and a new-tab page, and confirms
- **THEN** a workspace named "Research" exists with no tabs, without any question
- **AND** the window is shown as the `Current` workspace

### Requirement: Import question on create
When the current window is not bound and has syncable tabs, the system SHALL ask "Import N tabs
from this window?" (N = syncable tab count) before creating anything. Confirming SHALL create the
workspace with those tabs, in order, bound to that window; declining SHALL create an empty
workspace in a new window and leave the current window unchanged; cancelling SHALL create nothing.

#### Scenario: Create with valid name
- **WHEN** the user creates "Research" in an unbound window with two web tabs
- **THEN** the launcher asks "Import 2 tabs from this window?"
- **AND WHEN** the user chooses Import
- **THEN** "Research" contains those two tabs in order and the window is its `Current` workspace

#### Scenario: Start empty in a new window
- **WHEN** the user creates "Research" in an unbound window with two web tabs and chooses "No, new window"
- **THEN** "Research" is created with no tabs and bound to a new window
- **AND** the original window keeps its two tabs and stays unbound

#### Scenario: Cancel the question
- **WHEN** the import question is shown and the user presses Escape or Cancel
- **THEN** no workspace is created and the form keeps the typed name
