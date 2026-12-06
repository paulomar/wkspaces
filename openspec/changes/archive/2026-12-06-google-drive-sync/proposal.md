# Proposal

## Why

The sync core (v0.4.0) merges safely but has no storage backend, so workspaces still stay on one
browser. Google Drive is the first provider the product owner chose: a visible folder in the
user's own Drive, no server of ours, and access limited to files the extension creates. With it,
installing OpenWorkspaces in Chrome, Edge or Brave on any machine and connecting the same Google
account makes every workspace available everywhere within seconds.

Requires `sync-engine-core` (merged, v0.4.0).

## What Changes

- **Google sign-in** with `chrome.identity.launchWebAuthFlow` (works in Chrome, Edge and Brave),
  scope `drive.file`, silent token renewal, "sign in again" when renewal fails.
- **Google Drive provider**: folder `OpenWorkspaces` and file `openworkspaces-sync.json` in the
  user's Drive; compare-and-swap writes using the file version.
- **Sync settings section**: connect (with the first-connect wizard: merge, keep remote, keep
  local), status (account, last sync, error), sync now, disconnect, and the choice between
  applying remote changes to open workspaces automatically (default) or after confirmation.
- **Low-latency scheduling**: push 2 s after local changes; pull check every 30 s via alarms
  (one small metadata request), on startup and when a window gains focus.
- **Confirm-before-apply mode**: remote changes to an open workspace wait with an "Update
  available" indicator and an Apply action in the launcher.
- OAuth client ID from the build (`WXT_GOOGLE_CLIENT_ID`) or entered in settings; setup guide in
  `docs/SETUP.md`.

## Capabilities

### New Capabilities
- `google-drive-sync`: account connection, Drive storage, wizard, status, scheduling.

### Modified Capabilities
- `sync-engine`: deferred application of remote changes to open workspaces.
- `workspace-launcher`: "Update available" indicator with Apply.

## Out of Scope

- Other providers (the provider port allows them later).
- Encryption, shared/team folders, Drive folders created by the user outside the extension.
- Server-push notifications from Drive (polling is used).

## Impact

- Permissions: `identity`, `alarms`; host permission `https://www.googleapis.com/*`.
- Code: `src/sync/google` (auth, Drive client, provider), `src/background` (sync controller,
  scheduling), settings and launcher UI, locales, `docs/SETUP.md`.
- Storage: `ow.syncConfig` (local), token in session storage.
- Tests: fake Drive (shared by unit/integration tests and the E2E server); two-device E2E.
