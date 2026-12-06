# Proposal

## Why

People adopting OpenWorkspaces already have their work organized somewhere else, typically in
Edge Workspaces. Edge exposes no API for its workspaces and keeps their data in OneDrive, so the
only reliable source is the window Edge opens for a workspace. Today the user must open each one
and use "New workspace" in it, one window at a time, with no guidance and no protection against
duplicates. A guided, selective importer makes switching practical in minutes.

Requires `workspace-session-fidelity` (merged, v0.2.0): imports keep pinned tabs and groups.

## What Changes

- New **Import windows** page (extension tab) reachable from the launcher and the settings page.
- **Open windows** list: every unbound normal window as a candidate with a tab preview, a
  suggested name, and a hint when it resembles an existing workspace. Select any subset and import.
- **Guided capture ("watch for new windows")**: the user starts watching, then opens Edge
  workspaces (or any windows) one by one; each new window appears as a candidate once its tabs
  stop changing, ready to import. Edge-specific instructions are shown when running in Edge.
- Per candidate: import as a new workspace (name + color), or **update the similar workspace**
  from it; optionally **close the window after import** (close & save).
- Name suggestion from the window's tabs, unique among existing workspaces.

## Capabilities

### New Capabilities
- `window-import`: listing, watching and importing open windows as workspaces.

### Modified Capabilities
- `workspace-launcher`: adds the Import windows entry point.

## Out of Scope

- Reading Edge's workspace store, OneDrive data or Edge workspace names (no API).
- Importing from bookmarks, files or other extensions (JSON import comes with `sync-engine-core`).
- Removing the launcher tab from windows that Edge saves into its own workspaces.

## Impact

- Code: `src/domain` (name suggestion), `src/background` (ImportService, commands),
  new `import` entrypoint + `src/ui/ImportWindows.svelte`, launcher/settings links, locales.
- No new permissions; no schema change (watch state lives in `chrome.storage.session`).
- Tests (unit, integration, component, E2E) and docs.
