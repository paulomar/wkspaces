# Design

## Context

- Workspaces carry a fractional `sortKey`. `sortedWorkspaces` orders by it, and
  `moveWorkspace(map, id, beforeId, now)` already assigns a key between neighbors.
- The order syncs through the 3-way merge like any field (last writer wins per workspace).
- Per-device settings live in `DeviceState.settings`.
- Rename, recolor and delete exist as single-workspace commands used by each row's menu.

## Decisions

### D1 - Manual order syncs; sort mode is per device
- **Manual order:** `workspace.move { id, beforeId }` calls `moveWorkspace`. Only the moved
  workspace changes, so concurrent moves on two devices merge without conflicts. In the worst
  case two workspaces share a neighbor slot, and the id tiebreak keeps the result deterministic.
- **Sort mode:** `workspaceSort` lives in device settings and never changes sort keys.
  - Sorting is a view over the data: switching back to Manual restores the manual order.
  - Two devices can use different modes without fighting over sort keys.
- Rejected: rewriting every sortKey when "sort" is chosen. It would sync a bulk change and lose
  the manual order.
- Rejected: a synced sort mode. Settings are per device by an earlier decision.

### D2 - One ordering function for all lists
`orderedWorkspaces(map, mode)` (domain):
- `manual` → `sortedWorkspaces`.
- Name modes use `Intl.Collator(undefined, { sensitivity: 'base', numeric: true })`, with the id
  as a tiebreak.

`buildView` and `ContextMenuManager` use it with the device setting, so the popup, the launcher
tab and the context menu always agree.

### D3 - Manage view inside the launcher
- `Launcher.svelte` toggles between the list and `ManageWorkspaces.svelte`. Both views share the
  same `view.get` data and storage-change refresh.
- **Reorder:**
  - Native HTML5 drag and drop on a handle; the drop target computes `beforeId`.
  - Up/down buttons and Alt+Up/Alt+Down call the same command.
  - Optimistic local reorder, then the background result wins on refresh.
- **Inline editing:** rename (Enter commits, Esc cancels) and the color swatch reuse the
  existing commands and components.
- Rejected: a separate manage page. The user asked for a button next to Import/New, and
  reusing the launcher keeps it in the popup too.

### D4 - Bulk delete
- `workspace.deleteMany { ids }`:
  1. Takes one automatic backup with reason `'delete'`, retained like other automatic backups.
  2. Deletes each id through `binder.delete`, which unbinds open windows and records tombstones.
- The deletes run under the repository mutex so sync sees a single change.
- **Confirmation:** the UI asks "Delete N workspaces?" inline in the manage view.

## Risks / Trade-offs

- HTML5 drag and drop is mouse-only. Keyboard users get the up/down buttons and Alt+arrows.
- In the narrow popup the manage rows are dense. The row shows the handle, color, name,
  up/down and the checkbox; the tab count is hidden in manage mode.

## Test strategy

- **Unit:**
  - `orderedWorkspaces` covers the three modes with locale/numeric cases.
  - Property test: manual mode equals `sortedWorkspaces`; name modes are a permutation of the
    input and are sorted.
- **Integration:**
  - `workspace.move` (to the end, before another, invalid ids).
  - `workspace.deleteMany`: backup created with reason delete, open windows unbound, tombstones
    recorded, restore brings them back.
  - The `settings.update` sort mode reorders `view.get` and the context menu entries.
- **Component (ManageWorkspaces):**
  - Up/down and Alt+arrows send `workspace.move` with the correct `beforeId`.
  - A drop computes `beforeId`.
  - Sorted mode disables the reorder controls.
  - Selection, confirm and cancel for bulk delete.
  - Done returns to the list.
- **E2E:**
  - Reorder with buttons and see it in the launcher tab of another window.
  - Name A-Z keeps a newly created workspace sorted.
  - Bulk delete, then restore from Backups.
  - Sync E2E: a manual reorder on device A shows on device B.
