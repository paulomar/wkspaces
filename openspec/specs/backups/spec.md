# backups Specification

## Purpose
Defines automatic and manual backups (snapshots) of all workspaces and how users restore them.

## Requirements

### Requirement: Automatic backups
Before sync, import or restore changes the local workspaces, a backup (snapshot) of all
workspaces SHALL be stored with its time and reason. Automatic sync backups SHALL be taken at most
once per hour. At most ten automatic backups SHALL be kept, oldest removed first.

#### Scenario: Backup before applying remote changes
- **WHEN** a sync changes local workspaces and no sync backup was taken in the last hour
- **THEN** a backup of the workspaces before the change is stored

#### Scenario: Retention
- **WHEN** an eleventh automatic backup is stored
- **THEN** the oldest automatic backup is removed

### Requirement: Manual backups and restore
The settings page SHALL list backups (time, reason, workspace count), create a backup on demand
(at most ten manual backups are kept), and restore a backup after confirmation. Restoring SHALL
first back up the current state, then replace all workspaces with the backup; open workspaces SHALL
have their windows updated, and open workspaces absent from the backup SHALL lose their binding
while their windows stay open.

#### Scenario: Restore a backup
- **WHEN** the user restores a backup taken before deleting workspace "Work"
- **THEN** "Work" exists again and a backup of the state before the restore is listed

#### Scenario: Restore with an open workspace
- **WHEN** the user restores a backup in which an open workspace had other tabs
- **THEN** that workspace's window shows the backed-up tabs and stays bound

### Requirement: Backup location is explained
The Backups section SHALL state that backups are stored in this browser's extension storage on
this device only, that they are neither in Google Drive nor in a folder nor synced, that they are
deleted when the extension is removed, and that Export saves a copy to a file. It SHALL show the
space the backups use and the retention limits.

#### Scenario: Location note
- **WHEN** the user opens the Backups section
- **THEN** a note says backups stay in this browser on this device, are not in Google Drive, and suggests Export for a file copy
- **AND** it shows the storage used by backups (for example "120 KB") and "Keeps up to 10 automatic and 10 manual backups"
