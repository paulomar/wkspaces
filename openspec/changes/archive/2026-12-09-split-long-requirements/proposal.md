# Proposal: split-long-requirements

## Why

`openspec validate --all` reports two requirements whose text exceeds 500 characters
(`sync-engine` "Three-way merge per tab" and `workspace-management` "Create workspace from current
window"); `sync-engine` "Sync document" is close to the limit and bundles several behaviors too.
Each bundles several behaviors, which makes them harder to read and to trace to tests.

## What Changes

- `sync-engine`: "Sync document" is replaced by "Sync document contents"; tombstones move to a new
  "Deletion tombstones" requirement and icon rules to a new "Icons in the sync document"
  requirement. Existing scenarios move with them, unchanged.
- `sync-engine`: "Three-way merge per tab" is replaced by "Three-way field merge", "Added and
  removed tabs in a merge" and "Tab order after a merge". Existing scenarios move unchanged; the
  order requirement gains one scenario ("Reorder on one device, add on the other") describing
  current, already-tested behavior, since none of the existing scenarios covers it.
- `workspace-management`: "Create workspace from current window" is replaced by "Create a named workspace" (name rule
  and bound-window case); the empty-window case moves to "Create in a window without tabs" and the
  import question to "Import question on create". Existing scenarios move with them, unchanged.
- No behavior changes: every SHALL statement and scenario is preserved; only grouping changes
  (plus the one order scenario above).

Out of scope: code, tests, UI, docs outside `openspec/`, and any other spec wording.
No change has to be merged before this one.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sync-engine`: "Sync document" and "Three-way merge per tab" each split into three
  requirements (no behavior change).
- `workspace-management`: "Create workspace from current window" split into three requirements
  (no behavior change).

## Impact

Only `openspec/specs/sync-engine/spec.md` and `openspec/specs/workspace-management/spec.md` (on
archive). No code, tests or release; no version bump or tag (specs-only maintenance).
