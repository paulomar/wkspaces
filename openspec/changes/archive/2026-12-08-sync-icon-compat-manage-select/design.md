# Design: sync-icon-compat-manage-select

## Context

v1.4.0 stores `Workspace.icon?` (absent = app icon) and merges it with
`pick3(base ?? 'app', local ?? 'app', remote ?? 'app')`. Versions before 1.4.0 rebuild workspaces
field by field in `mergeWorkspace`, so a merge on such a device writes the document without
`icon`. Field evidence (2026-12-08, user's Brave profile): revisions 870-873 written by Brave
carried icons, revision 874 was written by a background Chrome with an older build and carried
none, and Brave's next sync (875) removed every icon locally. Nothing in the UI showed that
another browser was syncing.

The manage view (v1.2.0) shows a selection checkbox on every row next to the icon, color and name
controls; the only action using the selection is "Delete (N)".

## Goals / Non-Goals

**Goals:**
- An older device can never erase or reset icons.
- A deliberate reset to the app icon still syncs.
- The user learns when an older device is syncing.
- Checkboxes appear only when the user wants to select workspaces for deletion.

**Non-Goals:**
- Naming the older device, blocking it, or migrating it remotely.
- Other bulk actions.

## Decisions

### D1. Missing icon = no information; explicit `app` = reset
- `normalizeIcon('app')` returns `'app'` (previously undefined). Display treats absent, `app` and
  unknown values as the app icon (`resolveIcon` unchanged in behavior).
- `setWorkspaceIcon(map, id, null | 'app')`: when the workspace has an icon, stores `icon: 'app'`;
  when it has none, nothing changes (no write).
- Merge: `mergeIcon(base, local, remote, preferLocal)`:
  - `local` absent -> `remote`; `remote` absent -> `local` (an absent side never wins);
  - both present -> `pick3(base?.icon, local, remote, preferLocal)` (absent base = no base).
- Rejected: a schema flag on the document ("supports icons") - an older device drops unknown
  top-level fields too, so the flag would vanish exactly when needed; bumping the sync format -
  older devices would stop syncing entirely instead of only losing icons.

### D2. Raw icon values are preserved through sync
`fromSyncDoc` keeps any string icon up to 64 characters as is (unknown values from a newer version
survive a round trip through this device); longer or non-string values are dropped. Validation
stays at the input boundary (`workspace.setIcon`) and in `parseExport` (files are sanitized as
today). UI code resolves icons with `splitIcon`/`resolveIcon`, which read unknown values as the
app icon.

### D3. Writer stamp and older-device warning
- `SyncDoc.writer?: { version: string; at: number }` is added by the engine to the document it
  writes (`provider.write`). It is not part of `toSyncDoc`, the stored base, or comparisons:
  `sameDoc` ignores `writer`, so a stamp never causes a write by itself.
- After `provider.read()`, when the remote document exists, has no `writer`, and its revision
  differs from the revision this device stored at its last sync, the engine records
  `olderWriterSeenAt = now` in its state; a stamped remote document written by another device
  (different revision) clears it; reading back this device's own write keeps it. The revision
  check avoids a false warning right after upgrading (the unstamped document was this device's own
  last write).
- `SyncStatus.olderDeviceSeenAt: number | null`, reported for 24 hours after the last sighting
  (`OLDER_DEVICE_WARNING_MS`), so the warning does not vanish as soon as this device rewrites; `SyncSettings.svelte` shows a warning block
  (`sync-older-device`) with the time and the advice to update or quit the other browser
  (including browsers running in the background).
- The extension version comes from `chrome.runtime.getManifest().version`, injected into
  `SyncEngine` deps (tests pass a fixed value).
- Known effect: while an older device keeps syncing, the two devices rewrite the document on their
  sync triggers (the older one drops icons, this one restores them). This is bounded by the
  existing triggers (local changes, alarms, focus) and ends when the older device is updated; the
  warning tells the user to do so.

### D4. Select mode in Manage
- `ManageWorkspaces.svelte` gets `selecting` state. Toolbar: sort selector, "Select"
  (`manage-select-mode`) and Done. In select mode: checkboxes (`manage-select`, unchanged test id),
  "Delete (N)" (`manage-delete`) and "Cancel" (`manage-select-cancel`); the confirmation block is
  unchanged. Cancel, Done and a successful delete leave select mode and clear the selection.
  Escape in select mode leaves select mode first (then Manage, as today).
- Rejected: per-row trash buttons (loses bulk delete); keeping checkboxes with a hint text (still
  suggests they apply to icon/color edits).

## Risks / Trade-offs

- [Ping-pong writes while an older device syncs] -> bounded, visible through the warning (D3).
- [An older device can still reset other fields it knows] -> unchanged, normal merge rules.
- [Workspaces that had an icon reset in v1.4.0 store absent, not `app`] -> they show the app icon
  as before; only future resets store `app`.

## Test strategy

- Unit: `normalizeIcon('app')`; `setWorkspaceIcon` reset stores `app` / no-op when absent;
  `mergeIcon` table (absent local/remote, both present with/without base, explicit `app`);
  old-client simulation: a merge where the remote document is the base minus all `icon` fields
  keeps local icons; unknown icon survives `toSyncDoc`/`fromSyncDoc`; `sameDoc` ignores `writer`.
- Integration (sync engine with memory provider): writes carry `writer`; an unstamped remote
  written by "another device" (different revision) sets `olderDeviceSeenAt`; a stamped one clears
  it; the device's own unstamped last write does not; full scenario from the field evidence
  (icons on A, old device rewrites without icons, A syncs -> icons kept and rewritten).
- Component: SyncSettings warning shown/hidden; Manage select mode (hidden by default, Select,
  Delete count, Cancel clears, Escape order).
- E2E: `manage.spec.ts` bulk delete and `tab-icon.spec.ts` use Select; sync E2E: a document
  rewritten without icons by the fake Drive (simulated older device) keeps icons on the device and
  shows the warning.
