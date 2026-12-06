# workspace-tab-editing Specification

## Purpose
Defines how users inspect a workspace's saved tabs from the launcher and edit the tabs of
closed workspaces without opening their windows.

## Requirements

### Requirement: Inspect saved tabs
The launcher SHALL let the user view the saved tabs of any workspace (title, URL host, pinned and group indication) in order.

#### Scenario: View tabs
- **WHEN** the user chooses "Edit tabs" for workspace "Work" with three saved tabs
- **THEN** the three tabs are listed in order with their titles

### Requirement: Edit tabs of a closed workspace
For a closed workspace the user SHALL be able to remove a saved tab and move a saved tab up or down; changes SHALL be persisted immediately. Removing a tab SHALL also remove it from its group, and a group left empty SHALL be removed.

#### Scenario: Remove a tab
- **WHEN** the user removes tab B from closed workspace "Work" with tabs A, B, C
- **THEN** the saved tabs are A, C

#### Scenario: Reorder a tab
- **WHEN** the user moves tab C up in closed workspace "Work" with tabs A, B, C
- **THEN** the saved tabs are A, C, B

### Requirement: Open workspaces are read-only in the editor
For an open workspace the tab list SHALL be read-only, because the window is the source of truth.

#### Scenario: Editing an open workspace
- **WHEN** the user opens "Edit tabs" for an open workspace
- **THEN** no remove or reorder controls are shown

### Requirement: Open a single saved tab
The user SHALL be able to open one saved tab of a closed workspace in the current window without opening the workspace.

#### Scenario: Open single tab
- **WHEN** the user clicks "Open here" on saved tab B of closed workspace "Work"
- **THEN** B's URL opens as a new active tab in the current window and "Work" is unchanged
