# Design

## Decisions

### D1 - Version from the manifest
`chrome.runtime.getManifest().version`, read by the settings page through
`UiApi.extensionVersion()` (the fake UI API returns a fixed version). WXT fills the manifest
version from package.json, so there is a single source. The background is not involved: the page
can read its own manifest. Rejected: a build-time constant (a second source of truth); a
background port/command (an extra round trip for static data).

### D2 - Storage used
- `snapshot.list` returns `{ snapshots, bytesInUse }` instead of a bare array.
  - `bytesInUse` comes from `storage.local.getBytesInUse('ow.snapshots')`, added to the storage
    port.
  - The FakeBrowser estimates it from the JSON length.
- The UI formats the value with `Intl.NumberFormat` (KB/MB).
- Rejected: computing the size in the UI from the list, which would duplicate payload knowledge.

### D3 - Static text for the location, limits from constants
- The note is a localized string.
- The limits are substituted from `MAX_AUTO_SNAPSHOTS` and `MAX_MANUAL_SNAPSHOTS`, so the text
  never drifts from the code.

### D4 - Accent folding for the filter
Both the query and the names are normalized with `String.prototype.normalize('NFD')`, combining
marks (`\p{M}`) are removed, and the result is lower-cased with `toLowerCase()` (locale-independent, so results do not change with the
browser language) before
`includes`. Substring matching stays as it is. Rejected: `Intl.Collator` with
`sensitivity: 'base'`, which compares whole strings and has no substring search.

## Test strategy

- **Unit:** `filterWorkspaces` with and without accents, both directions (property: folding is
  idempotent and an accented name always matches its unaccented form).
- **Integration:** `snapshot.list` returns `bytesInUse` greater than 0 after a backup.
- **Component:**
  - The settings header shows the version.
  - Backups shows the location note, the size and the limits.
- **E2E:** typing "musica" in the launcher filter lists "Música"; the settings page shows `v<package.json version>` and the backups note.
