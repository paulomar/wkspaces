# Tasks

## 1. Repository and toolchain

- [ ] 1.1 Initialize git (`main`), `.gitignore`, `.gitattributes`, MIT `LICENSE`, `README.md`; set `origin` to the private GitHub repo; commit the bootstrap (openspec, docs/POC, agent tooling) to `main` and push; verify `git ls-remote origin` shows `main`
- [ ] 1.2 Create branch `feat/bootstrap-extension-foundation`; scaffold pnpm + WXT + Svelte 5 + TypeScript strict project with entrypoints (background, popup, launcher, options); verify `pnpm build` emits `.output/chrome-mv3/manifest.json`
- [ ] 1.3 Configure ESLint (typescript-eslint, eslint-plugin-svelte), Prettier, `svelte-check`; verify `pnpm lint` and `pnpm typecheck` pass
- [ ] 1.4 Configure Vitest (unit, jsdom component project, coverage-v8 with 85% gate on domain/storage/background) and Playwright (extension fixture, `OW_BROWSER` selection); verify `pnpm test` and `pnpm e2e` run a smoke test each
- [ ] 1.5 Generate the fixed manifest `key` (public key only committed); verify the extension ID printed by the E2E fixture is identical across two runs

## 2. Domain and persistence

- [ ] 2.1 Implement domain types and pure operations (create, rename, recolor, delete, reorder sortKey, replace tabs), name/color validation and syncable-URL filter; verify unit tests including XSS-agnostic plain data
- [ ] 2.2 Implement ports (StoragePort, TabsPort, WindowsPort) with chrome adapters and in-memory fakes; verify fake behavior with unit tests
- [ ] 2.3 Implement storage schema v1, repository, migrations runner, future-version read-only guard and the mutation mutex; verify unit + fast-check property test for no lost updates and migration tests

## 3. Background services

- [ ] 3.1 Implement CommandRouter with typed message contracts for all workspace and settings commands; verify integration tests per command
- [ ] 3.2 Implement WindowBinder (open/focus, in-flight guard, binding, stable tab-ID mapping, debounced capture, unbind on close, stale-binding purge); verify integration tests against the fake browser for every window-binding scenario
- [ ] 3.3 Implement LauncherTabManager (ensure single pinned tab, duplicate removal, normal windows only, setting toggle, previous-tab tracking); verify integration tests for every launcher-tab scenario

## 4. User interface and localization

- [ ] 4.1 Add `_locales/en` and `_locales/pt_BR` messages and typed `t()` helper; verify unit test asserting identical key sets
- [ ] 4.2 Build the shared Launcher component (list, filter, empty state, Current/Open pills, overflow menu with rename/color/delete-confirm, keyboard navigation) plus launcher-tab and popup shells with dismissal; verify component tests incl. XSS rendering
- [ ] 4.3 Build the settings page with the launcher-tab toggle; verify component test
- [ ] 4.4 Write E2E tests: create from window, open/focus, capture navigation and empty list, close/reopen restores tabs, rename/recolor/delete, launcher tab invariants, dismissal to previous tab, shortcut-equivalent popup page, toggle; verify `pnpm e2e` green on Chromium and locally on Edge and Brave (record Chrome stable result)

## 5. Documentation and CI

- [ ] 5.1 Write `docs/PRODUCT.md` (vision, principles, feature set, decisions log) and `docs/ARCHITECTURE.md` (layers, data model, message flow, test strategy); verify they match the implemented code
- [ ] 5.2 Add GitHub Actions CI (install, lint, typecheck, unit+coverage, build, E2E Chromium with xvfb); verify the workflow passes on the PR

## 6. Integration and release

- [ ] 6.1 Run full local gate (lint, typecheck, test, build, e2e) and load the unpacked build manually-equivalent in Edge via E2E; verify all green
- [ ] 6.2 Open PR, wait for green CI, squash-merge to `main`, tag `v0.1.0`, delete branch, archive the change with `openspec archive`; verify tag exists on origin and `openspec/specs/` contains the four capabilities
