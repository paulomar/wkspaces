# Proposal: taskbar-companion-app

## Why

In the Windows taskbar preview and Alt+Tab, windows of different workspaces look alike. The proof of
concept (`docs/research/taskbar-helper.md`) showed that a small companion app can put the workspace name
and icon there reliably on Brave, Edge and Chrome, and the user approved the result.

## What Changes

- **OpenWorkspaces Companion**, an optional Windows app without a window of its own. The browser starts
  it when needed, and it shows `<workspace> · <page title>` and the workspace icon on each window.
- A new **Advanced** section in the settings page, on Windows only: turn it on, download the app, see
  whether it is connected. Off by default.
- The extension asks for permission to talk to the app only when the option is turned on.
- One small file installs the app for the current user, without administrator rights, and it can be
  removed in Windows Settings.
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

## Impact

- New `companion/` (C#), background service, device settings, settings page, both locales.
- New **optional** permission `nativeMessaging`; people who do not use the option are not asked.
- CI gets a Windows job. The privacy policy and the store answers are updated.
