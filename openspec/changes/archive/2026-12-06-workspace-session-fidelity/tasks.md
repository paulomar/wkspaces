# Tasks

## 1. Data model and migration

- [x] 1.1 Extend domain types with pinned/groupId/groups and GroupColor; add `normalizeSession`, editor ops (remove/move tab with invariants) and update existing ops; verify unit tests
- [x] 1.2 Implement schema v2 and migration 1 -> 2; verify migration unit test and a repository test starting from v1 data
- [x] 1.3 Implement `matchTabs`, `matchGroups` and URL similarity in the domain; verify unit + fast-check property tests

## 2. Browser ports and fake browser

- [x] 2.1 Extend ports (tabs.group, tabGroups query/update, windows.remove, contextMenus, focus/group/storage/startup events) and the chrome adapter; add `tabGroups` and `contextMenus` permissions; verify typecheck and build
- [x] 2.2 Extend FakeBrowser with groups (contiguity, removal when empty), context menus, focus events and startup simulation; verify fake-browser tests

## 3. Capture and restore with pins and groups

- [x] 3.1 Capture pinned state and groups with stable group IDs; schedule capture on pin/group events; verify integration tests
- [x] 3.2 Restore pinned tabs and groups on open, mapping tabs with `matchTabs`; verify integration tests
- [x] 3.3 Implement close & save command; verify integration tests including a cancelled close

## 4. Session restore

- [x] 4.1 Maintain launcher `#ws=` markers on binding changes (preserving other hash params); verify integration tests
- [x] 4.2 Implement SessionRestorer: rebind by marker (startup + launcher tab created/updated), clear unknown markers, heuristic rebinding on startup window; verify integration tests for every session-restore scenario

## 5. Move tab and context menu

- [x] 5.1 Implement `tab.moveToWorkspace` command (open target, closed target, non-syncable); verify integration tests
- [x] 5.2 Implement ContextMenuManager (rebuild on change, hide focused window's workspace, click handling); verify integration tests

## 6. Launcher UI

- [x] 6.1 Add editor commands (`workspace.tabs.get/remove/move`, `tab.openHere`) with open-workspace guard; verify integration tests
- [x] 6.2 Add `Edit tabs` detail view and `Close workspace` menu item, en + pt-BR strings; verify component tests

## 7. End-to-end and docs

- [x] 7.1 E2E: pin+group round trip, restart with session restore rebinding, move tab (open/closed), editor flow, close & save; verify green headless on Chromium, Edge and Brave
- [x] 7.2 Update docs/PRODUCT.md (features, decisions) and docs/ARCHITECTURE.md (schema v2, SessionRestorer, ContextMenuManager); verify against code

## 8. Integration and release

- [x] 8.1 Run the full local gate (`pnpm check`) and the E2E matrix; verify all green
- [x] 8.2 Archive the change on the branch, open PR, wait for green CI, squash-merge, tag `v0.2.0`, delete branch; verify tag on origin and specs promoted
