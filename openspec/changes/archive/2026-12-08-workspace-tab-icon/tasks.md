# Tasks

## 1. Domain: icon model

- [x] 1.1 Create branch `feat/workspace-tab-icon`
- [x] 1.2 Add `Workspace.icon?: string`, the icon grammar (`app`, `badge[:C]`, `glyph[:C|:s:<symbol>]`), the symbol catalog and `normalizeIcon` in `src/domain/icons.ts`
- [x] 1.3 Add `resolveIcon(ws)` (three styles; Automatic from the accent-folded name; no badge / generic symbol fallback) and `setWorkspaceIcon(map, id, icon | null, now)` in the domain
- [x] 1.4 Unit tests: `normalizeIcon`, `resolveIcon` examples from the spec plus fast-check properties, `setWorkspaceIcon` (set, clear, no-op returns same map, not found)

## 2. Sync and export/import

- [x] 2.1 Merge `icon` with `pick3` in `mergeWorkspace`; normalize remote icons when reading a sync document
- [x] 2.2 Write `icon` in exports and read it through `normalizeIcon` in `parseExport` (unknown or missing -> App icon)
- [x] 2.3 Unit tests: merge (one side, both sides, old side without icon), sync doc round trip, export/import round trip, unknown icon in file and in document

## 3. Background command and view

- [x] 3.1 Add `workspace.setIcon { id, icon: string | null }` to `shared/messages.ts` and the router (`invalid-input` for invalid icons)
- [x] 3.2 Expose `icon: string | null` in `WorkspaceView` from `view.get`
- [x] 3.3 Integration tests: setIcon valid / null / invalid / unknown id, view exposes the icon; update the fake UI API

## 4. Rendering and launcher tab

- [x] 4.1 Add `src/ui/glyph.ts`: SVG builder for the three styles (app icon, app icon + badge, replacement), contrast-based ink, text and symbol paths, favicon data URL helper
- [x] 4.2 Update `WorkspaceIcon.svelte` to render the resolved icon and pass it from the launcher list
- [x] 4.3 `LauncherTab.svelte`: set `document.title` and the favicon from the current workspace; restore the defaults when unbound
- [x] 4.4 Tests: glyph builder unit tests (each style, contrast, escaping, every symbol renders); component tests for `WorkspaceIcon` and `LauncherTab` title/favicon (bound, unbound, live update)

## 5. Icon picker in the manage view

- [x] 5.1 Add the per-row icon button and the picker popover to `ManageWorkspaces.svelte`: three style options, grid (Automatic + A-Z + 0-9, plus symbols for replacement), keyboard navigation, Escape closes
- [x] 5.2 Add en + pt-BR strings (picker title, style names, Automatic, letter/digit labels, symbol names)
- [x] 5.3 Component tests: open picker, switch style, pick letter badge, pick symbol, pick Automatic, back to App icon, Escape closes without leaving Manage, only one picker open

## 6. End-to-end

- [x] 6.1 E2E: opening a workspace sets the launcher tab title and favicon; unbound window keeps the defaults
- [x] 6.2 E2E: picking a style and icon in Manage updates the launcher tab favicon; deleting the workspace restores the default
- [x] 6.3 E2E: icon chosen on one profile appears on the other after sync (`sync.spec.ts`)
- [x] 6.4 Run the full E2E suite headless on Chromium and Edge

## 7. Docs and release

- [x] 7.1 Update docs/PRODUCT.md, docs/ARCHITECTURE.md and README (workspace icons, launcher tab shows the workspace)
- [x] 7.2 CHANGELOG 1.4.0 (including the note that devices on v1.3.0 can drop icons when merging) and bump package.json to 1.4.0
- [x] 7.3 Lint, typecheck, unit/integration/component tests with coverage gates
- [ ] 7.4 Archive the change on the branch, push, open PR, wait for green CI, squash-merge, tag `v1.4.0`, delete the branch, check the release zip
