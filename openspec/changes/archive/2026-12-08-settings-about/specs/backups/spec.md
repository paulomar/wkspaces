## ADDED Requirements

### Requirement: Backup location is explained
The Backups section SHALL state that backups are stored in this browser's extension storage on
this device only, that they are neither in Google Drive nor in a folder nor synced, that they are
deleted when the extension is removed, and that Export saves a copy to a file. It SHALL show the
space the backups use and the retention limits.

#### Scenario: Location note
- **WHEN** the user opens the Backups section
- **THEN** a note says backups stay in this browser on this device, are not in Google Drive, and suggests Export for a file copy
- **AND** it shows the storage used by backups (for example "120 KB") and "Keeps up to 10 automatic and 10 manual backups"
