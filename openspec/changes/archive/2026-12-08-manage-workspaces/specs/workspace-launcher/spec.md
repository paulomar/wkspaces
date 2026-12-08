## ADDED Requirements

### Requirement: Manage view
The launcher header (toolbar popup and launcher tab) SHALL show Manage, Import and New actions,
in that order. Manage SHALL switch the list into a manage view offering, per workspace, a drag
handle, move up/down, inline rename, color and a selection checkbox, plus a sort mode selector, a
delete-selected action and Done. Done SHALL return to the normal list.

#### Scenario: Enter and leave the manage view
- **WHEN** the user clicks Manage
- **THEN** the manage view lists all workspaces with their manage controls
- **AND WHEN** the user clicks Done
- **THEN** the normal list is shown again in the current order

#### Scenario: Keyboard reorder
- **WHEN** a row has focus in the manage view in Manual mode and the user presses Alt+Down
- **THEN** that workspace moves one position down and keeps focus

#### Scenario: Reorder disabled while sorted
- **WHEN** a sorted mode is selected
- **THEN** drag handles and move buttons are disabled and a hint explains that the list is sorted by name
