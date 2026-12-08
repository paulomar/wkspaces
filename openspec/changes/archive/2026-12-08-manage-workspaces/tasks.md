## 1. Domain and background

- [x] 1.1 `orderedWorkspaces(map, mode)` with Intl.Collator (base sensitivity, numeric) and id tiebreak; unit + property tests
- [x] 1.2 Device setting `workspaceSort` (default `manual`, schema migration-safe default); `settings.update` accepts it
- [x] 1.3 `buildView` and `ContextMenuManager` use `orderedWorkspaces` with the device setting
- [x] 1.4 Command `workspace.move { id, beforeId }`
- [x] 1.5 `SnapshotReason` `'delete'` and command `workspace.deleteMany { ids }` (backup first, then delete under the mutex)
- [x] 1.6 Integration tests: move, deleteMany (backup, unbind, tombstones, restore), sort setting in view and context menu

## 2. UI

- [x] 2.1 Launcher header `[Manage] [Import] [New]`; Manage toggles `ManageWorkspaces.svelte`
- [x] 2.2 Manage rows: drag handle (HTML5 DnD), up/down buttons, Alt+Up/Alt+Down, inline rename, color, checkbox; sort selector (Manual / Name A-Z / Name Z-A) disabling reorder when sorted, with hint
- [x] 2.3 Bulk delete with inline "Delete N workspaces?" confirmation; Done
- [x] 2.4 Backups list label for reason `delete`; locale strings en + pt-BR
- [x] 2.5 Component tests for the manage view

## 3. E2E and docs

- [x] 3.1 E2E: reorder with buttons, sorted mode with a new workspace, bulk delete + restore; sync E2E for a manual reorder across two devices
- [x] 3.2 Update README, docs/PRODUCT.md, docs/ARCHITECTURE.md, CHANGELOG.md (1.2.0), package.json version 1.2.0

## 4. Release

- [x] 4.1 `pnpm check`, coverage gate, E2E on Chromium and Edge locally; archive the change on the branch, PR, green CI, squash-merge, tag `v1.2.0`, delete the branch
