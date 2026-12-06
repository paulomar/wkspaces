# Proposal

## Why

v0.1.0 saves only URL and title per tab and loses every window binding when the browser restarts,
because window IDs change. Users then see their restored workspace windows as unrelated windows,
and pinned tabs and tab groups are flattened. Edge Workspaces preserves all of this. Without it,
OpenWorkspaces cannot replace Edge in daily use, and sync would propagate a degraded session.

Requires `bootstrap-extension-foundation` (merged, v0.1.0).

## What Changes

- Persist and restore **pinned tabs** and **tab groups** (title, color, collapsed state, membership).
- **Rebind after browser restart**: restored windows are re-associated with their workspaces,
  keeping stable tab IDs.
- **Move tab to workspace**: page context-menu entry listing the other workspaces.
- **Edit tabs of a workspace**: inspect saved tabs; for closed workspaces remove, reorder or open
  single tabs.
- **Close & save**: close a workspace window while guaranteeing its tabs are saved.
- Storage schema v2 with an automatic v1 -> v2 migration.

## Capabilities

### New Capabilities
- `session-restore`: rebinding workspaces to windows after a browser restart.
- `tab-transfer`: moving a page's tab into another workspace.
- `workspace-tab-editing`: inspecting and editing a workspace's saved tabs from the launcher.

### Modified Capabilities
- `window-binding`: capture and restore now include pinned state and tab groups; adds close & save.
- `local-persistence`: schema version 2 with migration from version 1.

## Out of Scope

- Import from open windows / Edge (change `import-open-windows`).
- Sync, snapshots, export/import (change `sync-engine-core`).
- Restoring scroll position, form data, history per tab, or lazy (discarded) tab loading.
- Drag-and-drop reordering of workspaces in the launcher.

## Impact

- Permissions: adds `tabGroups` and `contextMenus`.
- Code: `src/domain` (tab/group model), `src/storage` (schema v2 + migration), `src/background`
  (binder capture/restore, new SessionRestorer, ContextMenuManager), `src/ui` (tab editor, menu
  items), locales, tests and docs.
