## 1. Background

- [x] 1.1 `workspace.create` takes `placement: 'adopt' | 'new-window'`; `WindowBinder.createFromWindow` honors it (bound window always gets a new window)
- [x] 1.2 `LauncherView.importableTabCount` (syncable tabs of the unbound launcher window)
- [x] 1.3 Move "open or reuse the import tab" into `import.open` without `ImportService`; delete `ImportService`, its wiring in `app.ts`, the other `import.*` commands and `ImportView` types
- [x] 1.4 Integration tests: create modes (empty, with tabs, bound, new-window), importableTabCount, import.open reuse; remove the old import integration tests

## 2. UI

- [x] 2.1 Launcher create form: inline question "Import N tabs from this window?" with Import / No, new window / Cancel, Esc cancels, Import focused
- [x] 2.2 `ImportGuide.svelte` on `import.html` (numbered steps, works for any window, "Got it" closes the tab); delete `ImportWindows.svelte`
- [x] 2.3 Locale strings en + pt-BR (question, buttons, guide); remove unused import strings
- [x] 2.4 Component tests: launcher question flows, guide rendering; remove import-windows component tests

## 3. E2E and docs

- [x] 3.1 E2E: create with Import, create with No (new window, original untouched), Import opens the guide; replace `e2e/import.spec.ts`
- [x] 3.2 Update README (import and create sections), docs/PRODUCT.md, docs/ARCHITECTURE.md, CHANGELOG.md (1.1.0), package.json version 1.1.0

## 4. Release

- [x] 4.1 `pnpm check`, coverage gate, E2E on Chromium and Edge locally; archive the change on the branch, PR, green CI, squash-merge, tag `v1.1.0`, delete the branch
