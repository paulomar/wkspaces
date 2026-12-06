# workspace-management Specification

## Purpose
Defines how users create, customize, list, filter and remove workspaces, the named
collections of tabs that OpenWorkspaces manages.

## Requirements

### Requirement: Create workspace from current window
The system SHALL let the user create a workspace with a non-empty name. The new workspace SHALL capture the syncable tabs of the window where it was created and SHALL become bound to that window.

#### Scenario: Create with valid name
- **WHEN** the user enters "Research" in the new-workspace form of a window with two web tabs and confirms
- **THEN** a workspace named "Research" exists containing those two tabs in order
- **AND** the window is shown as the `Current` workspace

#### Scenario: Reject blank name
- **WHEN** the user confirms the new-workspace form with an empty or whitespace-only name
- **THEN** no workspace is created and the form remains open

#### Scenario: Window already bound
- **WHEN** the user creates a workspace from a window already bound to workspace "A"
- **THEN** the new workspace is created in a new empty window instead and "A" keeps its binding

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
The system SHALL list all workspaces in their stored order with name, color, tab count and status. A filter input SHALL narrow the list case-insensitively by name as the user types.

#### Scenario: Filter by substring
- **WHEN** workspaces "Home", "Work" and "Homelab" exist and the user types "HOME"
- **THEN** only "Home" and "Homelab" are listed

#### Scenario: Empty state
- **WHEN** no workspace exists
- **THEN** the launcher shows an empty-state message inviting the user to create one

### Requirement: User text is never interpreted as markup
Workspace names and tab titles SHALL always be rendered as plain text.

#### Scenario: Name containing HTML
- **WHEN** a workspace is named `<img src=x onerror=alert(1)>`
- **THEN** the literal text is displayed and no script executes
