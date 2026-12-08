# Proposal

## Why

v1.0.0 testing: the user wants to arrange the workspace list (manual order, or kept sorted
ascending/descending) and to manage workspaces from one place. Today there is no way to reorder
workspaces in the UI (the domain already supports `moveWorkspace` with fractional sort keys, and
the order already syncs), and rename/recolor/delete are reachable only one at a time through
each row's menu.

## What Changes

- **A Manage button in the launcher header:** `[Manage] [Import] [New]`, in both the toolbar
  popup and the launcher tab. It switches the list into a manage view:
  - **Reorder:**
    - Drag a row by its handle, or use the up/down buttons (keyboard: Alt+Up/Alt+Down on a
      focused row).
    - The manual order is shared across devices through sync, as today.
  - **Sort:** Manual / Name A-Z / Name Z-A.
    - Sorted modes keep the list sorted automatically, including new and renamed workspaces.
    - Sorting is case-insensitive, accent-aware and numeric ("Project 2" before "Project 10").
    - Reorder controls are disabled while a sorted mode is on.
  - **Rename and color** inline on each row.
  - **Delete:**
    - Select several workspaces with checkboxes and delete them after one confirmation.
    - An automatic backup is taken first, so a bulk delete can be undone from Settings ->
      Backups.
  - **Done** returns to the normal list.
- The chosen sort mode applies wherever workspaces are listed: launcher, popup, and the "Move to
  workspace" context menu.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `workspace-management`: reorder, keep-sorted mode, bulk delete with backup.
- `workspace-launcher`: Manage entry point and manage view.

## Impact

- **Domain:** a `compareWorkspaces(sortMode)` helper next to `sortedWorkspaces`.
- **Storage:** device `Settings` gains `workspaceSort: 'manual' | 'name-asc' | 'name-desc'`
  (default `manual`, per device like other settings).
- **Commands:**
  - New: `workspace.move { id, beforeId | null }` and
    `workspace.deleteMany { ids }`.
  - `settings.update` accepts `workspaceSort`.
- **Backups:** `SnapshotReason` gains `'delete'`.
- **UI:** a `ManageWorkspaces.svelte` view in the launcher; locale strings in en and pt-BR.
- **Docs:** README, docs/PRODUCT.md, docs/ARCHITECTURE.md.
- **Release:** v1.2.0.
- **Depends on:** `simplify-workspace-creation` (header layout; merged first).

## Out of scope

- Syncing the sort mode (it is a per-device view setting; the manual order itself syncs).
- Sorting by other keys (last used, tab count), folders or grouping of workspaces.
- Reordering tabs inside a workspace (already available in the tab editor).
