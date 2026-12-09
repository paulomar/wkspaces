## ADDED Requirements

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

## REMOVED Requirements

### Requirement: Create workspace from current window

**Reason**: Split into "Create a named workspace", "Create in a window without tabs" and "Import question on create", one behavior each; the text exceeded 500 characters.

**Migration**: None. Every statement and scenario moves unchanged to the new requirements.
