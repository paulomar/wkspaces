# Design

## Context

v0.1.0 architecture (docs/ARCHITECTURE.md): single-writer `Repository`, `WindowBinder` with a
session map of live tab id -> stable saved tab id, `LauncherTabManager` keeping a pinned
launcher tab per window, typed command router. Motivation: see proposal.md - Why.

Constraints discovered:
- `chrome.storage.session` is cleared on browser restart, so the tab-id map is lost exactly
  when rebinding is needed.
- Chromium keeps pinned tabs before unpinned tabs and requires group members to be contiguous.
- Extensions cannot customize the context menu at show time in Chromium (no `onShown`).
- Browsers show their own close confirmations (Edge: pinned tabs; Brave: multiple tabs), so
  `windows.remove` may not close the window.

## Goals / Non-Goals

**Goals:** faithful pin/group round-trip; deterministic rebinding after restart; stable tab IDs
through restarts (important for the upcoming per-tab merge); small, testable additions.

**Non-Goals:** per-tab history/scroll restore, lazy tab loading, editing open workspaces from
the editor.

## Decisions

### D1. Schema v2 data model
```
SavedTab   = { id, url, title, pinned: boolean, groupId: string | null }
SavedGroup = { id, title, color: GroupColor, collapsed: boolean }
Workspace  = { ...v1, groups: SavedGroup[] }
GroupColor = grey|blue|red|yellow|green|pink|purple|cyan|orange
```
Migration 1 -> 2 adds `pinned: false`, `groupId: null`, `groups: []`. Saved tab order always
satisfies browser invariants (pinned first, group members contiguous); `normalizeSession` enforces
it after any edit. *Rejected:* storing groups as nested tab arrays (harder to merge per tab).

### D2. Capture and restore
Capture reads `tabs.query` (pinned, groupId) and `tabGroups.query`. A second session map
`ow.groupIdMap` keeps stable saved group IDs. Restore: `windows.create(urls)`, map live tabs to
saved tabs, pin saved-pinned tabs, then `tabs.group` + `tabGroups.update` per saved group.
Group events (`tabGroups.onCreated/onUpdated/onRemoved/onMoved`) and tab `pinned`/`groupId`
changes schedule a capture.

### D3. Tab correspondence by URL (`matchTabs`)
Pure function pairing live tabs with saved tabs: in order, prefer the next unused saved tab
with the same URL (keeps order on duplicates), then any unused same-URL tab; unmatched live tabs
get new IDs. Groups are mapped by majority of mapped member tabs (`matchGroups`). Used by open,
rebind and capture after a map loss. Property-tested.
*Rejected:* index-based mapping (breaks when restore order differs or a tab failed to load).

### D4. Rebinding after restart
- **Marker:** the launcher tab URL carries `#ws=<workspaceId>` for bound windows
  (fragment-only change: no reload). Markers are refreshed whenever bindings change. The browser
  restores the URL with the window, so on startup and when a launcher tab appears
  (`tabs.onCreated`/`onUpdated` - also covers "reopen closed window") the `SessionRestorer` binds
  the window to an existing, unbound workspace, mapping tabs with `matchTabs`. Unknown markers are
  cleared. Only the `ws` parameter is interpreted; other hash parameters are preserved.
- **Heuristic fallback:** on `runtime.onStartup` (and for windows created during the following
  60 s, debounced 2 s) unbound windows are matched against unbound workspaces by URL multiset
  similarity `|A n B| / max(|A|,|B|) >= 0.8`, binding only a unique best match. Not run on regular
  service-worker wake-ups, to avoid binding an ordinary window that happens to match.
*Rejected:* `chrome.sessions` (no stable window identity); heuristic only (ambiguous).

### D5. Context menu
`ContextMenuManager` creates `Move tab to workspace` (contexts `page`) with one child per
workspace; it rebuilds (debounced 100 ms) on local storage changes and toggles child visibility
on `windows.onFocusChanged` to hide the focused window's workspace. Clicks call the same
`tab.moveToWorkspace` command used by tests. Parent hidden when there is no target.

### D6. Tab editor
Launcher row menu gains `Edit tabs` (all) and `Close workspace` (open/current only). The editor is
a detail view inside the launcher card (back button). Commands: `workspace.tabs.get`,
`workspace.tabs.remove`, `workspace.tabs.move` (`up|down`), `tab.openHere`, `workspace.close`.
Edits are rejected with `workspace-open` when the workspace is bound to a live window. Reorder
swaps adjacent tabs only when both share pinned state and group (keeps D1 invariants; the button
is disabled otherwise).

### D7. Close & save
`workspace.close` flushes a capture inside the tab mutex, then calls `windows.remove`. The binding
is removed by the existing `windows.onRemoved` handler, so if the user cancels a browser close
confirmation the window stays bound and consistent.

### D8. Test strategy
- **Unit:** migration v1->v2, `normalizeSession`, `matchTabs`/`matchGroups` (fast-check: every live
  tab matched at most once, same-URL pairs preserved in order), similarity, editor ops.
- **Integration (fake browser extended with groups, context menus, focus):** pin/group capture and
  restore, marker lifecycle, rebind by marker and by heuristic incl. ambiguity, move tab to
  open/closed/non-syncable, close & save incl. cancelled close, editor commands and guards.
- **Component:** editor view (read-only vs editable, remove/move/open-here), new menu items.
- **E2E (Chromium, Edge, Brave):** pin+group round trip through close/reopen; rebind after a real
  browser restart with session restore (relaunch of the same profile); move tab command against
  open and closed targets; editor flow; close & save.

## Risks / Trade-offs

- [Session restore disabled by the user] -> windows are not restored at all; nothing to rebind
  (Edge behaves the same). Workspaces remain closed and reopen normally.
- [Heuristic false positive at startup] -> 80% threshold, unique-best rule, startup-only window.
- [Group colors differ across browsers] -> the color enum is the common Chromium set.
- [`windows.remove` blocked by browser prompt] -> D7 keeps binding until the window really closes.
- [Hash rewrite of the launcher page while open] -> fragment-only navigation; the page ignores it.

## Migration Plan

Automatic schema migration 1 -> 2 at startup (D1). Rollback to v0.1.0 is not supported once
migrated (v0.1.0 sees schema 2 and becomes read-only, by design).
