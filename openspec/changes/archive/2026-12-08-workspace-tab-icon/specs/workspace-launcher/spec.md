## ADDED Requirements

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
