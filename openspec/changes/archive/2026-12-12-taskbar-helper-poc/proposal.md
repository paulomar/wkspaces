# Proposal: taskbar-helper-poc

## Why

The Windows taskbar preview and Alt+Tab show only the browser icon, the active tab's title and a
tiny thumbnail, so windows of different workspaces cannot be told apart. The launcher tab identity
(v1.4.0) helps only while that tab is active. Extensions on Chromium have no known API to change the
window title or icon, and naming windows by hand defeats the purpose of workspaces.

A small Windows companion app, driven by the extension through Native Messaging, could do it
automatically. Whether the result is good enough is unknown, so this change answers that with a
throwaway proof of concept (POC) before any product work.

## What Changes

- A throwaway Windows helper that receives the open workspaces from the extension, finds the
  matching browser windows, and sets `<workspace> · <page title>` as the window title and a
  workspace-colored icon.
- A throwaway build of the extension that connects to the helper.
- Scripts to register and unregister the helper for the current user, and to measure the result.
- A findings document with the measurements and a go / no-go decision, the only POC output that is
  merged into `main` (with this change's artifacts).

### Pass criteria

| #   | Criterion      | Required | Passes when                                                                                                        |
| --- | -------------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| 1   | Title          | yes      | The taskbar preview and Alt+Tab show the workspace name first                                                      |
| 2   | Stability      | yes      | After tab switches and navigations the name is back within 100 ms in 95% of cases, and the user accepts the effect |
| 3   | Right window   | yes      | With 6 windows (2 showing the same page, 1 without workspace, 1 on the left monitor) no window gets a wrong name   |
| 4   | Browsers       | yes      | Criteria 1-3 hold on Brave, Chrome and Edge                                                                        |
| 5   | Clean exit     | yes      | Turning it off or closing the helper normally restores the original titles and icons                               |
| 6   | Workspace icon | no       | The preview shows the workspace icon instead of the browser icon                                                   |

**Go:** every required criterion passes; the companion app is then proposed as its own change.
**No-go:** any required criterion fails; the fallback to evaluate is an opt-in page title prefix.

### Out of scope

- Installer, download button, settings UI, optional permission flow, code signing, auto-update,
  protocol versioning and Chrome Web Store material.
- Making the repository public.
- A separate taskbar button per workspace, and macOS or Linux support.
- Any change to the released extension: no new permission, version bump or tag.

No change has to be merged before this one.

## Capabilities

### New Capabilities

None. The POC ships no behavior, so this change sets `skip_specs: true`. Requirements are written in
the follow-up change if the decision is "go".

### Modified Capabilities

None.

## Impact

- **`main`:** documentation only (`docs/research/taskbar-helper.md`, a decision row in
  `docs/PRODUCT.md`, this change's artifacts).
- **POC code:** lives on the branch `poc/taskbar-helper`, in a separate worktree, and is never merged.
- **The user's PC:** one registry key per browser under `HKCU` (no administrator rights), removed by
  the unregister script. Tests use separate browser profiles; real profiles, workspaces and Google
  Drive data are not touched.
