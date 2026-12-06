# Tasks

## 1. Google building blocks

- [x] 1.1 Add `identity` and `alarms` ports (chrome adapter + fake browser) and manifest permissions; verify typecheck and build
- [x] 1.2 Implement OAuth URL building and redirect parsing, token source with silent renewal; verify unit tests
- [x] 1.3 Implement the fake Drive (shared .mjs) and DriveClient + GoogleDriveProvider; verify unit tests

## 2. Engine and controller

- [x] 2.1 Add deferred apply to SyncEngine (`defer`, pending, `applyPending`); verify integration tests
- [x] 2.2 Implement SyncController (config, status, connect/wizard, sync now, disconnect, reauthorize, scheduling) and wire it; verify integration tests

## 3. UI

- [x] 3.1 Add sync commands and the settings Sync section (states, wizard, toggle), en + pt-BR; verify component tests
- [x] 3.2 Add "Update available" + Apply in the launcher; verify component tests

## 4. End-to-end and docs

- [x] 4.1 Serve the fake Drive from the E2E server; E2E: two devices connect and converge, wizard, confirm-before-apply; verify green headless on Chromium, Edge and Brave
- [x] 4.2 Write docs/SETUP.md (Google Cloud setup); update PRODUCT.md and ARCHITECTURE.md (latency analysis); verify against code

## 5. Integration and release

- [x] 5.1 Run the full local gate (`pnpm check`) and the E2E matrix; verify all green
- [x] 5.2 Archive the change on the branch, open PR, wait for green CI, squash-merge, tag `v0.5.0`, delete branch; verify tag on origin and specs promoted
