# Proposal

## Why

User testing of v1.0.0 showed that the Import windows page (candidate list, suggested names,
"update a similar workspace", guided capture watch) is confusing: the user could not follow it,
and windows got mixed up. What worked was much simpler:

1. Open an Edge workspace in its own window (Edge's "open in new window" icon).
2. In that window, open OpenWorkspaces and create a new workspace with a name.
3. The window's tabs become the new workspace.

At the same time, creating a workspace always adopted the current window's tabs silently. That is
right for the flow above, but surprising when the user only wanted a fresh, empty workspace.

## What Changes

- **Creating a workspace asks before taking over tabs.**
  - The current window has no syncable tabs (only the launcher tab, new-tab pages, etc.): the
    workspace is created and bound to it right away, as today.
  - It has N syncable tabs: the launcher asks "Import N tabs from this window?".
    - **Import**: the workspace adopts those tabs in this window (today's behavior).
    - **No, new window**: the workspace is created empty in a new window; the current window is
      left untouched.
    - Cancel (Esc) goes back to the form.
  - A window already bound to a workspace keeps today's behavior: new empty window, no question.
- **The Import windows page is replaced by an "Import from Edge" guide.**
  - A short, illustrated-by-text, localized page with the steps above (works for any window,
    not just Edge).
  - The **Import** button in the launcher and the settings page opens this guide, reusing an
    open guide tab.
- **The automatic import machinery is removed.**
  - Removed: the candidate list, suggested names, "update a similar workspace", the guided
    capture watch, and their commands (`import.view.get`, `import.window`, `import.update`,
    `import.watch.start`, `import.watch.stop`) and `ImportService`.
  - `import.open` stays and opens the guide.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `workspace-management`: creation asks before adopting a non-empty window.
- `window-import`: replaced by the import guide; candidate import, suggested names, update and
  guided capture are removed.
- `workspace-launcher`: the Import entry point opens the guide.

## Impact

- **Background:**
  - `WindowBinder.createFromWindow` gets a mode (adopt or new window).
  - `workspace.create` takes that mode.
  - `LauncherView` exposes the current window's importable tab count.
  - `ImportService` and its event wiring are deleted.
- **UI:**
  - The launcher's create form gets a confirmation step.
  - `ImportWindows.svelte` is replaced by a static guide component.
  - Locale strings change in en and pt-BR.
- **Tests:** import integration, component and E2E tests are removed or replaced; creation tests
  are extended.
- **Docs:** README (import section), docs/PRODUCT.md and docs/ARCHITECTURE.md.
- **Release:** v1.1.0.
- **Depends on:** release-v1 (merged as v1.0.0).

## Out of scope

- Reading Edge's workspace data directly (Edge exposes no API; unchanged decision).
- Adding the current window's tabs to an existing workspace (was "update a similar workspace";
  dropped with the importer; the tab context menu "Move to workspace" remains).
- Changes to the workspace management list (see `manage-workspaces`).
