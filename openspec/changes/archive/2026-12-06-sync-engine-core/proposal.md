# Proposal

## Why

Workspaces must follow the user across browsers and machines. Before plugging in Google Drive,
the product needs a provider-independent sync core that never loses work: concurrent edits on two
devices must merge per tab, deletions must not resurrect, and every destructive operation must be
recoverable. The same core powers JSON export/import (portability, no lock-in) and local backups.

Requires `import-open-windows` (merged, v0.3.0).

## What Changes

- **Sync document** (format 1): workspaces plus tombstones for deleted workspaces and removed
  tabs, independent of any provider.
- **Three-way merge per tab** against the last synced base: field-level merge for workspaces,
  tabs and groups, order merge, edit-wins-over-remove for tabs, delete-wins for workspaces,
  30-day tombstone expiry. Pure and property-tested.
- **Sync engine** with a provider port (read/write with optimistic revisions, conflict retry),
  first-connect modes (merge, replace local, upload local), debounced sync after local changes.
  Inactive until a provider is connected (Google Drive arrives in `google-drive-sync`).
- **Live apply**: incoming changes to an open workspace are applied to its window (open, close,
  navigate, reorder, pin and group tabs) without losing the window binding.
- **Backups (snapshots)**: automatic before applying sync/import/restore changes, manual on demand,
  restore from the settings page.
- **JSON export/import** from the settings page: export all workspaces; import merging with or
  replacing local workspaces.

## Capabilities

### New Capabilities
- `sync-engine`: sync document, three-way merge, tombstones, engine and first-connect modes.
- `backups`: automatic and manual snapshots, restore.
- `data-portability`: JSON export and import.

### Modified Capabilities
- `window-binding`: applying workspace changes to an open window.

## Out of Scope

- Google Drive provider, OAuth, first-connect wizard UI, sync status UI, "ask before applying"
  (banner) mode and latency tuning (change `google-drive-sync`).
- Encryption (not in v1).
- Syncing settings or open state (per device by design).

## Impact

- Code: `src/domain/sync` (document, merge), `src/background` (SyncEngine, StateApplier,
  SnapshotStore, binder `applySession`), ports (`tabs.ungroup`), settings UI (backups,
  export/import), locales.
- Storage: new local keys `ow.sync` (engine state) and `ow.snapshots`; no schema migration
  (absent keys mean defaults).
- Tests at every level; docs.
