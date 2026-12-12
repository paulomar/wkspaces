# Tasks

## 1. Setup

- [x] 1.1 Create the branch `poc/taskbar-helper` from `feat/taskbar-helper-poc` in the worktree `../wkspaces-poc` and install dependencies there
- [x] 1.2 Create the .NET 9 helper project in `poc/taskbar-helper/`, with a test project for the matcher

## 2. Helper

- [x] 2.1 Read and validate Native Messaging snapshots; exit when the input closes; log to a file
- [x] 2.2 Window matcher as a pure function following design D4, with tests for equal titles, negative coordinates, scaling, minimized, unbound and ambiguous windows
- [x] 2.3 Find the browser's windows, apply the title prefix and apply it again on title changes
- [x] 2.4 Draw and set the workspace icon
- [x] 2.5 Restore titles and icons on normal exit and when a window loses its workspace

## 3. Extension POC build

- [x] 3.1 On the POC branch, add the `nativeMessaging` permission and send debounced snapshots on window, tab, binding and workspace changes
- [x] 3.2 Test that snapshots contain the right workspace for bound windows and none for unbound windows
- [x] 3.3 `register.ps1` and `unregister.ps1` as in design D6; verify that unregistering leaves other programs' hosts in place

## 4. Measure

- [x] 4.1 Probe process that samples window titles every 10 ms, and a Playwright scenario with the six windows and 100 title changes
- [x] 4.2 Run the scenario on Brave and Edge; run it on Chrome with the extension loaded through the automation channel; record results for criteria 2, 3 and 5
- [x] 4.3 Record which registry key Brave reads, what remains after the helper is killed, and any security software reaction
- [x] 4.4 Give the user short steps in Portuguese to check the preview, Alt+Tab, flicker and icon on each browser; record the user's verdict on criteria 1, 2 and 6

## 5. Decide and close

- [x] 5.1 Write `docs/research/taskbar-helper.md` on `feat/taskbar-helper-poc`: results per criterion, surprises and the go / no-go decision confirmed by the user
- [x] 5.2 Add the decision to `docs/PRODUCT.md` (`docs/ARCHITECTURE.md` is unaffected: nothing ships)
- [x] 5.3 Unregister the helper, delete the temporary profiles and remove the worktree; push `poc/taskbar-helper` so the code stays available for reference
- [ ] 5.4 Archive the change on the branch, push, open the PR, wait for green CI, squash-merge and delete `feat/taskbar-helper-poc` (no version bump or tag: documentation only)
