# Design

## Context

`workspace.create` calls `WindowBinder.createFromWindow(name, windowId)`, which always adopts
the window's syncable tabs, or opens a new empty window when the window is already bound.
`ImportService` (about 290 lines) and `ImportWindows.svelte` (about 440 lines) implement the
candidate list, suggested names, update and the guided watch. v1.0.0 testing showed the user
succeeded only through the plain "create in that window" path.

## Decisions

### D1 - The UI asks, the background decides by an explicit mode
- `workspace.create` request becomes `{ name, windowId, placement: 'adopt' | 'new-window' }`.
  `adopt` binds the given window and captures its tabs (an empty window simply yields an empty
  workspace); `new-window` always creates an empty workspace in a new window. A bound window
  forces `new-window` whatever was asked (unchanged safety rule).
- `LauncherView` gains `importableTabCount`: the number of syncable tabs of the launcher's window
  when it is unbound, otherwise 0. The launcher already refreshes its view on storage changes and
  on focus, so the count is current when the user submits.
- The launcher shows the question only when `importableTabCount > 0`; otherwise it sends `adopt`
  directly.
- Rationale: the background stays free of UI prompts and the command is deterministic and easy
  to test. Rejected: a background-side "ask" response round trip (two calls for one decision, a
  race window between them).

### D2 - Count changes between question and answer
If tabs are opened or closed after the question appears, `adopt` captures whatever the window
holds at that moment. The number in the question is informative; this is acceptable for a
single-user action and avoids locking the window.

### D3 - The question is an inline step of the create form
The form swaps to "Import N tabs from this window?" with **Import** (primary, focused),
**No, new window** and **Cancel**; Esc cancels. Inline instead of a modal keeps it working in
the small toolbar popup and in the launcher tab with the same code and keyboard handling.

### D4 - Replace the importer with a static guide
- `import.html` keeps its entrypoint and now renders `ImportGuide.svelte`: numbered steps, a
  note that it works for any browser window, and a "Got it" button that closes the tab.
- `import.open` keeps its "reuse an open tab" logic (now in the router/launcher manager instead
  of `ImportService`).
- Deleted: `ImportService`, `ImportWindows.svelte`, the `import.*` commands except
  `import.open`, the `ImportView` types, the import event wiring in `app.ts`, unused locale keys.
- Rejected: keeping the old page as an "advanced" option. The user asked to remove it, and it is
  the main source of confusion and of maintenance cost (window watch, timing heuristics).

### D5 - Launcher buttons
The header keeps `[Import] [New]` here. `manage-workspaces` adds `[Manage]` later.

## Risks / Trade-offs

- Users of the old "update a similar workspace" lose it. It was undocumented outside the importer
  page and is covered by "Move to workspace" for single tabs.
- One more click when creating from a non-empty window. This is intended: it makes the tab
  takeover explicit.

## Test strategy

- **Unit:** none new (the domain is unchanged).
- **Integration (FakeBrowser):**
  - `workspace.create` with `adopt` in an empty window, in a window with tabs, and in a bound
    window (falls back to a new window).
  - `new-window` from an unbound window with tabs (the original window stays unbound and
    unchanged).
  - `importableTabCount` in view.get (unbound with tabs, unbound empty, bound).
  - `import.open` reuses an open guide tab.
- **Component (Launcher):**
  - No question for an empty window.
  - The question shows the count.
  - Import, No and Cancel/Esc each send the right command, or none.
- **Component:** ImportGuide renders its steps.
- **E2E:**
  - Create from a window with tabs → Import → bound with those tabs.
  - Create → No → new window with an empty workspace and the original window untouched.
  - Import button opens the guide.
  - The old import.spec.ts is replaced.
