# Spec Delta

## MODIFIED Requirements

### Requirement: Icons in the sync document
Workspace icons SHALL sync. A missing icon SHALL NOT override the other side's icon; an explicit
reset to the app icon SHALL sync; icon values this version does not know SHALL be kept. Icons SHALL also be
kept outside the document, where older versions do not write, and SHALL be taken from there when an older
version wrote the document. A failure to keep them SHALL NOT fail the sync.

#### Scenario: Icon syncs
- **WHEN** the user picks "Replacement icon" with "7" for "Work" on device A and both devices sync
- **THEN** "Work" shows the same icon on device B

#### Scenario: Unknown icon from another device
- **WHEN** a sync document contains an icon value this version does not know
- **THEN** the workspace is shown with the "App icon" style, the value is kept when this device writes the document, and nothing else is rejected

#### Scenario: Older device does not erase icons
- **WHEN** "Work" has the icon "B" and a device with an older version writes the document without icon fields
- **THEN** after the next sync "Work" still shows "B" on this device and in the document this device writes

#### Scenario: New device after an older one
- **WHEN** an older version wrote the document last, and a device without any workspace connects
- **THEN** its workspaces have the icons that were chosen before, and the document has them again

#### Scenario: Reset to the app icon syncs
- **WHEN** "Work" has the icon "B" on device A and the user chooses "App icon"
- **THEN** after both devices sync, "Work" shows the app icon on device B
