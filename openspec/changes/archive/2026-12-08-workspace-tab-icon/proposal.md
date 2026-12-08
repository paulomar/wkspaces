# Proposal

## Why

After switching workspaces, nothing on screen says which workspace the window holds: the pinned
launcher tab always shows the same OpenWorkspaces icon. The user asked to see the workspace next
to the app icon in the pinned tab. Chromium browsers (Chrome, Edge, Brave) draw only the favicon of
a pinned tab and never its title, so the name cannot be written there. The user chose to identify
workspaces by an icon instead, in the workspace color: the app icon itself, the app icon with a
letter or digit badge, or a replacement icon picked from a list (letters, digits, symbols).

## What Changes

- Each workspace gets an **icon** in its color, in one of three styles chosen by the user:
  1. **App icon**: the OpenWorkspaces icon drawn in the workspace color (default for new and
     existing workspaces).
  2. **App icon with letter**: the same icon with a letter (A-Z) or digit (0-9) badge.
  3. **Replacement icon**: a rounded square in the workspace color with a letter, a digit or a
     symbol from a fixed catalog (home, work, star, code, music, ...), replacing the app icon.
  Styles 2 and 3 offer "Automatic": the first letter or digit of the name, following renames.
- The **pinned launcher tab** of a window bound to a workspace shows that workspace's icon as its
  favicon, and the workspace name as its tab title (shown on hover,
  in tab search and in the window title while the launcher tab is active). Unbound windows keep
  the OpenWorkspaces icon and title. Rename, recolor, icon change, open and close update it
  immediately.
- The **launcher list** (popup and launcher tab) shows the same icon for every workspace, so it
  matches the pinned tab.
- The **manage view** gets an icon button per workspace that opens an icon picker: the three
  styles, then a grid of Automatic, letters and digits (style 2) or Automatic, letters, digits and
  symbols (style 3).
- The icon is shared workspace data: it **syncs** between devices (three-way merged like name and
  color) and is included in **JSON export/import**. Invalid or unknown icons fall back to
  the default "App icon" style.

Out of scope:
- Unpinning the launcher tab or showing the full name in the tab strip (not possible while pinned).
- Badges or per-window icons on the toolbar button.
- Uploading custom images or emoji input; only the fixed catalog is offered.
- Choosing the icon in the create form (it can be changed in Manage right after creating).
- Badges with more than one character.

Depends on: v1.3.0 (`settings-about`) already merged; no pending change.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `workspace-management`: new requirements "Workspace icon" (three styles), "Automatic letter"
  and "Choose a workspace icon" (picker in the manage view); lists show each workspace's icon.
- `workspace-launcher`: the left-pinned launcher tab shows the bound workspace's icon and name.
- `sync-engine`: the sync document carries the workspace icon, merged per field.
- `data-portability`: export and import include the workspace icon.

## Impact

- Domain: `Workspace.icon?` (optional, no storage migration), icon catalog and resolver,
  `setWorkspaceIcon`; merge and export/import handle the field.
- Background: new command `workspace.setIcon`; `view.get` exposes the icon per workspace.
- UI: new `WorkspaceGlyph`/favicon renderer (SVG data URL), launcher tab sets `document.title` and
  the favicon from the current workspace; `WorkspaceIcon` shows the glyph; icon picker in
  `ManageWorkspaces`.
- Locales en + pt-BR for picker labels and symbol names.
- Devices still on v1.3.0 ignore and drop the icon when they write a merge; once every device is
  updated the icon is kept. Recorded in design.
- Docs: PRODUCT.md, ARCHITECTURE.md, README, CHANGELOG (v1.4.0).
