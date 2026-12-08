## MODIFIED Requirements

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
