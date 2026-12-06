# Design

## Context

v0.3.0 (docs/ARCHITECTURE.md): single-writer `Repository` over `ow.workspaces`/`ow.device`,
`WindowBinder` capturing bound windows (debounced) with stable tab/group IDs, schema v2
(`SavedTab { id, url, title, pinned, groupId }`, `SavedGroup`). The window of an open workspace is
its source of truth: any change to its saved tabs that is not reflected in the window would be
overwritten by the next capture. Motivation: see proposal.md - Why.

## Goals / Non-Goals

**Goals:** no lost edits across devices; deterministic, pure, property-tested merge; one
mechanism to apply external changes (sync, import, restore) to local state and live windows;
provider-agnostic engine with optimistic concurrency.

**Non-Goals:** real provider, UI for sync, banner mode, encryption, CRDT-level ordering.

## Decisions

### D1. Sync document (`src/domain/sync/document.ts`)
```
SyncDoc       = { format: 1, workspaces: { [id]: SyncWorkspace }, deleted: { [id]: time } }
SyncWorkspace = Workspace & { removedTabs: { [tabId]: time } }
```
`toSyncDoc(workspaces, base, now)` derives tombstones from the base: workspaces/tabs in the base
but missing locally get `now` (existing tombstones keep their time); tombstones older than 30 days
are pruned. `fromSyncDoc(doc)` returns a normalized `WorkspaceMap`.
*Rejected:* tombstones in local storage on every delete (touches every domain op and needs a
schema migration; deriving from the base is equivalent once a base exists).

### D2. Three-way merge (`src/domain/sync/merge.ts`)
`mergeDocs(base | null, local, remote)`:
- `deleted` = union (latest time). Workspaces in `deleted` are dropped (delete wins).
- Workspace only on one side -> kept. On both -> `mergeWorkspace(B, L, R)`:
  - scalar fields (`name`, `color`, `sortKey`) with `pick3(b, l, r)`: unchanged side yields the
    other; both changed -> side with the larger `updatedAt` (ties: local).
  - `removedTabs` = union. Tab ids = union minus removed, except a tab removed on one side but
    changed vs base on the other is kept (edit wins) and its tombstone dropped.
  - tab fields (`url`, `title`, `pinned`, `groupId`) with `pick3` against the base tab.
  - order: primary = side that reordered the common tabs vs base (both -> latest side); the other
    side's new tabs are inserted after their nearest preceding tab already placed.
  - groups: union by id with field `pick3`; then `normalizeSession` (pinned first, contiguous
    groups, empty groups dropped).
  - `createdAt` = min, `updatedAt` = max.
Without a base every field conflict resolves by `updatedAt` and nothing counts as removed except
by tombstones. *Rejected:* last-writer-wins per workspace (loses concurrent tab edits); full CRDT
(heavier format, harder to inspect in a visible Drive file).

### D3. StateApplier (`src/background/state-applier.ts`)
`apply(transform, reason)`: pauses binder capture for all bound windows, runs
`repo.mutate(s => transform(s.workspaces))` (so the transform sees the freshest local data), drops
bindings of deleted workspaces, takes a snapshot of the previous workspaces when anything changed
(per D5 policy), then calls `binder.applySession` for open workspaces whose session changed, and
resumes capture. Used by sync, JSON import and snapshot restore.

### D4. `WindowBinder.applySession(windowId, session)`
Inside the tab mutex: pair live web tabs with target tabs (existing id map first, then
`matchTabs` by URL); close unpaired syncable tabs; create missing tabs; navigate changed URLs; set
pinned state; move tabs into target order after the launcher tab; ungroup tabs whose target group
is null; group members per target group (reusing the mapped live group) and update title, color,
collapsed; update the tab/group id maps. Best effort per operation. Non-syncable tabs are left in
place. New port method `tabs.ungroup`. `pauseCapture(windowIds)` / `resumeCapture(windowIds)`
suppress captures (resume schedules one).

### D5. Snapshots (`src/background/snapshot-store.ts`, key `ow.snapshots`)
`Snapshot = { id, createdAt, reason: manual|sync|import|restore, workspaceCount, workspaces }`.
Automatic (`sync`, `import`, `restore`): at most 10 kept; `sync` at most once per hour. Manual:
at most 10. Restore = `StateApplier.apply(() => snapshot.workspaces, 'restore')`.
*Rejected:* storing diffs (complex, small payloads anyway).

### D6. JSON export/import (`src/domain/sync/portable.ts`)
Export `{ format: "openworkspaces-export", version: 1, exportedAt, workspaces: Workspace[] }`.
Import parses and sanitizes (ids/name required; URLs must be syncable; invalid colors -> default,
invalid group colors -> grey; then `normalizeSession`) or throws `invalid-file`. Merge mode =
`mergeDocs(null, localDoc, fileDoc)`; replace mode = file workspaces. Both through StateApplier
(reason `import`).

### D7. SyncEngine (`src/background/sync-engine.ts`, key `ow.sync`)
```
SyncProvider = { id; read(): Promise<{ doc: SyncDoc | null; revision: string | null }>;
                 write(doc, expectedRevision): Promise<{ revision }> /* throws SyncConflict */ }
SyncState    = { base: SyncDoc | null; revision: string | null; lastSyncAt; lastError }
```
`sync({ mode })`: read remote; StateApplier transform: `fromSyncDoc(merge(base,
toSyncDoc(current, base), remote))` (or remote/local only for replace/upload modes), keeping the
merged doc; write when it differs from the remote (expected revision), retry on conflict (3x);
store base/revision. Serialized by a mutex. `requestSync()` debounces 2 s; app calls it on
`ow.workspaces` changes caused by the user (not by the engine's own apply). `setProvider(null)`
disables. Provider failures record `lastError` and leave local data untouched.

## Test strategy
- **Unit (domain):** document derivation and pruning; merge cases from the spec; fast-check
  properties: `merge(b, x, x) ~ x`, `merge(b, b', b) = b'` for one-sided changes, symmetry of
  content for non-conflicting edits, invariants always hold, no tab id duplicated; portable
  parse/sanitize.
- **Integration (fake browser, in-memory provider shared by two harnesses = two devices):**
  convergence, conflict retry, provider errors, first-connect modes, push after local change,
  live apply to open windows (open/close/navigate/reorder/pin/group, internal pages kept),
  snapshots policy, restore and import through StateApplier.
- **Component:** settings backups list/restore/create, export/import (merge/replace confirm,
  invalid file).
- **E2E (Chromium, Edge, Brave):** export then import (merge) after deleting a workspace; manual
  backup and restore; restore that changes an open workspace updates its window.

## Risks / Trade-offs
- [Large windows applied live cause tab churn] -> only the differences are applied.
- [Clock skew between devices] -> only affects conflicting fields; edits are never dropped.
- [Capture racing an apply] -> capture paused for bound windows during apply (D3).
- [Storage growth from snapshots] -> 20 snapshots max of small JSON.

## Migration Plan
No schema change; new keys default when absent.
