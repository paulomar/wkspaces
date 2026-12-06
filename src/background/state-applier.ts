import { sameSession } from '../domain/tabs';
import type { WorkspaceMap } from '../domain/types';
import { sameWorkspaces } from '../domain/sync/document';
import type { SnapshotReason } from '../shared/messages';
import type { Repository } from '../storage/repository';
import type { SnapshotStore } from './snapshot-store';
import type { WindowBinder } from './window-binder';

/**
 * Applies an external change of the workspace set (sync, import, restore) to local state and to
 * the windows of open workspaces, with a backup of the previous state.
 */
export class StateApplier {
  constructor(
    private readonly deps: { repo: Repository; binder: WindowBinder; snapshots: SnapshotStore },
  ) {}

  /**
   * Runs `transform` on the freshest local workspaces inside the repository mutex. Captures of
   * bound windows are flushed, then paused until their windows reflect the result.
   */
  async apply(
    transform: (current: WorkspaceMap, open: ReadonlySet<string>) => WorkspaceMap,
    reason: SnapshotReason,
  ): Promise<{ changed: boolean }> {
    const { repo, binder, snapshots } = this.deps;
    await binder.flush();
    const open = await binder.liveBindings();
    const windows = [...open.values()];
    binder.pauseCapture(windows);
    try {
      let before: WorkspaceMap = {};
      let after: WorkspaceMap = {};
      await repo.mutate((s) => {
        before = s.workspaces;
        after = transform(s.workspaces, new Set(open.keys()));
        if (sameWorkspaces(before, after)) return s;
        const bindings = Object.fromEntries(
          Object.entries(s.device.bindings).filter(([, id]) => after[id]),
        );
        return { ...s, workspaces: after, device: { ...s.device, bindings } };
      });
      if (sameWorkspaces(before, after)) return { changed: false };
      await snapshots.add(reason, before);
      for (const [wsId, windowId] of open) {
        const next = after[wsId];
        const previous = before[wsId];
        if (next && (!previous || !sameSession(previous, next)))
          await binder.applySession(windowId, next);
      }
      return { changed: true };
    } finally {
      binder.resumeCapture(windows);
    }
  }
}
