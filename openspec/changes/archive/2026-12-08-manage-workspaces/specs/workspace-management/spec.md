## ADDED Requirements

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
