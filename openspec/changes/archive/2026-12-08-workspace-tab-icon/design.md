# Design: workspace-tab-icon

## Context

The pinned launcher tab (`launcher.html`) is the only OpenWorkspaces element visible in every
window, but its favicon and title are fixed in `src/entrypoints/launcher/index.html`. Chromium
draws only the favicon of a pinned tab, so the title is visible only on hover, in tab search and
in the OS window title while the launcher tab is active. The launcher page already loads
`LauncherView` (with `currentWorkspaceId`) for its own window and re-reads it on every local
storage change, so it knows when the binding, name or color changes.

Workspaces are stored as `Workspace` objects (`src/domain/types.ts`), synced through `SyncDoc`
format 1 (`src/domain/sync/document.ts`, merged field by field with `pick3` in `merge.ts`) and
exported/imported by `src/domain/sync/portable.ts` (format version 1).

## Goals / Non-Goals

**Goals:**
- Recognize the open workspace from the pinned launcher tab at a glance.
- Let the user choose a distinct icon per workspace (letters, digits, symbols), synced and exported.
- Show the same icon in every workspace list.

**Non-Goals:**
- Toolbar button badge or per-window toolbar icon.
- Badges with more than one character.
- Custom images, emoji or free text icons.
- Icon choice in the create form.

## Decisions

### D1. Data model: optional `icon` string on `Workspace`
`Workspace.icon?: string` with the grammar `<style>[:<glyph>]`:
- absent or `app`: style 1, the app icon in the workspace color (default; existing workspaces
  need no migration);
- `badge` / `badge:<C>`: style 2, app icon with a badge; no glyph = Automatic, `<C>` is `A`-`Z` or
  `0`-`9`;
- `glyph` / `glyph:<C>` / `glyph:s:<symbol>`: style 3, replacement icon; no glyph = Automatic.
Symbols: `home`, `work`, `star`, `heart`, `code`, `music`, `book`, `cart`, `globe`, `chat`,
`money`, `game`, `camera`, `flask`, `plane`, `gear` (+ internal `generic` fallback, not
selectable). `normalizeIcon(raw)` returns a valid canonical value or `undefined` (= `app`); it is
used on every input boundary (command, sync document, export file).
- Optional field: storage schema stays at version 2, sync format stays 1, export version stays 1.
- Rejected: a structured object (string compares by value in `pick3` and reads well in exported
  JSON); storing a resolved glyph for Automatic (would not follow renames); a per-device setting
  (the user wants it on every device).

### D2. Resolving an icon
`resolveIcon(ws)` returns `{ style: 'app' }`, `{ style: 'badge', text | null }` or
`{ style: 'glyph', text } | { style: 'glyph', symbol }`. Automatic = first character of
`foldForSearch(name)` matching `[a-z0-9]`, upper-cased; with none, the badge is omitted (style 2)
or the `generic` symbol is used (style 3). Pure and property-tested.

### D3. Rendering: one SVG builder for UI and favicon
`src/ui/glyph.ts` builds an SVG string on a 24x24 grid:
- style 1: the app icon (four rounded squares, opacities 1 / 0.75 / 0.75 / 0.5, as in
  `public/icon`) filled with the workspace color;
- style 2: style 1 plus a circular badge at the bottom-right (about 2/3 of the icon), filled with
  the workspace color, with a thin light ring to separate it from the squares and the glyph in
  white or near-black;
- style 3: a rounded square filled with the workspace color and the glyph centered.
Glyph ink is white or near-black, chosen by the fill's relative luminance (the better WCAG
contrast). Letters and digits are SVG `<text>` in a bold system sans-serif; symbols are stroke paths
drawn for this project (no third-party icon set, so no new license notice). The same string is
inlined by `WorkspaceIcon.svelte` and turned into a `data:image/svg+xml` URL for the favicon.
- Rejected: emoji (render differently per OS); canvas PNG favicon (Chromium accepts SVG
  favicons); an icon font (extra asset).
- The interactive preview (artifact shown to the user on 2026-12-08) is the visual reference.

### D4. Launcher tab sets its own favicon and title
`LauncherTab.svelte` gets an `$effect` on the view: when `currentWorkspaceId` resolves to a
workspace it sets `document.title = name` and replaces the `<link rel="icon">` `href` with the
favicon data URL; otherwise it restores the default title (`OpenWorkspaces`) and icon. The popup
does not do this.
- Rejected: a background script setting the favicon (no extension API sets another tab's favicon);
  changing the launcher URL per workspace (reloads the tab, flickers).
- The launcher tab is pinned and normally loaded. If the browser discarded/slept it, the last
  favicon stays and the new one appears when the tab is reloaded; binding changes already rewrite
  the `#ws=` marker URL, which reloads a discarded tab. Accepted.

### D5. Command and view
- New command `workspace.setIcon { id, icon: string | null }` (null = App icon). Invalid values are
  rejected with `invalid-input`; `setWorkspaceIcon` stores the canonical value (`app` is stored as absent), returns the same map when nothing changes and
  updates `updatedAt` otherwise.
- `WorkspaceView` gains `icon: string | null` (stored value); the UI resolves it with D2 so
  Automatic follows renames without a write.

### D6. Picker in the manage view
Each manage row gets an icon button (`manage-icon`) showing the current icon. It opens an inline
popover (`icon-picker`) with three style options (each previewing the workspace's icon in that
style) and, for styles 2 and 3, a grid: Automatic, A-Z, 0-9, plus the symbols for style 3. Every
entry is a button with a localized accessible label. Arrow keys move inside the grid, Enter/click
picks and saves immediately, Escape closes the picker (and does not leave Manage). Only one picker
is open at a time. Switching style keeps the chosen glyph when the new style accepts it (letters
and digits), otherwise starts at Automatic.

### D7. Sync and import
- `mergeWorkspace` merges `icon` with `pick3` like `name` and `color` (undefined is a value).
- `toSyncDoc`/`fromSyncDoc` keep the field; the engine normalizes remote icons with
  `normalizeIcon` when reading a document.
- `parseExport` reads `icon` through `normalizeIcon`; export writes it when present.
- Compatibility: a device still on v1.3.0 keeps unknown fields when it only stores a remote
  workspace, but its merge builds the workspace field by field and drops `icon`. Until every device
  is updated an icon can be lost and must be chosen again. Documented in the CHANGELOG.

## Risks / Trade-offs

- [The style-1 icon in the default blue looks like an unbound window] -> the tab title still shows
  the name; the user can pick another color or style.
- [SVG `<text>` uses system fonts, so letters look slightly different per OS] -> bold sans-serif,
  centered with `dominant-baseline`; checked in Chrome and Edge on Windows.
- [16x16 favicons are small, a style-2 badge is about 11 px] -> one character only, bold, with a
  ring; checked at real size in the preview.
- [Old devices drop icons on merge] -> documented; v1.4.0 should be installed everywhere.
- [Discarded launcher tab shows a stale favicon] -> accepted (D4).

## Test strategy

- Unit: `normalizeIcon` (valid/invalid values per style, canonical form), `resolveIcon`
  (examples from the spec plus fast-check: result always matches its style; text is A-Z/0-9;
  rename changes only Automatic), `setWorkspaceIcon`, merge (`icon` changed on one side, both sides, absent on old
  side), `toSyncDoc`/`fromSyncDoc` round trip, export/import round trip and unknown icon fallback,
  glyph SVG builder (each style, contrast choice, escaping, every symbol id).
- Integration: router `workspace.setIcon` (valid, null, invalid, not found) and `view.get`
  exposing `icon`.
- Component: `WorkspaceIcon` for the three styles; manage picker (open, switch style, pick,
  Automatic, Escape);
  `LauncherTab` sets `document.title` and favicon for bound/unbound views and updates on view
  change.
- E2E (Chromium and Edge): open a workspace and check the launcher tab title and favicon link;
  pick an icon in Manage and check the launcher tab favicon changes; delete the workspace and check
  the default returns; icon syncs to the second profile in `sync.spec.ts`.
