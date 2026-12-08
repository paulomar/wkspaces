# Proposal

## Why

v1.0.0 testing feedback:
- The settings page ("OpenWorkspaces Settings") does not show which version is installed.
  Users need the version to compare with the GitHub releases and to report issues.
- The Backups section does not say where backups are kept. Users could think they are in Google
  Drive or in a folder on disk. They are actually in the browser's extension storage on this
  device only, so they are lost if the extension is removed.

## What Changes

- The settings page header shows the installed version (from the manifest), e.g.
  "OpenWorkspaces Settings - v1.3.0".
- The Backups section explains:
  - Backups are stored in this browser's extension storage, on this device only.
  - They are not in Google Drive or in any folder, and are not synced.
  - They are deleted if the extension is removed.
  - Use Export to keep a copy in a file.
- It also shows how much space the backups use and the retention limits (10 automatic +
  10 manual).
- **Accent-insensitive search** (added at the user's request for this release):
  - The launcher filter ignores accents as well as case, so "musica" finds "Música" and
    "MÚSICA" finds "Musica". This helps when typing Portuguese without accents.
  - The filter matches workspace names; there is no tab search today, so none is changed.

## Capabilities

### New Capabilities
- `settings-page`: what the settings page shows about the installation (version).

### Modified Capabilities
- `backups`: the location and limits of backups are shown to the user.
- `workspace-management`: the filter ignores accents (and the list follows the device's order,
  aligning the text with v1.2.0).

## Impact

- `Settings.svelte`, `Backups.svelte`; `filterWorkspaces` (domain).
- `snapshot.list` response gains `bytesInUse` (via `storage.local.getBytesInUse`, behind the
  storage port).
- Locale strings in en and pt-BR; README backups section.
- Release v1.3.0.
- Depends on `manage-workspaces` (merged first; independent code, sequenced only for
  versioning).

## Out of scope

- Storing backups in Google Drive or on disk automatically.
- Configurable retention.
