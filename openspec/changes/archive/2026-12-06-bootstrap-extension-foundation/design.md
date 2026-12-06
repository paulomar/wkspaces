# Design

## Context

Greenfield repository; the POC under `docs/POC` is reference only (see proposal.md - Why).
Constraints that shape the approach:

- Manifest V3: the background is a service worker that can be terminated at any time, so no
  correctness may depend on in-memory state surviving between events.
- Three UI surfaces (launcher tab, popup, settings page) can run at the same time and the
  service worker receives bursts of tab events; the POC lost writes because every surface
  did read-modify-write on the same storage key.
- Later changes add cloud sync with per-tab three-way merge; identifiers and change metadata
  must exist from day one to avoid a disruptive migration later.
- E2E tests must load the real unpacked extension in Chromium-based browsers.

## Goals / Non-Goals

**Goals:**
- A layered, testable codebase where browser APIs are behind narrow ports.
- A single writer for persisted state, with serialized mutations.
- A data model ready for sync (UUIDs, stable tab IDs, timestamps, schema version).
- Full feature parity with the POC launcher, with the defects fixed.
- Repeatable quality gates locally and in CI.

**Non-Goals:**
- Rebinding windows after a browser restart, tab groups and pinned tabs (next change).
- Any network access.

## Decisions

### D1. Tooling: WXT + Svelte 5 + TypeScript strict + pnpm
WXT generates a per-browser MV3 manifest, handles entrypoints (background, popup, unlisted
launcher page, options page) and dev reload. Svelte 5 compiles to small bundles and escapes
text by default (fixes the POC XSS class of bugs).
*Rejected:* plain Vite + CRXJS (less maintained, no multi-browser manifests); React (heavier
runtime for a 340px launcher); vanilla DOM (the POC showed it does not scale).
TypeScript uses the newest major supported by typescript-eslint and svelte-check at
implementation time (TS 7 is adopted only if both support it; otherwise latest 5.x/6.x).

### D2. Layered architecture with ports

```
src/
  domain/      pure types + operations (no browser API): workspace ops, validation, url filter
  storage/     schema, migrations, repository over a StoragePort, mutation queue
  background/  service-worker services: WindowBinder, LauncherTabManager, CommandRouter
  ports/       BrowserPort interfaces (tabs, windows, storage, runtime) + chrome adapters
  ui/          Svelte components shared by launcher tab, popup and settings
  shared/      message contracts, i18n helper, ids, clock
entrypoints/   WXT entrypoints wiring the layers
```
Domain and storage are covered by unit tests with in-memory fakes of the ports; background
services are tested with a fake browser that simulates windows and tabs and emits events.
*Rejected:* calling `chrome.*` directly from logic (untestable without a browser).

### D3. Single writer: all mutations go through the service worker
UI surfaces never write storage. They send typed commands (`workspace.create`, `rename`,
`recolor`, `delete`, `open`, `settings.update`, ...) via `runtime.sendMessage` and render
state by reading storage and subscribing to `storage.onChanged`. In the service worker a
promise-chain mutex serializes every mutation (commands and tab-event captures): each
mutation reads the latest state, applies a pure domain operation and writes once.
*Rejected:* per-surface writes with optimistic locking (complex, the POC's bug source);
an offscreen document as owner (unnecessary; the SW is woken by messages and events).

### D4. Storage layout (schema version 1)
`chrome.storage.local`:
- `ow.meta` -> `{ schemaVersion: 1, deviceId }`
- `ow.workspaces` -> `{ [workspaceId]: Workspace }`
  `Workspace = { id, name, color, sortKey, tabs: SavedTab[], createdAt, updatedAt }`
  `SavedTab = { id, url, title }`
- `ow.device` -> `{ bindings: { [windowId]: workspaceId }, settings: { showLauncherTab } }`

`chrome.storage.session` (ephemeral): `ow.lastActiveTab` (per window) and `ow.tabIdMap`
(live tabId -> SavedTab id) so that captures keep stable tab IDs.
IDs are `crypto.randomUUID()`. `sortKey` is a fractional-index string so that concurrent
reorders merge in the sync change without renumbering. Timestamps are epoch milliseconds
from an injectable clock. Device state is a separate key, never part of workspace content.
Migrations are an ordered list `vN -> vN+1` run inside the mutex at startup; a stored
version newer than supported switches the extension to a read-only error state.

### D5. Window binding and capture
- Open: if bound to a live window, `windows.update(focused)`. Otherwise
  `windows.create({ url: savedUrls })` (no URL when empty - avoids `chrome://newtab`, which
  breaks Edge/Brave) and bind the new window; created tabs are mapped to saved IDs by order.
  An in-flight set of workspace IDs inside the mutex prevents double windows.
- Capture: tab events (`onCreated`, `onUpdated` url/title, `onMoved`, `onAttached`,
  `onDetached`, `onRemoved`) schedule a per-window debounced capture (300 ms) that rewrites
  the tab list from `tabs.query`, reusing mapped IDs. Empty lists are saved (POC bug fixed).
  `onRemoved` with `isWindowClosing` is ignored so closing a window keeps its tabs.
- Syncable URL: scheme `http`, `https` or `file`, and not the launcher page.
- Stale bindings (window no longer exists) are purged on startup and on each state read.

### D6. Launcher tab manager
Per-window serialized `ensure(windowId)` keeps exactly one pinned launcher tab at index 0 in
normal windows: detects by `url` or `pendingUrl`, removes duplicates, re-pins/moves. Triggered
on install/startup, `windows.onCreated`, launcher tab removal and setting changes. Previous
active tab is tracked from `tabs.onActivated` into session storage. When the setting is
disabled the manager closes all launcher tabs and stops ensuring.

### D7. UI
One Svelte `Launcher` component rendered in two shells (`launcher.html` card with backdrop,
`popup.html`). Overflow menu per row: Rename, Color (12 presets + custom), Delete (inline
confirm). Keyboard: filter autofocus, ArrowUp/Down, Enter, Escape. Theming follows
`prefers-color-scheme`. Settings page (options) holds the launcher-tab toggle.
Strings come from `_locales/{en,pt_BR}/messages.json` through a typed `t()` helper; a unit
test asserts both locales define the same keys.

### D8. Stable extension ID
The manifest carries a fixed public `key` so the unpacked extension has the same ID in every
browser and machine (required later for the OAuth redirect URI). The private key is not
needed for unpacked loading and is not committed.

### D9. Test strategy
- **Unit (Vitest):** domain operations, validation, URL filter, migrations, mutex ordering,
  i18n key parity. Property tests (fast-check) for "no lost updates" and sortKey ordering.
- **Integration (Vitest + fake browser):** WindowBinder and LauncherTabManager against a
  simulated browser (windows, tabs, events), CommandRouter end to end without UI.
- **Component (Vitest + @testing-library/svelte, jsdom):** Launcher filtering, menu, rename,
  keyboard, XSS rendering.
- **E2E (Playwright):** persistent context loading `.output/chrome-mv3`; tests create,
  open/focus, capture, close/reopen, rename/recolor/delete, launcher tab invariants, dismissal,
  settings toggle. Browser chosen by `OW_BROWSER` (`chromium` default, `msedge`, `chrome`,
  `brave`). Chrome stable 137+ ignores `--load-extension`; if so, Chrome coverage uses Chrome
  for Testing / Playwright Chromium and this is documented.
- **Coverage gate:** 85% lines and branches on `src/domain`, `src/storage`,
  `src/background`.
- **CI:** GitHub Actions on ubuntu: lint, typecheck, unit + coverage, build, E2E on
  Chromium under `xvfb-run`. Edge is added to CI in a later change, when the matrix grows.

## Risks / Trade-offs

- [Service worker killed mid-debounce loses a capture] -> captures also run on
  `windows.onFocusChanged` and launcher open; event replay on wake recovers state.
- [Branded Chrome refuses `--load-extension` in automation] -> run Chrome-equivalent coverage
  on Chromium/Chrome for Testing; Edge and Brave run locally.
- [Launcher tab is restored by the browser's session restore, causing duplicates] ->
  the duplicate-removal invariant (D6).
- [`storage.onChanged` re-render storms during tab bursts] -> UI coalesces renders per frame.
- [TypeScript 7 ecosystem immaturity] -> version decision gated on tool support (D1).

## Migration Plan

Not applicable (first release). The POC stored data under different keys; it is not migrated.
