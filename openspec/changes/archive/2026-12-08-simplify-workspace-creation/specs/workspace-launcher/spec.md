## MODIFIED Requirements

### Requirement: Import entry point
The launcher and the settings page SHALL offer an "Import" action that opens the import guide in
a tab of the current window, reusing an already open guide tab when there is one.

#### Scenario: Open the importer from the launcher
- **WHEN** the user chooses "Import" in the launcher
- **THEN** the import guide opens in a tab of the current window and the launcher closes

#### Scenario: Reuse an open importer
- **WHEN** a guide tab is already open and the user chooses "Import" again
- **THEN** that tab and its window are focused instead of opening another one
