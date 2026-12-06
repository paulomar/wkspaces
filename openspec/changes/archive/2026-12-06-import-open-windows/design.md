# Design

## Context

v0.2.0 (docs/ARCHITECTURE.md): `WindowBinder.createFromWindow` captures tabs, pins and groups
into a new bound workspace; `bindExisting` binds a window to an existing workspace and the next
capture replaces its saved session; `closeAndSave` captures then closes. Edge opens a workspace
as a regular window of the same profile, so extensions see it through `windows.onCreated` and
`tabs.*` events, but cannot read its Edge workspace name. Motivation: see proposal.md - Why.

## Goals / Non-Goals

**Goals:** import many windows quickly and selectively; a guided flow for Edge workspaces (open
one, import it, repeat); no duplicates on re-import; reuse binder operations.

**Non-Goals:** access to Edge data; background/automatic import; schema changes.

## Decisions

### D1. Import page as an extension tab
`import.html` (WXT unlisted page) hosts `ImportWindows.svelte`. A tab survives focus changes,
unlike the popup, which closes as soon as Edge opens a workspace window. `import.open` focuses an
existing import tab (matched by URL) or creates one next to the caller.
*Rejected:* launcher card (closes on dismiss and lives inside one window).

### D2. ImportService in the background
New `src/background/import-service.ts`, using `WindowBinder` and `Repository`:
- `view(currentWindowId)` -> `{ watching: { until } | null, candidates[] }`; a candidate is an
  unbound normal window: `windowId`, syncable `tabCount`, first five `{ title, url }`,
  `importable`, `suggestedName`, `similar: { id, name } | null`, `isCurrentWindow`,
  `watched`, `settled`.
- `importWindow({ windowId, name, color, closeAfter })` -> verifies the window exists and is
  unbound (`window-unavailable` otherwise), `binder.createFromWindow(name, windowId, color)`, then
  `binder.closeAndSave` when requested.
- `updateFromWindow({ windowId, workspaceId, closeAfter })` -> workspace must exist and be closed
  (`workspace-open`), window unbound; `binder.bindExisting` then an immediate `binder.capture`.
New error code `window-unavailable`. Commands: `import.view.get`, `import.window`,
`import.update`, `import.watch.start`, `import.watch.stop`, `import.open`.

### D3. Watch mode state in `chrome.storage.session`
`ow.importWatch = { ownerTabId, startedAt, until, windows: { [windowId]: { firstSeen,
lastActivity, settled } } }`. While active and not expired (`until = start + 10 min`):
`windows.onCreated` (normal) adds the window; tab created/updated/removed/moved/attached events in
a watched window bump `lastActivity` and (re)schedule a 1.5 s "settle" debounce that sets
`settled: true`. `settled` is also true at read time when `now - lastActivity >= 1.5 s` or
`now - firstSeen >= 20 s`, so a service-worker restart cannot leave a window stuck. Writes to
session storage drive UI refresh (the UI API subscribes to `ow.importWatch` session changes too).
Watching stops on `import.watch.stop`, when `ownerTabId` is removed, or lazily after `until`.
*Rejected:* in-memory state (MV3 worker may stop); runtime ports (do not survive worker restarts).

### D4. Name suggestion (pure, `src/domain/import.ts`)
`siteName(url)`: host without `www.`; label before the public suffix (handles two-letter ccTLD
second levels like `co.uk`, `com.br`), capitalized; IPs and single-label hosts as is; non-http(s)
ignored. `suggestName(urls, taken)`: most frequent site name (ties -> first occurrence), else
"Imported workspace"; unique by appending " 2", " 3"... case-insensitively against existing
workspace names and earlier candidates.

### D5. Similar workspace
Among closed workspaces, the best `urlSimilarity >= 0.8` (same function as session restore) is
offered as `similar`. The UI shows "Looks like <name>" with an "Update <name>" action next to
"Import as new".

### D6. UI
Sections: guidance + Start/Stop watching (Edge-specific copy when `navigator.userAgent` contains
`Edg/`); "New windows" (watched, with a loading state until settled); "Open windows" (other
candidates). Each candidate: checkbox, editable name, color swatch picker (preset colors),
tab preview, "close after import" (disabled for the importer's own window), similar hint.
"Import selected" runs imports sequentially and reports per-candidate errors. Entry points:
launcher header "Import" button, settings page button.

## Test strategy
- **Unit:** `siteName`/`suggestName` (incl. ccTLDs, IPs, ties, uniqueness; fast-check: result
  never collides with taken names).
- **Integration (fake browser):** candidates (bound excluded, non-importable), import (pins and
  groups kept, binding, close after), update-similar, stale window errors, watch lifecycle
  (only new windows, settle debounce, 20 s cap, owner tab removal, expiry), `import.open` reuse.
- **Component:** ImportWindows (selection, rename, close-after disabled for own window, watch
  states, Edge copy, per-candidate error), launcher Import button.
- **E2E (Chromium, Edge, Brave):** open windows import (two windows, one closed after import);
  guided capture: start watching, open a new window with several tabs, import it; re-import
  updating a similar workspace.

## Risks / Trade-offs
- [Edge restores workspace tabs lazily] -> URLs are still present (`url`/`pendingUrl`); settle
  timing tolerates slow loads (20 s cap).
- [The launcher tab gets saved into Edge's own workspace] -> documented; users can disable the
  launcher tab during migration.
- [Similarity false positive] -> only a suggestion; the user chooses.

## Migration Plan
None (no schema change).
