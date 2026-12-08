# Proposal

## Why

v1.4.0 testing showed workspace icons reverting to the app icon a few seconds after being chosen.
The cause was a second browser (Chrome, kept running in the background by its "Open Gemini in
Chrome" helper) with an older OpenWorkspaces loaded: its merge rebuilds workspaces field by field,
drops `icon`, and writes the document back. The v1.4.0 merge reads a missing icon as "changed back
to the app icon", so the user's choice is undone on every sync. The user could not see that another
browser was syncing at all. Testing also showed that the selection checkboxes in the manage view
are confusing: nothing links them to bulk delete, and they look like they apply to the icon and
color controls next to them.

## What Changes

- **Icons survive older devices:** a workspace without an icon field in the sync document means
  "this device does not know about icons", not "reset". Merging keeps the other side's icon.
  Choosing "App icon" after another style stores an explicit `app` value, so a real reset still
  syncs. Icon values this version does not know are kept unchanged (shown as the app icon), so a
  newer version's icons are not erased either.
- **Older device warning:** each document written by this version carries a writer stamp
  (extension version and time). When the remote document was written by a device without the
  stamp (v1.4.0 or older), the sync section of the settings page warns that a browser with an older
  OpenWorkspaces version is syncing and asks to update or close it, with the time it was seen.
- **Select mode in Manage:** the selection checkboxes and the delete-selected action are hidden
  until the user clicks "Select". Select mode shows the checkboxes, "Delete (N)" and "Cancel";
  leaving it clears the selection. The rest of the manage view is unchanged.

Out of scope:
- Detecting which browser or computer the older device is (the document has no device names).
- Preventing older versions from writing (they cannot be changed).
- Other bulk actions on the selection (only delete, as today).

Depends on: v1.4.0 (`workspace-tab-icon`) merged. Released as v1.4.1.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `sync-engine`: "Sync document" changes how a missing or unknown icon is merged and adds the
  writer stamp.
- `google-drive-sync`: "Sync status and controls" adds the older-device warning.
- `workspace-launcher`: "Manage view" hides checkboxes and bulk delete behind a Select mode.

## Impact

- Domain: `normalizeIcon` keeps `app`; new `mergeIcon` rule in `domain/sync/merge.ts`; raw icon
  values are preserved through sync; `setWorkspaceIcon` stores `app` when resetting a set icon.
- Sync: `SyncDoc.writer?`, set only when writing; ignored by document comparisons; engine state
  records when an unstamped remote document was seen; `SyncStatus` exposes it.
- UI: `SyncSettings.svelte` warning; `ManageWorkspaces.svelte` Select mode; locales en + pt-BR.
- Docs: PRODUCT.md, ARCHITECTURE.md, README, CHANGELOG 1.4.1.
