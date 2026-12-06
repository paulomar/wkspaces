# Tasks

## 1. Domain

- [x] 1.1 Implement `siteName` and `suggestName` in `src/domain/import.ts`; verify unit + fast-check tests

## 2. Background

- [x] 2.1 Add `window-unavailable` error, optional color in `createFromWindow`, ImportService candidates/import/update; verify integration tests
- [x] 2.2 Implement watch mode (session state, settle debounce, 20 s cap, owner tab, expiry) and wire events; verify integration tests
- [x] 2.3 Add commands (`import.view.get`, `import.window`, `import.update`, `import.watch.start/stop`, `import.open`); verify integration tests

## 3. UI

- [x] 3.1 Add `import` entrypoint and `ImportWindows.svelte` (sections, selection, names, colors, close-after, similar, watch, Edge copy), en + pt-BR strings; verify component tests
- [x] 3.2 Add Import entry points in the launcher and settings; UI API subscribes to import watch changes; verify component tests

## 4. End-to-end and docs

- [x] 4.1 E2E: open-windows import (incl. close after), guided capture, update similar; verify green headless on Chromium, Edge and Brave
- [x] 4.2 Update docs/PRODUCT.md and docs/ARCHITECTURE.md; verify against code

## 5. Integration and release

- [x] 5.1 Run the full local gate (`pnpm check`) and the E2E matrix; verify all green
- [x] 5.2 Archive the change on the branch, open PR, wait for green CI, squash-merge, tag `v0.3.0`, delete branch; verify tag on origin and specs promoted
