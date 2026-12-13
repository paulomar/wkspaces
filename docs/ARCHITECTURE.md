# OpenWorkspaces - Architecture

Manifest V3 extension built with WXT, TypeScript (strict) and Svelte 5.

## Layers

```
src/
  domain/      pure model + operations (no browser APIs); domain/sync: document, merge, JSON
  storage/     schema, migrations, Repository (single writer), Mutex
  ports/       BrowserPorts interfaces + chrome adapter
  sync/google/ Google auth (launchWebAuthFlow), Drive REST client, GoogleDriveProvider
  background/  service-worker services: WindowBinder, LauncherTabManager, SessionRestorer,
               ContextMenuManager, SnapshotStore, StateApplier,
               SyncEngine, SyncController, TaskbarCompanion, router, view
  shared/      message contracts, i18n, clock/id generators; glyph.ts draws workspace icons as
               SVG data URLs (lists, launcher tab favicon) or on a canvas (taskbar)
  ui/          Svelte components (Launcher, ManageWorkspaces, IconPicker, TabEditor, ImportGuide,
               LauncherTab, Settings) + UiApi client
  entrypoints/ WXT entrypoints: background, launcher and import (unlisted pages), popup, options
```

```
 launcher tab / popup / options (Svelte)
        |  runtime.sendMessage(CommandMessage)      ^ storage.onChanged -> refresh view
        v                                           |
 +--------------------------- service worker ---------------------------+
 |  router (typed commands)                                              |
 |    |-- WindowBinder ------ open/focus, bind, debounced capture,        |
 |    |                      pins/groups restore, close & save, move tab|
 |    |-- LauncherTabManager - pinned launcher tab, #ws= marker, dismiss |
 |    |-- SessionRestorer ---- rebind restored windows (marker/similarity)|
 |    |-- ContextMenuManager - "Move tab to workspace" menu              |
 |    |-- StateApplier ------- external changes -> storage + open windows  |
 |    |-- SyncEngine --------- read/merge/apply/write via SyncProvider     |
 |    |-- SyncController ----- Drive connection, wizard, alarms/focus checks|
 |    |-- TaskbarCompanion --- windows and icons -> Windows companion app   |
 |    '-- Repository -------- FIFO mutex: read -> pure op -> write diff  |
 +----------------------------------|------------------------------------+
                                    v
        chrome.storage.local (ow.meta, ow.workspaces, ow.device, ow.sync, ow.syncConfig,
                              ow.snapshots)
        chrome.storage.session (ow.tabIdMap, ow.groupIdMap, ow.lastActiveTab, ow.syncToken)
```

## Key rules

- **Single writer:** only the service worker writes storage; every mutation goes through
  `Repository.mutate`, serialized by a FIFO mutex, so concurrent events never lose updates.
- **Ports:** background services depend on `BrowserPorts`, never on `chrome.*` directly; tests
  run them against `tests/support/fake-browser.ts`.
- **MV3 lifetime:** no correctness depends on in-memory state; startup (`app.start`) is idempotent
  and purges stale window bindings.

## Data model (schema v2)

| Key                        | Content                                                                                                     | Shared by sync |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------- |
| `ow.meta`                  | `{ schemaVersion, deviceId }`                                                                               | no             |
| `ow.workspaces`            | `{ [id]: Workspace }` (below)                                                                               | yes (future)   |
| `ow.device`                | `{ bindings: { [windowId]: workspaceId }, settings: { showLauncherTab, workspaceSort, taskbarCompanion } }` | no             |
| `ow.sync`                  | engine state: last merged document (base), revision, last sync/error, saved icons                           | no             |
| `ow.snapshots`             | backups `{ id, createdAt, reason, workspaceCount, workspaces }`                                             | no             |
| session `ow.tabIdMap`      | live tab id -> stable saved tab id                                                                          | no             |
| session `ow.groupIdMap`    | live group id -> stable saved group id                                                                      | no             |
| session `ow.lastActiveTab` | window id -> last non-launcher tab                                                                          | no             |
| session `ow.windowOrder`   | window ids, used last first (companion)                                                                     | no             |

```
Workspace  = { id, name, color, icon?, sortKey, tabs: SavedTab[], groups: SavedGroup[], createdAt, updatedAt }
SavedTab   = { id, url, title, pinned, groupId: string | null }
SavedGroup = { id, title, color: grey|blue|red|yellow|green|pink|purple|cyan|orange, collapsed }
```

- `icon` (optional, `domain/icons.ts`): absent = the app icon in `color`; `badge[:C]` = app icon
  with a letter/digit badge; `glyph[:C|:s:<symbol>]` = replacement icon. No glyph = Automatic
  (first letter or digit of the name). Unknown values read as the app icon and are kept as they
  are. In a merge an absent icon is "no information" (written by a version without icons) and
  never wins; a reset to the app icon is stored as an explicit `app`.
- The sync document carries `writer: { version, at }` (ignored by comparisons). A document changed
  by another device without it was written by an older version: the engine records
  `olderWriterSeenAt` and settings warn for 24 hours; a current document ends the warning only when the
  last sighting is 10 minutes old, because both devices may write in turns. The launcher tab sets
  its own `document.title` and favicon from the window's workspace (`ui/tab-identity.ts`).
- IDs are UUIDs; saved tab and group IDs stay stable across navigation, close/reopen and browser
  restarts (live tabs are matched to saved tabs by URL, in order: `matchTabs`).
- Saved tab order keeps browser invariants: pinned tabs first, group members contiguous
  (`normalizeSession`).
- `sortKey` uses fractional indexing (base-36) so reorders on different devices merge.
  `workspace.move` rewrites only the moved workspace's key. Lists (launcher, popup, context
  menu) use `orderedWorkspaces(map, settings.workspaceSort)`: manual = by `sortKey`, name modes =
  `Intl.Collator` (base sensitivity, numeric) with an id tiebreak.
- The launcher filter folds case and accents on both sides (`foldForSearch`: NFD, strip `\p{M}`,
  lower-case) and matches substrings of names.
- `snapshot.list` returns the backups and their size (`StorageArea.getBytesInUse`); the settings
  page reads its version from the manifest through `UiApi.extensionVersion()`.
- `workspace.deleteMany` stores an automatic backup (reason `delete`) and then deletes in one
  write.
- Captured URLs: `http`, `https`, `file` only; launcher and browser-internal pages are excluded.
- Migrations run at startup (v1 -> v2 adds pinned/groupId/groups); data from a newer schema puts
  the extension in read-only mode.

## Session restore

- Bound windows carry `launcher.html#ws=<workspaceId>` in their launcher tab. The browser restores
  that URL, so on startup and whenever a launcher tab appears the `SessionRestorer` rebinds the
  window (unknown markers, or markers of a workspace open elsewhere, are cleared).
- Fallback on `runtime.onStartup` (and windows created in the next 60 s): bind unbound windows to
  unbound workspaces with URL similarity >= 0.8 and a unique best match.

## Import

Importing is creating: `workspace.create { placement }` -> `WindowBinder.createFromWindow`.
`adopt` binds the window and captures its tabs; `new-window` (or a window that is already bound)
creates the workspace empty in a new window. `view.get` returns `importableTabCount` (syncable
tabs of the unbound window); the launcher re-reads it on submit and asks before adopting a
non-empty window. `import.html` is a static guide (`ImportGuide`), opened or focused by
`import.open`.

## Sync

- **Document** (format 1): `{ workspaces: { [id]: Workspace & { removedTabs } }, deleted }`; no
  device data. `toSyncDoc(local, base)` derives tombstones from the base (30-day expiry).
- **Merge** (`mergeDocs(base, local, remote)`, pure): field-level three-way merge for
  workspaces, tabs and groups; conflicts -> most recently updated side; tab edit beats removal;
  deletion wins; order follows the side that reordered; `normalizeSession` keeps invariants.
- **Engine:** `provider.read()` -> `StateApplier.apply(current => fromSyncDoc(merge(...)))` ->
  `provider.write(doc, expectedRevision)` (`SyncConflictError` -> retry, 3x) -> store base.
  Local workspace changes request a debounced sync (skipped when equal to the base).
- **StateApplier:** flushes and pauses captures of bound windows, mutates storage, backs up the
  previous workspaces, then `WindowBinder.applySession` reshapes changed open windows (open,
  close, navigate, pin, order, group) and resumes capture. Shared by sync, JSON import, restore.
- **Deferred apply** (confirm-before-apply): open workspaces whose merged tabs differ keep their
  local tabs and are listed in `ow.sync.pending`; the base records their local version so the
  unapplied remote edits are not taken as local reversions. `applyPending(id)` re-syncs with that
  workspace live; closing its window releases it on the next sync.
- **Google Drive:** OAuth implicit flow via `identity.launchWebAuthFlow` (`drive.file` scope,
  token in session storage, silent renewal with `prompt=none`, `AuthRequiredError` -> "sign in
  again"). `GoogleDriveProvider` stores one JSON file in the `OpenWorkspaces` folder; the Drive
  file `version` is the revision (checked right before each upload; a lost race is merged on the
  next cycle).
- **Icon copy:** versions before icons drop them when they rewrite the document, so `openworkspaces-icons.json`
  keeps `{ [workspaceId]: icon }` in the same folder. It is written when icons changed, and read when the
  document has no writer stamp or at a first sync, for icons that neither document nor base know. Its
  failures never fail a sync.
- **Sign-in:** the silent renewal sends the connected account as `login_hint`; after a failure it is tried
  again every 10 minutes. Meanwhile the toolbar button has a "!" (`ToolbarPort`) and the launcher a notice.
  `ExtensionRestarter` carries the token through its own restart in `ow.carriedToken`.
- **Latency/cost:** push = 2 s debounce + metadata + upload (~1-2 s). Pull = alarm every 30 s,
  browser startup, window focus (throttled to 10 s): one metadata request, a full sync only when
  the version changed. Idle cost ~2 small requests per minute per browser.
- **Test endpoint:** `ow.syncConfig.endpoint` may point the Drive client at a loopback fake Drive
  (static token, no Google sign-in); non-loopback URLs are rejected.

## Windows companion app

`TaskbarCompanion` (extension) talks to `companion/` (C#, Native AOT) through Native Messaging while the
device setting `taskbarCompanion` is on. Extensions cannot change window titles or icons; the app can.

```
 extension                                companion
   hello {protocol: 1, extension}  --->
                                   <---   hello {protocols: [1], version}
   icon {key, png}                 --->   once per distinct icon and connection
   windows [{id, title, bounds,    --->   match, label, restore
     state, focused, name, iconKey,
     recent?}]
                                   <---   error {code}
                                   <---   open-settings {}
                                   <---   mode {mode: on | off | quit}
```

- A context that was running when `nativeMessaging` was granted cannot use it. After the first permission
  `ExtensionRestarter` therefore restarts the extension once and opens the settings page again. Windows
  that only hold pages of the extension get a temporary tab first, because the browser closes those pages.
- The browser starts one copy per profile and ends it by closing the connection; the app then restores
  titles and icons. After an unexpected end the extension starts it again after 1, 2 and 4 s.
- `Matcher` pairs the extension's window ids with window handles by title, then position, then settled focus,
  then the order of last use (`recent` against the z-order, for complete groups of equal windows). A new
  pair must hold for 200 ms, and focus held for 1.5 s corrects a wrong one. `Labeler.Tick` compares again
  every second, so that late titles and replaced icons need no event. A window property marks the windows
  labeled by a running copy, so that another profile of the same browser leaves them alone.
- The browser's own title changes are caught by a window event hook and get the name back at once.
- Registration under `HKCU` for Chrome (also read by Brave), Edge and Chromium, only for this extension's
  ID. `nativeMessaging` is an optional permission, requested when the user connects.
- `ModeStore` (`HKCU\Software\OpenWorkspaces Companion`) holds the user's choice for all browsers. `off`: copies
  stay connected and restore the windows. `quit`: all copies end, and copies started later end at once;
  the extension then tries again when the browser is used, at most every 10 s. Opening the app ends `quit`.
- The icon near the clock is a separate copy (`--tray`), one per Windows user, started by the setup or by
  any browser's copy. Browser copies report browser and window counts to it with `WM_COPYDATA`, never
  titles or names. Setup and status use the Windows task dialog (`Dialogs`, `Setup`, `Texts`).

## Testing

| Level       | Tooling                                                  | Location            |
| ----------- | -------------------------------------------------------- | ------------------- |
| Unit        | Vitest, fast-check                                       | `tests/unit`        |
| Integration | Vitest + fake browser (+ in-memory provider, fake Drive) | `tests/integration` |
| Component   | Vitest + jsdom + Testing Library                         | `tests/component`   |
| E2E         | Playwright loading the real unpacked build               | `e2e/`              |
| Companion   | xUnit; Playwright with real windows on Windows           | `companion/`        |

- Coverage gate: 85% lines/branches/functions/statements on domain, storage, background, shared, sync.
- E2E browser: `OW_BROWSER=chromium|msedge|brave|chrome` (headless by default; `OW_HEADLESS=0` shows
  windows). CI covers Chrome through Playwright Chromium. Branded Google Chrome (`chrome`) ignores
  `--load-extension`, so the fixtures load the extension through CDP there. The E2E profile disables browser close-confirmation prompts; restart
  scenarios relaunch the same profile with `--restore-last-session`. Multi-device scenarios start
  a second profile (`newDevice` fixture) and sync through the fake Drive served by
  `e2e/support/server.mjs` (`/drive-api/<namespace>`, shared with unit tests).
- CI (GitHub Actions): lint, typecheck, unit/integration/component with coverage, build, E2E on
  Chromium and Edge, and a gitleaks scan of the whole history (exceptions in `.gitleaks.toml`).
  Third-party actions are pinned by commit and updated by Dependabot.
- The `Companion` workflow tests the Windows app on every change and weekly, with real windows on Edge
  and Chromium. Its test build has `nativeMessaging` granted, because automation cannot answer the
  browser's permission question.
- Releases: one build per tag. `scripts/release-zip.mjs` zips it for GitHub; `scripts/release-store.mjs`
  derives the Chrome Web Store package from it (no manifest `key`, forbidden files rejected) and
  `scripts/submit-store.mjs` submits it through the store API v2 with a service account.
- `site/` is the static public site (home page and privacy policy), published by GitHub Pages. Update
  the policy whenever stored or transmitted data changes.
