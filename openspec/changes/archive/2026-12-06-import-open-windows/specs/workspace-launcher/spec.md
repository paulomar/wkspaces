## ADDED Requirements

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
