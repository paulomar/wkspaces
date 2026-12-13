# Changelog

All notable changes to OpenWorkspaces. Versions follow [Semantic Versioning](https://semver.org).

## [1.6.0] - 2026-12-13

### Added

- Windows: the taskbar preview and Alt+Tab can show each workspace's name and icon. Set it up in
  Settings -> Workspaces in the Windows taskbar; it needs the small OpenWorkspaces Companion app,
  offered there. It is off by default, and the new browser permission is requested only when you connect.
- A "!" on the toolbar button and a notice in the workspace list tell when sync waits for a new Google
  sign-in.

### Fixed

- Workspace icons stay safe when a browser with an older OpenWorkspaces version syncs, also for a newly
  connected browser: Google Drive now keeps a second file, `openworkspaces-icons.json`.
- The Google sign-in lasts longer: silent renewal names the connected account, is tried again after a
  failure, and a restart of the extension for the companion app keeps the sign-in.

### Changed

- The warning about an older OpenWorkspaces version says what to do, and no longer comes and goes while the
  older browser keeps syncing.
- New settings page: clear groups, one style for all buttons and switches, and technical options behind
  "More options".

## [1.5.0] - 2026-12-13

### Added

- Privacy policy, in English and Portuguese, linked from the settings page.
- Package and automatic submission for the Chrome Web Store (unlisted item). Until the item is
  approved, install from the GitHub release as before.

## [1.4.1] - 2026-12-08

### Fixed

- Icons no longer revert to the app icon when a browser with an older OpenWorkspaces version
  (for example one running in the background) syncs: a missing icon no longer counts as a
  reset. Choosing "App icon" is still synced.

### Added

- Settings -> Sync warns when a browser with an older OpenWorkspaces version is syncing (shown
  for 24 hours after it was last seen), so it can be updated or closed.

### Changed

- Manage: the selection checkboxes and "Delete selected" appear only after clicking "Select".

## [1.4.0] - 2026-12-08

### Added

- Workspace icons, in the workspace color, chosen per workspace in Manage (icon button): the app
  icon, the app icon with a letter or number badge, or a replacement icon (letter, number or one
  of 16 symbols). "Automatic" uses the first letter or number of the name.
- The pinned launcher tab shows the window's workspace: its icon as the tab icon and its name as
  the tab title (visible on hover and in the window title). Windows without a workspace keep the
  OpenWorkspaces icon.
- Icons sync between browsers and are included in JSON export/import.

### Notes

- A browser still on 1.3.0 or older can drop chosen icons when it syncs. Update every browser to
  1.4.0.

## [1.3.0] - 2026-12-08

### Added

- The settings page shows the installed version.
- Backups explain where they are kept (this browser, this device only; not in Google Drive, not
  synced), how much space they use and how many are kept.

### Changed

- The launcher filter ignores accents: "musica" finds "Música".
- Portuguese texts added in 1.1.0 and 1.2.0 now say "espaço de trabalho" and "cópia", like the
  rest of the translation.

## [1.2.0] - 2026-12-08

### Added

- Manage view (`[Manage] [Import] [New]` in the launcher and popup): reorder workspaces by
  dragging or with the arrows / Alt+↑/↓ (the order syncs), sort by name A–Z or Z–A (per
  browser, also used by the "Move tab to workspace" menu), rename and recolor inline, and delete
  several workspaces at once after one confirmation. A backup is taken before a bulk delete.

## [1.1.0] - 2026-12-08

### Changed

- Creating a workspace in a window with tabs asks "Import N tabs from this window?": Import
  keeps them in this window, "No, new window" starts the workspace empty in a new window. An
  empty window becomes the workspace without a question.
- "Import" now opens a short guide: open an Edge workspace (or any window) in its own window and
  create a workspace there.

### Removed

- The Import windows page (candidate list, suggested names, update a similar workspace, guided
  capture watch).

## [1.0.0] - 2026-12-06

First stable release: everything below, plus release engineering.

### Added

- Downloadable build (`openworkspaces-<version>.zip`) attached to each GitHub release.
- End-to-end tests on Microsoft Edge in CI (besides Chromium).
- User guide (README), release procedure and manual checklist (docs/RELEASE.md).

## [0.5.0] - 2026-12-06

### Added

- Google Drive sync: sign-in with your own OAuth client (Chrome, Edge, Brave), shared file in a
  visible `OpenWorkspaces` folder, first-connect wizard (merge / keep Drive / keep this browser),
  status, sync now, disconnect, "sign in again".
- Changes from other browsers arrive within ~30 s (and on window focus); local changes are pushed
  after 2 s.
- Optional confirm-before-apply: open workspaces show "Update available" with Apply.

## [0.4.0] - 2026-12-06

### Added

- Sync engine: per-tab three-way merge with tombstones; remote changes update open windows.
- Backups: automatic before sync/import/restore, manual, restore from settings.
- Export all workspaces to JSON; import merging with or replacing local workspaces.

## [0.3.0] - 2026-12-06

### Added

- Import open windows as workspaces, with suggested names and "update a similar workspace".
- Guided capture to bring over Microsoft Edge workspaces one window at a time.

## [0.2.0] - 2026-12-06

### Added

- Pinned tabs and tab groups are saved and restored.
- Windows restored after a browser restart are attached to their workspaces again.
- "Move tab to workspace" context menu, close & save, edit the tabs of closed workspaces.

## [0.1.0] - 2026-12-06

### Added

- Workspaces bound to windows: create from a window, open/focus, automatic saving, rename,
  recolor, delete.
- Pinned launcher tab and toolbar popup (`Alt+W`), filter and keyboard navigation.
- English and Portuguese (Brazil).

[1.0.0]: https://github.com/paulomar/wkspaces/releases/tag/v1.0.0
[0.5.0]: https://github.com/paulomar/wkspaces/releases/tag/v0.5.0
[0.4.0]: https://github.com/paulomar/wkspaces/releases/tag/v0.4.0
[0.3.0]: https://github.com/paulomar/wkspaces/releases/tag/v0.3.0
[0.2.0]: https://github.com/paulomar/wkspaces/releases/tag/v0.2.0
[0.1.0]: https://github.com/paulomar/wkspaces/releases/tag/v0.1.0
