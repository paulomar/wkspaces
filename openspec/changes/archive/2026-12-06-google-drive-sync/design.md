# Design

## Context

v0.4.0 (docs/ARCHITECTURE.md): `SyncEngine` with a `SyncProvider` port (`read` returns doc and
revision; `write(doc, expectedRevision)` throws `SyncConflictError`), `StateApplier` with live
apply, first-connect modes, debounced push via `requestSync`. Nothing connects a provider yet.
Constraints: `chrome.identity.getAuthToken` only works in Google Chrome, and the "Chrome
extension" OAuth client type is Chrome-only; Edge and Brave need the generic web flow. MV3 alarms
fire at most every 30 s. Motivation: see proposal.md - Why.

## Goals / Non-Goals

**Goals:** one sign-in flow for Chrome, Edge and Brave; minimal Drive scope; propagation in tens
of seconds with a handful of requests per minute; fully testable without Google.

**Non-Goals:** other providers, push notifications, encryption.

## Decisions

### D1. OAuth: implicit flow via `launchWebAuthFlow`
URL `https://accounts.google.com/o/oauth2/v2/auth?client_id&redirect_uri=<identity.getRedirectURL()>
&response_type=token&scope=drive.file email&prompt=...`; the token and `expires_in` are parsed from
the redirect fragment and kept in `chrome.storage.session` (`ow.syncToken`). Silent renewal:
same flow with `interactive: false` and `prompt=none`; failure -> `auth-required` state.
The client ID comes from `import.meta.env.WXT_GOOGLE_CLIENT_ID` or `ow.syncConfig.clientId`.
New `identity` port (`launchWebAuthFlow`, `redirectUrl`).
*Rejected:* `getAuthToken` (Chrome only); authorization code + refresh token (Google requires a
client secret for web clients, which cannot be kept secret in an extension).

### D2. Drive client and provider (`src/sync/google/`)
`DriveClient(fetch, tokenSource, baseUrl)` with the few v3 calls needed: find/create folder
(`mimeType=folder`, name `OpenWorkspaces`, not trashed), find/create file in it, get metadata
(`id,version`), download (`alt=media`), multipart create, media update, `about?fields=user`.
A 401 triggers one silent token renewal and a retry. `GoogleDriveProvider` implements
`SyncProvider`: `read` -> `{ doc, revision: version }`; `write` re-reads the version and throws
`SyncConflictError` when it differs from the expected one, then uploads (Drive offers no
conditional update; the remaining race window is one request long and the next sync merges
anything that slipped through). File/folder ids are cached in `ow.syncConfig`.
*Rejected:* one file per workspace (more requests per sync, more partial-failure states).

### D3. SyncController (`src/background/sync-controller.ts`)
Owns `ow.syncConfig = { provider: 'google-drive' | null, clientId?, endpoint?, account?,
fileId?, folderId?, liveApply: true }` and wires the engine:
- `status()` for the UI: `{ clientIdAvailable, connected, account, lastSyncAt, lastError,
  authRequired, liveApply, pendingIds }`.
- `connect()` -> interactive sign-in, account lookup, remote probe; returns `needs-choice` when
  both sides have workspaces, else runs the first sync (merge).
- `completeConnect(mode)`, `syncNow()`, `disconnect()` (clears token, config and engine state).
- `reauthorize()` (interactive sign-in, then sync).
- Scheduling: alarm `ow.sync` every 0.5 min -> `checkRemote()` (metadata only; full sync when the
  version differs from the stored revision); `onStartup` and focus changes (throttled to 10 s)
  call `checkRemote()`; `ow.workspaces` changes call `engine.requestSync()` (2 s debounce).
On service-worker start, the controller restores the provider from the config.
`endpoint` (Drive base URL) exists for tests: allowed only for `http://127.0.0.1:*` or
`http://localhost:*`, and then auth is a fixed test token, so production builds cannot be pointed
at arbitrary servers.

### D4. Deferred apply (engine)
`SyncEngine.sync({ defer })`: `defer(wsId)` tells whether an open workspace must wait. For such
workspaces whose merged session differs from local, the local workspace is kept, the base entry
for it is set to the local version (so the unapplied remote edits are not seen as local
reversions), the merged doc (with the remote edits) is still written, and the id is recorded in
`ow.sync.pending`. `applyPending(id)` re-runs a sync with that workspace forced live. The
controller passes `defer` when `liveApply` is false. Launcher view gains `updateAvailable`.

### D5. Latency and cost
Push: debounce 2 s + metadata + upload (~3 requests, < 2 s). Pull: <= 30 s (alarm) + download;
faster when the user focuses a window. Idle cost: 2 metadata requests per minute per device,
far below Drive quotas. Documented in docs/ARCHITECTURE.md.

### D6. UI
Settings "Sync" section states: no client ID (help + client ID field), disconnected (Connect),
wizard (three choices with explanations), connected (account, last sync, error, Sync now,
Disconnect, live-apply toggle), auth required (Sign in again). Launcher row: "Update available"
pill + Apply button.

## Test strategy
- **Unit:** token redirect parsing and auth URL; Drive client requests against the fake Drive
  (folder/file creation, versioning, 401 retry); provider conflict detection.
- **Integration:** controller with fake Drive + fake identity: connect flows (empty/new
  browser/both sides -> wizard modes), auth-required and reauthorize, scheduling (alarm check
  only downloads on version change, focus throttling), disconnect; deferred apply and Apply.
- **Component:** sync settings states and wizard; launcher pending indicator.
- **E2E (Chromium, Edge, Brave):** fake Drive served by the E2E server; two browser profiles
  ("devices") connect, wizard merge, change on one appears on the other via alarm/focus check;
  confirm-before-apply mode shows Update available and Apply updates the window.

## Risks / Trade-offs
- [Implicit flow tokens last 1 h] -> silent renewal; worst case one interactive sign-in.
- [Drive has no conditional writes] -> version check right before upload plus merge on the next
  cycle; data from a lost race is merged later, never silently dropped locally.
- [Polling cost] -> metadata-only checks.
- [Test endpoint in production code] -> restricted to loopback URLs.

## Migration Plan
New keys only; no schema change. Permissions added (`identity`, `alarms`, googleapis host):
browsers ask the user to accept them on update of a packed extension; unpacked installs reload.
