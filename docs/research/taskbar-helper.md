# Taskbar helper: proof of concept

**Date:** 2026-12-12 · **Decision:** GO, confirmed by the user

## Question

Can a small Windows program, driven by the extension through Native Messaging, show the workspace
name and icon in the taskbar preview and Alt+Tab, reliably and without annoying flicker?

## Results

Measured on one PC (Windows 11, two monitors, 100% scaling) with Brave 159, Edge 159 and Chrome 158.
Each run used 6 windows: two with the same page at the same position, one on the left monitor, one
maximized and one without a workspace.

| #   | Criterion               | Brave   | Edge  | Chrome  |
| --- | ----------------------- | ------- | ----- | ------- |
| 1   | Name first in preview   | yes     | yes   | yes     |
| 2   | Title changes measured  | 123     | 124   | 122     |
|     | Never seen without name | 118     | 114   | 117     |
|     | Name back, 95% of cases | < 10 ms | 20 ms | < 10 ms |
|     | Name back, worst case   | 65 ms   | 49 ms | 38 ms   |
|     | Effect accepted by user | yes     | yes   | yes     |
| 3   | Wrong names             | 0       | 0     | 0       |
| 5   | Restored after turn off | yes     | yes   | yes     |
| 6   | Workspace icon (window) | set     | set   | set     |
|     | Icon in preview (user)  | yes     | yes   | yes     |

The user checked the preview, Alt+Tab, icon and tab switching on sample windows in each browser and
reported that everything worked. Criterion 4 (all three browsers) therefore passes too.

Titles were sampled every 10 ms by a separate program, so shorter gaps are not visible.

## What we learned

- **Brave reads Chrome's registry key** (`HKCU\Software\Google\Chrome\NativeMessagingHosts`) and
  ignores the one under `BraveSoftware`.
- **Windows with the same page and position** stay unnamed until one of them gets focus. This is the
  intended "never guess" behavior.
- **A killed helper** leaves the names on the windows. The next browser event starts a new helper,
  which takes over without repeating the name.
- **Remembered matches must survive equal titles:** the first self-correction rule dropped correct
  matches when two windows showed the same page (found by a unit test, fixed).
- **No administrator rights** were needed, and no security software reacted. The program was built on
  the same PC, so a downloaded copy can behave differently (SmartScreen).

## Next step

Propose the companion app as its own change. Open points: distribution from a public repository,
free code signing (SignPath Foundation), the SmartScreen warning, a protocol version shared with the
extension, and an optional `nativeMessaging` permission requested only when the user turns it on.

## Not covered

Other PCs, display scaling above 100% in a real browser (unit tests only), several profiles open in
the same browser at once, virtual desktops, long sessions, and downloaded or unsigned copies.

## Code

Branch `poc/taskbar-helper`, never merged: helper, probe and scripts in `poc/taskbar-helper/`,
extension side in `src/poc/taskbar.ts`, measurement in `e2e/taskbar-poc.spec.ts`.
