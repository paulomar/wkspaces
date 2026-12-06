# Tasks

## 1. Sync domain

- [x] 1.1 Implement the sync document (`toSyncDoc`, `fromSyncDoc`, tombstone pruning); verify unit tests
- [x] 1.2 Implement `mergeDocs` (fields, tabs, removals, order, groups, workspace tombstones); verify unit + fast-check property tests
- [x] 1.3 Implement portable export/parse/sanitize; verify unit tests

## 2. Applying changes

- [x] 2.1 Add `tabs.ungroup` port; implement `WindowBinder.applySession` and capture pause/resume; verify integration tests
- [x] 2.2 Implement SnapshotStore and StateApplier; verify integration tests (policy, restore, open windows)

## 3. Sync engine

- [x] 3.1 Implement SyncProvider port, SyncEngine (merge cycle, conflict retry, errors, first-connect modes, debounced requests) and wire local changes; verify two-device integration tests with an in-memory provider

## 4. Settings UI

- [x] 4.1 Add commands (`snapshot.list/create/restore`, `data.export`, `data.import`) and the settings sections (backups, export/import), en + pt-BR strings; verify integration and component tests

## 5. End-to-end and docs

- [x] 5.1 E2E: export/import merge, backup and restore, restore updating an open window; verify green headless on Chromium, Edge and Brave
- [x] 5.2 Update docs/PRODUCT.md and docs/ARCHITECTURE.md; verify against code

## 6. Integration and release

- [x] 6.1 Run the full local gate (`pnpm check`) and the E2E matrix; verify all green
- [x] 6.2 Archive the change on the branch, open PR, wait for green CI, squash-merge, tag `v0.4.0`, delete branch; verify tag on origin and specs promoted
