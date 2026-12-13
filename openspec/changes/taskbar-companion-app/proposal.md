# Proposal: taskbar-companion-app

## Why

In the Windows taskbar preview and Alt+Tab, windows of different workspaces look alike. The proof of
concept (`docs/research/taskbar-helper.md`) showed that a small companion app can put the workspace name
and icon there reliably on Brave, Edge and Chrome, and the user approved the result.

## What Changes

- **OpenWorkspaces Companion**, an optional Windows app. The browser starts it when needed, and it shows
  `<workspace> · <page title>` and the workspace icon on each window.
- An **icon near the clock** tells whether the app is connected and to which browsers, and opens a status
  window, the extension's settings and the removal.
- One small file installs the app for the current user, without administrator rights. The **installer**
  explains what the app is, that it belongs to the extension, what it changes and what to do next.
- A **redesigned settings page**: clear groups, one visual style, and a section "Windows taskbar" that
  explains the app and guides through installing and connecting it. Off by default, on Windows only.
- The extension asks for permission to talk to the app only when the user connects it, and **connects
  without a manual reload** (see `review.md`).
- The app can be **turned off and on, or quit**, from its icon, for all browsers; the choice survives restarts.
  Its status also lists browsers that run in the background without any window.
- **Icons are safe from old versions**: a browser with an outdated extension can no longer remove workspace
  icons from Google Drive, and the warning about it says what to do.
- **Google sign-in lasts longer**: the silent renewal names the connected account, a restart of the extension
  keeps the sign-in, and a lost sign-in is visible on the toolbar button and in the workspace list.
- Extension and app agree on a protocol version, so they can be updated at different times.
- The app has its own releases (`companion-v1.0.0`), built by CI. The extension is released as v1.6.0.

### Out of scope

- macOS and Linux, a separate taskbar button per workspace, and automatic updates of the app.
- Signed releases: the free signing request (SignPath Foundation) is prepared here; using it is a later
  change, because approval is not guaranteed.
- Merging the proof of concept branch: its code is a reference.

`prepare-public-repository` and the code of `publish-chrome-web-store` (v1.5.0) must be merged before
this one. The store review does not have to be finished.

## Capabilities

### New Capabilities

- `taskbar-companion`: workspace identity in the Windows taskbar and Alt+Tab, its setup and its limits.

### Modified Capabilities

- `release`: companion app releases.
- `settings-page`: groups and visual style of the page.
- `google-drive-sync`: renewal, visible sign-in problems, older device warning, second file for icons.
- `sync-engine`: icons restored after an older device removed them.

## Impact

- New `companion/` (C#), background service, device settings, settings page, both locales.
- New **optional** permission `nativeMessaging`; people who do not use the option are not asked.
- CI gets a Windows job. The privacy policy and the store answers are updated.
