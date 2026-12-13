# Design: taskbar-companion-app

## Context

The proof of concept (`docs/research/taskbar-helper.md`, branch `poc/taskbar-helper`) settled the
approach: Native Messaging, window matching that never guesses, and reapplying titles on change events.
It had no installer, version negotiation or settings, and was tested on one PC at 100% display scaling.

## Goals / Non-Goals

**Goals:** a small download without prerequisites; no effect on people who do not use it; updates of
extension and app in any order.

**Non-Goals:** other systems; starting with Windows.

## Decisions

### D1. C# compiled ahead of time (Native AOT)

One small executable without the .NET runtime, reusing the tested matching rules. Window calls use
Win32 directly, because Windows Forms does not support this mode.
Rejected: self-contained .NET (a much larger download), requiring the runtime (extra install), Go
(rewriting the tested part for no gain).

### D2. One executable is both installer and app

- Started by the user: shows the setup (D8), copies itself to
  `%LOCALAPPDATA%\Programs\OpenWorkspaces Companion`, registers itself under `HKCU` and adds a Start
  menu entry. Started from there, it shows the status window.
- Started by a browser (which passes the extension's origin): runs as the companion.
- `--uninstall`, called by Windows Settings: ends running copies normally, so that titles are restored,
  then removes files and registrations.
- Installing over an older version ends it first; the extension reconnects.
- Brave uses Chrome's registration (POC finding), so Chrome, Edge and Chromium keys are enough.

Rejected: Inno Setup or MSI (another tool for the same few steps).

### D3. The extension draws the icon

The background renders the workspace icon from the same definitions as the pinned tab and sends it as
a PNG, so the three icon styles look the same everywhere and the app needs no drawing code. Each
distinct icon is sent once, not with every update.

### D4. Protocol

```
 extension                                companion
   hello {protocol: 1, extension}  --->
                                   <---   hello {protocols: [1], version}
   icon {key, png}                 --->
   windows [{id, title, bounds,    --->   match, label, restore
     state, focused, name, iconKey}]
                                   <---   error {code}
```

- The extension requires a protocol that the app lists. New optional fields do not change the version.
- Nothing is labeled before both hellos. Messages are size-limited and validated; an invalid one ends
  the connection.
- Windows without a workspace are sent too; otherwise equal titles could not be told apart.

### D5. Extension side

- A `taskbar-companion` service in `src/background`, behind a port interface like the other browser
  APIs, so tests use a fake companion. It uses the existing events and bindings.
- The option is stored with the other device settings and is not synced.
- The open connection keeps the service worker alive; this cost exists only while the option is on.
- After an unexpected end it reconnects after 1, 2 and 4 seconds, then stops and shows the error.
  "Not found" is checked again every 3 seconds while the settings page is open, and at browser start.
- `nativeMessaging` is an optional permission. The first task verifies that the three browsers accept
  it as optional; if one does not, work pauses, because a required permission would affect everyone.

### D6. Windows end-to-end tests run in CI

They need real windows, which headless browsers do not have. The Windows CI runner is expected to have a
desktop, so the POC scenario runs there instead of opening windows on the user's screen. If the runner
cannot give windows the focus, that part runs locally after telling the user.

### D7. Download and trust

- The settings page opens the fixed address of the recommended companion release on GitHub. The
  extension does not download or run programs itself.
- The first release is unsigned, so Windows can show "Windows protected your PC". The page explains the
  two clicks before the download. A build provenance attestation and a checksum let anyone verify
  that the file came from this repository.
- The code signing policy required by SignPath Foundation is written, and the user submits the request.

### D8. Windows' own dialogs for setup and status

Setup, removal and status use the Windows task dialog (`TaskDialogIndirect`): native look, keyboard and
screen reader support, text scaling and links, without a UI framework. Each dialog has a title that
says what happens, a short text, named buttons instead of Yes/No, and expandable details.
The last setup page waits for the browser and changes to "Connected" by itself.
Rejected: own windows (much code for the same result), WinUI or a web view (large download).

### D9. One icon near the clock for all browsers

- A separate copy (`--tray`), one per Windows user, owns the icon. The installer starts it, and so does
  every copy that a browser starts. It does not start with Windows: it appears with the first connection.
- Browser copies report browser name and window counts to it with `WM_COPYDATA`, never titles or names.
  It watches their processes, so that a killed copy disappears too.
- Blue icon: connected. Grey: no browser connected, or turned off. The menu shows the state, and offers
  status, extension settings, turn off/on and quit (D13).
- "Extension settings" is a new optional message `open-settings` from app to extension, which older
  extensions ignore. The protocol version stays 1.

### D10. Restart the extension after the first permission

Contexts that were running when the permission was granted cannot use it (`review.md`). The background
therefore restarts the extension once, right after the user connects, and opens the settings page again
in the same window. Every store update restarts it the same way, so windows and workspaces are safe.
A restart closes the extension's own pages: a window that has nothing else first gets a new tab.
If the app still cannot be used after the restart, the page shows the reason; there is no second restart.
Rejected: a required permission (asks everyone), waiting for the worker to end (may take minutes).

### D11. Settings page

Groups in the order of use: general, Windows taskbar, sync, import, backups, export. Shared styles for
cards, buttons and switches live in one stylesheet instead of in each component. The taskbar section has
an illustration, always visible steps and one main action for each state.

### D12. Check all windows every second

The first version looked at the windows only after a message or a change of focus. When Windows showed a
title later than the extension reported it, nothing looked again, and the window stayed unnamed. Now a
title change of any window and a timer of one second start a new comparison, which also puts replaced
icons back.

Windows with the same title and position are now told apart by use: the extension adds the rank of each
window in the order of last use (`recent`, optional field), and Windows lists windows front to back. The
order only counts when all windows concerned are known on both sides and none is minimized, and when it
does not contradict windows that are already identified. If it was wrong, the window that has had focus
for 1.5 s corrects both. The status counts the windows that still wait.

### D13. One switch for all browsers, in the registry

`HKCU\Software\OpenWorkspaces Companion`, value `Mode`: absent (on), `off` or `quit`. Every copy reads it
twice a second; that needs no channel between processes and survives restarts.

- `off`: browser copies stay connected, restore all windows and tell the extension (`{type: "mode"}`).
- `quit`: browser copies tell the extension and end; the icon ends. A copy that a browser starts later does
  the same at once. The extension does not count this as a failure, and tries again when the browser is
  used, at most every 10 seconds, because nothing else tells it that the app was opened again.
- Opening the app (Start menu or setup) ends `quit`, but not `off`.

Rejected: stopping only the icon (the first version; the user had no control), turning off the extension's
setting from the app (each browser would have to be connected again by hand).

### D14. Browsers in the background are information, not a warning

The status compares running browser processes with visible browser windows. No notification, because
browsers keep running for good reasons, and no button to end them, because that can lose data. The app
cannot see the extension's version in a browser that is not connected.

### D15. Icons in a second Drive file

Versions before 1.4.0 write the sync document from the fields they know, so any field added there is lost.
They never touch `openworkspaces-icons.json`. Current versions write it when icons changed, and read it only
when the document has no writer stamp. The document stays the truth between current versions.
Rejected: a new document format (old versions would stop syncing without an explanation).

### D16. Keep the Google sign-in

The stored failures were `interaction_required` from Google's silent renewal. The request did not say which
account to renew, which Google cannot answer alone when the browser has several. It now sends `login_hint`
with the connected account. The session storage is empty after a restart of the extension, so the restart of
D10 carries the token in local storage until the extension runs again. Other restarts use the renewal.
A lost sign-in shows "!" on the toolbar button and a notice in the workspace list.

## Risks / Trade-offs

- [Google still asks for interaction, for example because the browser blocks its cookies] → the mark and the
  notice make it visible; signing in again is one click.
- [A wrong order of use gives two equal windows each other's name] → corrected by focus (D12).

- [Windows 11 hides new icons behind the arrow near the clock] → the setup says where to look, and a
  notification appears at the first connection.

- [An antivirus blocks the unsigned app] → the page shows "not connected", and nothing else is affected;
  signing is the follow-up.
- [The store questions the companion] → its purpose and the optional permission are explained in the
  listing; the extension works fully without it.
- [Window titles are visible to local programs and in screen sharing] → the workspace name becomes part
  of them; the setting's help text says so.
- [A browser update breaks matching] → windows stay unnamed instead of wrong; the CI scenario also runs
  weekly on current browsers.

## Test strategy

- Companion: unit tests for matching (from the POC, plus 125-200% scaling and several profiles),
  protocol, invalid input, install and uninstall on a temporary registry root.
- Extension: unit and integration tests for messages, versions, icons and reconnection with a fake
  companion; component tests for every state of the Advanced section; coverage gates as today.
- End-to-end on Windows: install, connect, label, 100+ title changes within the spec's time limit, turn
  off, kill and recover, uninstall; on Edge and Chromium in CI, on Brave and Chrome before the release.
- The real permission prompt is accepted through Windows UI Automation in CI, with the normal build.
- CI takes pictures of the setup, status window, icon menu and settings page for the visual review.
