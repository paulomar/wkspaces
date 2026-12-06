# Proposal

## Why

The POC (docs/POC, v0.5.0) validated the UX of OpenWorkspaces: Edge-style window-isolated
workspaces, a left-pinned launcher tab with a top-left modal card, and a toolbar popup.
It has no build, types or tests, it loses writes through concurrent read-modify-write on storage,
it injects user text into `innerHTML`, and its data model (timestamp IDs, `windowId` keys, no
schema version) cannot support restarts or sync. A professional foundation is needed before
any further feature (session fidelity, Edge import, cloud sync) can be built safely.

This is the first change of the v1 roadmap. No other change must be merged before it.

## What Changes

- Create the project from scratch: git repository, pnpm workspace, TypeScript strict, WXT (MV3
  build per browser), Svelte 5 UI, ESLint + Prettier, MIT license, README.
- Establish the test pyramid: Vitest unit/integration tests with a fake browser API, coverage
  gates (>= 85% on domain/storage), and Playwright E2E tests that load the real extension.
- Add GitHub Actions CI (lint, typecheck, unit, build, E2E on Chromium).
- Introduce a versioned, sync-ready local data model (UUIDs, stable tab IDs, timestamps,
  schema version with migrations) and a single-writer workspace store in the service worker.
- Re-implement the POC feature set with fixes: create/rename/recolor/delete/filter workspaces,
  open-or-focus a workspace in its own window, automatic tab capture of bound windows,
  `Current`/`Open` indicators, left-pinned launcher tab (toggleable) and toolbar popup with
  `Alt+W` shortcut, dismissal back to the previous tab.
- Localize the UI in English (default) and Portuguese (Brazil).
- Create the minimal docs `docs/PRODUCT.md` and `docs/ARCHITECTURE.md` (the POC docs remain
  under `docs/POC` as history).

## Capabilities

### New Capabilities
- `workspace-management`: workspace lifecycle - create, rename, recolor, delete, list and filter.
- `window-binding`: one workspace per browser window - open/focus, binding, automatic capture
  of the window's tabs, unbinding when the window closes.
- `workspace-launcher`: the user-facing entry points - left-pinned launcher tab, toolbar popup,
  keyboard shortcut, status indicators, dismissal behavior, localization.
- `local-persistence`: durable local storage of workspaces - schema versioning, migrations,
  no lost updates under concurrent events.

### Modified Capabilities
<!-- None: no specs exist yet. -->

## Out of Scope

- Pinned-tab/tab-group fidelity, rebinding after browser restart, move-tab context menu,
  closed-workspace tab editing, close & save (change `workspace-session-fidelity`).
- Import from Edge / open windows (change `import-open-windows`).
- Sync engine, snapshots, JSON export/import (change `sync-engine-core`).
- Google Drive (change `google-drive-sync`), store publishing, Firefox.

## Impact

- New repository content: `package.json`, `wxt.config.ts`, `src/**`, `tests/**`, `e2e/**`,
  `.github/workflows/ci.yml`, `LICENSE`, `README.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`.
- Browser permissions: `tabs`, `storage`, `alarms` (no host permissions).
- Dependencies: wxt, svelte, vitest, fast-check, @playwright/test, eslint, prettier.
