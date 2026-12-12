# Design: taskbar-helper-poc

## Context

See proposal.md for motivation. Facts that shape the approach:

- The background already knows which window holds which workspace (`device.bindings` in storage) and
  receives every relevant event (`src/background/app.ts`), but its `BrowserWindow` type has no bounds.
- The extension's window ids are not Windows window handles, and no API maps one to the other.
- The browser rewrites the window title whenever the active tab or its title changes.
- The development PC has the .NET 9 SDK, Brave, Chrome and Edge, and two monitors, one at negative
  coordinates.

Statements below about Windows and Chromium internals are assumptions until the POC confirms them.

## Goals / Non-Goals

**Goals:** answer the six pass criteria with evidence; keep the product and the user's data untouched.

**Non-Goals:** reusable or production-quality code; an architecture for the final helper.

## Decisions

### D1. POC code on an unmerged branch, in its own worktree

- `feat/taskbar-helper-poc` holds the artifacts and findings and is merged.
- `poc/taskbar-helper` holds the code, in the worktree `../wkspaces-poc`, and is not merged.
- The worktree has its own `.output`, so the build folder that real browsers may have loaded is not
  replaced.
- Rejected: a build flag on `main`, which would leave throwaway code and a new permission path in the
  product.

### D2. Native Messaging, with the helper started by the browser

```
 extension (POC build)            helper.exe                    Windows
 bindings, names, colors,  --->   match window handle   --->    title + icon
 bounds, active titles            watch title changes   <---    title changed
```

- The extension sends a full snapshot on every change (debounced by 50 ms):
  `{ windows: [{ id, focused, state, bounds, title, workspace: { name, color, letter } | null }] }`.
  Full snapshots avoid state drift between the two sides.
- The helper exits when its input closes, so no background process is left behind.
- The host name is `io.openworkspaces.taskbar_poc`, and only this extension's ID may connect.
- Rejected: a local web server, which any page or program could reach; an always-running tray app.

### D3. C# on .NET 9

The SDK is installed and Win32 calls need no extra packages. Language and size of a final helper are
decided later. Rejected for the POC: Go (window icons and event hooks need more manual bindings) and
PowerShell (slow to start, and its timing would distort the stability measurement).

### D4. Matching windows: never guess

1. Candidates are the visible top-level windows of the browser process that started the helper, found
   by walking up the parent processes. This separates browsers and profile folders running at once.
2. A window matches by title (ignoring the prefix the helper added and the browser's own suffix) and
   by bounds, converted for display scaling.
3. The focused window matches the foreground window, which settles windows with equal titles.
4. A match is remembered by handle until the window closes.
5. When several candidates remain, the window is left unlabeled and tried again on the next snapshot.
   A missing name is a delay; a wrong name is a failure of criterion 3.

### D5. Title and icon

- Title: `<workspace> · <original title>`. The name goes first because the preview shows only about
  20 characters.
- The helper listens for title changes (`SetWinEventHook`, name change) and applies the prefix again.
  Polling is rejected because it makes the flicker longer.
- Icon: a colored square with the workspace letter, drawn by the helper and set with `WM_SETICON`. The
  real icon styles are unnecessary to learn whether Windows shows it.
- On normal exit the helper restores the titles and icons it changed. A killed helper cannot, so the
  findings record what stays behind.

### D6. Registration per user

`register.ps1` writes the host manifest and one key per browser under
`HKCU\Software\{Google\Chrome, Microsoft\Edge, BraveSoftware\Brave-Browser, Chromium}\NativeMessagingHosts`.
`unregister.ps1` deletes only the keys named `io.openworkspaces.taskbar_poc`; other programs have hosts
registered there. Which key Brave reads is not documented, so the findings record it.

## Test strategy

- **Matcher (automated):** the matching rules are a pure function with tests for equal titles,
  negative coordinates, display scaling, minimized windows, unbound windows and ambiguity.
- **Real browsers (automated):** a visible Playwright run on a temporary profile opens the six windows,
  switches tabs and navigates 100 times, and compares window titles with the expected workspace. A
  separate probe process samples titles every 10 ms, so the helper does not grade itself. Brave and
  Edge run this way. Recent Chrome versions no longer accept extensions from the command line, so
  the run loads it through the browser's automation channel on a temporary profile.
- **By eye (user):** the taskbar preview, Alt+Tab, flicker and icon on each browser. Only the user can
  accept criterion 2's visual part.
- The product's unit, integration and E2E suites are unaffected because `src/` does not change on
  `main`; CI still runs on the pull request.

## Risks / Trade-offs

- [The name flickers on each title change] → measured (criterion 2) and judged by the user.
- [The browser restores its own icon, or the preview ignores the window icon] → the icon is optional.
- [Security software blocks an unsigned program that changes other windows] → recorded; it would
  matter for distribution.
- [Passing on one PC does not prove it for others] → accepted; the follow-up change tests on more PCs.
- [POC code gets reused as is] → it stays unmerged, and the follow-up starts from the findings.
