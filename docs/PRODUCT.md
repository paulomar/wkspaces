# OpenWorkspaces - Product

## Vision

Edge Workspaces' **one window per workspace** model and compact top-left launcher, available in
any Chromium browser (Chrome, Edge, Brave) as an open, free extension, with workspaces that follow
you across browsers and machines through cloud sync (Google Drive first).

## Principles

1. **Window-isolated contexts** - a workspace maps 1:1 to a browser window. Selecting an open
   workspace focuses its window; selecting a closed one restores its tabs into a new window.
2. **Non-intrusive launcher** - a pinned tab at the far left opens a compact card anchored to the
   top-left; dismissing it (Esc, click outside, close) returns to the previous tab.
3. **Local-first** - everything works offline; sync is additive.
4. **No lock-in** - plain data model, export/import, pluggable sync providers.

## Feature set (current)

| Area           | Behavior                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Launcher       | Pinned launcher tab in every normal window (can be disabled in settings) and toolbar popup (`Alt+W`). The pinned tab shows the window's workspace icon and name (title). Filter (ignores case and accents), keyboard navigation, `Current` / `Open` status.                                                                                                                              |
| Workspaces     | Create in the current window (asks before importing its tabs; "No" starts it empty in a new window), rename, recolor (12 presets + custom), delete with confirmation (window stays open). Manage view: drag/arrow reorder (synced), per-device sort by name, bulk delete (after "Select") with an automatic backup, icon picker (app icon, app icon + letter, replacement icon; synced). |
| Window binding | Open/focus, automatic capture of tab changes in bound windows, workspace keeps its tabs when its window closes. Close & save from the launcher menu.                                                                                                                                                                                                                                     |
| Session        | Pinned tabs and tab groups (title, color, collapsed) are saved and restored. Windows restored by the browser after a restart are rebound to their workspaces.                                                                                                                                                                                                                            |
| Tabs           | "Move tab to workspace" page context menu. "Edit tabs" view: inspect any workspace; for closed ones remove, reorder or open single tabs.                                                                                                                                                                                                                                                 |
| Import         | Import guide (launcher / settings): open an Edge workspace (or any window) in its own window and create a workspace there, answering Import.                                                                                                                                                                                                                                             |
| Backups        | Automatic backup before sync/import/restore changes (sync at most hourly), manual backups, restore from settings (open windows are updated). Kept in extension storage on this device only (not synced); settings shows location, size and limits, plus the installed version.                                                                                                           |
| Portability    | Export all workspaces to JSON; import merging with or replacing local workspaces.                                                                                                                                                                                                                                                                                                        |
| Sync (core)    | Provider-independent engine: per-tab three-way merge with tombstones, live apply to open windows, first-connect modes.                                                                                                                                                                                                                                                                   |
| Google Drive   | Connect in settings (own OAuth client, see docs/SETUP.md); file `OpenWorkspaces/openworkspaces-sync.json`; wizard (merge / keep Drive / keep this browser); status, sync now, disconnect; changes arrive within ~30 s; optional confirm-before-apply with "Update available" + Apply.                                                                                                    |
| Taskbar        | Windows only, off by default: name and icon of the workspace on each window (taskbar preview, Alt+Tab) through the optional companion app, with an icon near the clock. Set up step by step in the settings.                                                                                                                                                                             |
| Localization   | English (default) and Portuguese (Brazil).                                                                                                                                                                                                                                                                                                                                               |

## Roadmap to v1.0.0

| Change                                    | Scope                                                                                                                               |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `bootstrap-extension-foundation` (v0.1.0) | Foundation and POC parity.                                                                                                          |
| `workspace-session-fidelity` (v0.2.0)     | Pinned tabs and tab groups, rebinding after browser restart, "Move tab to workspace", edit tabs of closed workspaces, close & save. |
| `import-open-windows` (v0.3.0)            | Guided, selective import of open windows (e.g. Edge workspaces).                                                                    |
| `sync-engine-core` (v0.4.0)               | Per-tab three-way merge, tombstones, snapshots, JSON export/import.                                                                 |
| `google-drive-sync` (v0.5.0)              | Google Drive provider, first-connect wizard, live apply.                                                                            |
| `release-v1` (v1.0.0)                     | Hardening and v1.0.0.                                                                                                               |

## Decisions log

| Date       | Decision                                                                                                                                                                                                                      | Rationale                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 2026-12-06 | Rewrite from scratch; the POC (docs/POC) is UX reference only.                                                                                                                                                                | POC lacked types/tests and had data-loss and XSS defects.                                                |
| 2026-12-06 | Keep the dual launcher: left-pinned tab + toolbar popup.                                                                                                                                                                      | Validated by the POC; user preference.                                                                   |
| 2026-12-06 | Edge import works from open windows (no access to Edge's workspace store).                                                                                                                                                    | Edge exposes no API; its local cache is empty, data lives in OneDrive.                                   |
| 2026-12-06 | Sync: Google Drive visible folder (`drive.file`), per-tab 3-way merge, remote changes applied live by default (banner mode optional), no encryption in v1.                                                                    | Confirmed with the product owner.                                                                        |
| 2026-12-06 | v1 is distributed unpacked with a fixed manifest key (stable ID `bblpicoebkcelbigkaebbggeonbpogan`).                                                                                                                          | Same ID on every browser - required by the OAuth redirect URI.                                           |
| 2026-12-06 | Firefox out of scope for v1.                                                                                                                                                                                                  | Focus on Chromium browsers.                                                                              |
| 2026-12-06 | Rebind restored windows via a `#ws=<id>` marker in the launcher tab URL; fallback: URL similarity >= 80%, unique best match, only right after browser startup.                                                                | Window IDs change on restart; the browser restores the launcher tab URL.                                 |
| 2026-12-06 | Only closed workspaces can be edited in the "Edit tabs" view.                                                                                                                                                                 | The open window is the source of truth for an open workspace.                                            |
| 2026-12-06 | Edge import = guided capture of the windows Edge opens (watch mode: importable once tabs are idle for 1.5 s, max 20 s); re-imports offer to update the similar workspace.                                                     | Edge exposes no workspace API; avoids duplicates on repeated imports.                                    |
| 2026-12-08 | Manual order syncs (`sortKey`); "keep sorted" (Name A-Z / Z-A) is a per-device view setting that never rewrites sort keys (v1.2.0).                                                                                           | Devices do not fight over order; switching back to Manual restores the manual order.                     |
| 2026-12-07 | Import = create a workspace in the window to import (with an "Import N tabs?" question); the import page with candidates, update and guided watch is removed (v1.1.0).                                                        | v1.0.0 testing: the import page was confusing and mixed windows up; the plain flow worked.               |
| 2026-12-08 | Workspaces are identified by an icon on the pinned launcher tab (three styles: app icon, app icon + letter/number badge, replacement icon), name in the tab title (v1.4.0).                                                   | Pinned tabs show only the favicon, never the title; the product owner chose the three styles.            |
| 2026-12-13 | The repository is public. It starts from a copy of the private one with the same history and tags, without the maintainer's private email; old pull requests stay private.                                                    | Companion app downloads, privacy policy page, free CI and free code signing need a public repository.    |
| 2026-12-13 | Distribute through one unlisted Chrome Web Store item for Chrome, Edge and Brave, submitted by CI on every tag and meant to keep the current extension ID (v1.5.0).                                                           | Automatic updates avoid browsers left on old versions; few users, so no public listing.                  |
| 2026-12-12 | Show the workspace in the Windows taskbar preview and Alt+Tab through an optional companion app (Native Messaging), with its own releases; released with v1.6.0 ([findings](research/taskbar-helper.md)).                     | Extensions cannot change window titles or icons; naming windows by hand defeats the purpose.             |
| 2026-12-08 | Sync tolerates older versions: a missing icon is "no information", never a reset (explicit `app` resets); documents carry a writer stamp and an unstamped foreign write shows an "older version is syncing" warning (v1.4.1). | Field case: a background Chrome on an older build erased every icon on each sync, invisibly.             |
| 2026-12-06 | Merge rules: one-sided change wins; both changed -> most recently updated workspace; tab edit beats tab removal; workspace deletion always wins; tombstones kept 30 days.                                                     | No silent loss of concurrent edits; deletions do not resurrect.                                          |
| 2026-12-06 | Google sign-in uses `launchWebAuthFlow` (implicit flow, web client) instead of `getAuthToken`.                                                                                                                                | `getAuthToken` only works in Google Chrome; one flow for Chrome, Edge and Brave without a client secret. |
| 2026-12-06 | Pull by polling file metadata every 30 s plus on startup and window focus.                                                                                                                                                    | Drive push notifications need a public server; metadata checks are cheap.                                |
| 2026-12-06 | Tombstones are derived from the last synced base instead of being stored on every local delete.                                                                                                                               | Same result without touching every domain operation or the schema.                                       |

## Known browser behaviors

- **Edge** saves the launcher tab into its own workspaces while they are open. Disable the
  launcher tab during a migration if that matters.

- Rebinding after restart needs the browser to restore the previous session ("Continue where
  you left off"). Without the launcher tab, rebinding falls back to matching tab URLs.

- **Edge** may ask "close window with pinned tabs?" because of the launcher tab. Choose
  "don't ask again", or disable the launcher tab in settings.
- **Brave** may ask for confirmation before closing a window with multiple tabs (browser setting).
