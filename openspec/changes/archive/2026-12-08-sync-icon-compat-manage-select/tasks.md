# Tasks

## 1. Icons survive older devices

- [x] 1.1 Create branch `fix/sync-icon-compat-manage-select`
- [x] 1.2 `normalizeIcon` keeps `app`; `setWorkspaceIcon` stores `app` when resetting a set icon and is a no-op when the workspace has no icon
- [x] 1.3 Add `mergeIcon` (absent side never wins; both present -> `pick3` with base) and use it in `mergeWorkspace`
- [x] 1.4 `fromSyncDoc` keeps raw string icons up to 64 characters
- [x] 1.5 Unit tests: `normalizeIcon('app')`, reset/no-op, `mergeIcon` table, old-client simulation (remote = base without icons keeps local icons), unknown icon round trip

## 2. Writer stamp and older-device warning

- [x] 2.1 `SyncDoc.writer?`; engine stamps written documents with the extension version (injected dep) and time; `sameDoc` ignores `writer`
- [x] 2.2 Engine state `olderWriterSeenAt`: set when an unstamped remote document has a revision other than the stored one, cleared by a stamped one; `SyncStatus.olderDeviceSeenAt`
- [x] 2.3 `SyncSettings.svelte` warning (`sync-older-device`) with time and advice; en + pt-BR strings
- [x] 2.4 Integration tests (memory provider): stamp written, warning set / cleared / not set after own write, field scenario (icons kept and rewritten); component test for the warning

## 3. Select mode in Manage

- [x] 3.1 `ManageWorkspaces.svelte`: "Select" action; checkboxes, "Delete (N)" and "Cancel" only in select mode; Cancel, Done and a successful delete clear the selection; Escape leaves select mode first
- [x] 3.2 en + pt-BR strings (Select, Cancel selection)
- [x] 3.3 Component tests: hidden by default, Select shows checkboxes and Delete (0), Cancel clears, Escape order; update existing bulk delete tests

## 4. End-to-end

- [x] 4.1 Update `manage.spec.ts` bulk delete and `tab-icon.spec.ts` deletion to use Select
- [x] 4.2 Sync E2E: simulated older device rewrites the Drive document without icons; icons stay and the settings page shows the warning
- [x] 4.3 Run the full E2E suite headless on Chromium and Edge

## 5. Docs and release

- [x] 5.1 Update docs/PRODUCT.md (decision + feature table), docs/ARCHITECTURE.md (icon merge rule, writer stamp) and README (Select in Manage, older-device warning)
- [x] 5.2 CHANGELOG 1.4.1 and bump package.json to 1.4.1
- [x] 5.3 Lint, typecheck, unit/integration/component tests with coverage gates
- [x] 5.4 Archive the change on the branch, push, open PR, wait for green CI, squash-merge, tag `v1.4.1`, delete the branch, check the release zip
