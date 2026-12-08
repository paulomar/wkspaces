import type { WorkspaceMap } from '../domain/types';
import type { StorageArea } from '../ports/browser';
import type { Clock, IdGenerator } from '../shared/env';
import {
  MAX_AUTO_SNAPSHOTS,
  MAX_MANUAL_SNAPSHOTS,
  type SnapshotInfo,
  type SnapshotReason,
} from '../shared/messages';
import { Mutex } from '../storage/mutex';
import { AUX_KEYS } from '../storage/schema';

export { MAX_AUTO_SNAPSHOTS, MAX_MANUAL_SNAPSHOTS };
/** Automatic sync snapshots are taken at most this often. */
export const SYNC_SNAPSHOT_INTERVAL_MS = 60 * 60 * 1000;

export interface Snapshot extends SnapshotInfo {
  workspaces: WorkspaceMap;
}

/** Backups of all workspaces (`ow.snapshots`), newest first. */
export class SnapshotStore {
  private readonly mutex = new Mutex();

  constructor(private readonly deps: { local: StorageArea; clock: Clock; ids: IdGenerator }) {}

  private async readAll(): Promise<Snapshot[]> {
    const raw = await this.deps.local.get([AUX_KEYS.snapshots]);
    return (raw[AUX_KEYS.snapshots] as Snapshot[] | undefined) ?? [];
  }

  async list(): Promise<SnapshotInfo[]> {
    return (await this.readAll()).map(({ workspaces: _w, ...info }) => info);
  }

  /** Bytes the backups use in this browser's extension storage. */
  bytesInUse(): Promise<number> {
    return this.deps.local.getBytesInUse([AUX_KEYS.snapshots]);
  }

  async get(id: string): Promise<Snapshot | undefined> {
    return (await this.readAll()).find((s) => s.id === id);
  }

  /**
   * Stores a snapshot. Returns null when skipped (sync snapshots are rate limited). Keeps at most
   * ten automatic and ten manual snapshots, dropping the oldest of the same kind.
   */
  async add(reason: SnapshotReason, workspaces: WorkspaceMap): Promise<SnapshotInfo | null> {
    return this.mutex.run(async () => {
      const all = await this.readAll();
      const now = this.deps.clock.now();
      if (reason === 'sync') {
        const lastSync = all.find((s) => s.reason === 'sync');
        if (lastSync && now - lastSync.createdAt < SYNC_SNAPSHOT_INTERVAL_MS) return null;
      }
      const snapshot: Snapshot = {
        id: this.deps.ids.next(),
        createdAt: now,
        reason,
        workspaceCount: Object.keys(workspaces).length,
        workspaces: structuredClone(workspaces),
      };
      const manual = (s: Snapshot) => s.reason === 'manual';
      const next = [snapshot, ...all];
      const kept = [
        ...next.filter(manual).slice(0, MAX_MANUAL_SNAPSHOTS),
        ...next.filter((s) => !manual(s)).slice(0, MAX_AUTO_SNAPSHOTS),
      ].sort((a, b) => b.createdAt - a.createdAt);
      await this.deps.local.set({ [AUX_KEYS.snapshots]: kept });
      const { workspaces: _w, ...info } = snapshot;
      return info;
    });
  }
}
