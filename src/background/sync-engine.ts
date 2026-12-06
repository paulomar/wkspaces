import { fromSyncDoc, pruneDoc, sameDoc, toSyncDoc, type SyncDoc } from '../domain/sync/document';
import { mergeDocs } from '../domain/sync/merge';
import type { StorageArea } from '../ports/browser';
import type { Clock } from '../shared/env';
import { Mutex } from '../storage/mutex';
import type { Repository } from '../storage/repository';
import { AUX_KEYS } from '../storage/schema';
import { Debouncer } from './debouncer';
import type { StateApplier } from './state-applier';

/** Thrown by a provider when the remote revision differs from the expected one. */
export class SyncConflictError extends Error {
  constructor() {
    super('The remote document changed');
    this.name = 'SyncConflictError';
  }
}

/** Storage backend for the shared document (Google Drive, tests...). */
export interface SyncProvider {
  readonly id: string;
  read(): Promise<{ doc: SyncDoc | null; revision: string | null }>;
  /** Writes `doc` if the remote revision is still `expectedRevision`; else SyncConflictError. */
  write(doc: SyncDoc, expectedRevision: string | null): Promise<{ revision: string }>;
}

/** First connection (no base): merge both sides, take the remote, or push the local data. */
export type FirstSyncMode = 'merge' | 'replace-local' | 'upload-local';

export interface SyncState {
  base: SyncDoc | null;
  revision: string | null;
  lastSyncAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
}

export type SyncResult =
  | { status: 'disconnected' }
  | { status: 'ok'; changedLocal: boolean; pushed: boolean }
  | { status: 'error'; message: string };

export const MAX_SYNC_ATTEMPTS = 3;

const EMPTY_STATE: SyncState = {
  base: null,
  revision: null,
  lastSyncAt: null,
  lastError: null,
  lastErrorAt: null,
};

export interface SyncEngineDeps {
  local: StorageArea;
  repo: Repository;
  applier: StateApplier;
  clock: Clock;
  debounceMs?: number;
}

/** Synchronizes local workspaces with a provider through three-way merges. */
export class SyncEngine {
  private provider: SyncProvider | null = null;
  private readonly mutex = new Mutex();
  private readonly requests: Debouncer;

  constructor(private readonly deps: SyncEngineDeps) {
    this.requests = new Debouncer(deps.debounceMs ?? 2000);
  }

  get connected(): boolean {
    return this.provider !== null;
  }

  setProvider(provider: SyncProvider | null): void {
    this.provider = provider;
  }

  async readState(): Promise<SyncState> {
    const raw = await this.deps.local.get([AUX_KEYS.sync]);
    return { ...EMPTY_STATE, ...((raw[AUX_KEYS.sync] as Partial<SyncState> | undefined) ?? {}) };
  }

  private async writeState(patch: Partial<SyncState>): Promise<void> {
    const next = { ...(await this.readState()), ...patch };
    await this.deps.local.set({ [AUX_KEYS.sync]: next });
  }

  /** Forgets the base (next sync is a first connection). */
  async reset(): Promise<void> {
    await this.mutex.run(() => this.deps.local.set({ [AUX_KEYS.sync]: EMPTY_STATE }));
  }

  /** Debounced sync after local changes; skipped when nothing changed since the last sync. */
  requestSync(): void {
    if (!this.provider) return;
    this.requests.schedule('sync', async () => {
      const [state, current] = await Promise.all([this.readState(), this.deps.repo.read()]);
      const local = toSyncDoc(current.workspaces, state.base, this.deps.clock.now());
      if (state.base && sameDoc(local, state.base)) return;
      await this.sync();
    });
  }

  hasPendingWork(): boolean {
    return this.requests.hasPendingWork();
  }

  flush(): Promise<void> {
    return this.requests.flush();
  }

  /** One full cycle: read, merge, apply locally, write back (retrying on conflicts). */
  sync(options: { mode?: FirstSyncMode } = {}): Promise<SyncResult> {
    return this.mutex.run(async () => {
      const provider = this.provider;
      if (!provider) return { status: 'disconnected' };
      const { clock, applier } = this.deps;
      const state = await this.readState();
      const mode: FirstSyncMode = state.base ? 'merge' : (options.mode ?? 'merge');
      let changedLocal = false;
      try {
        for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt++) {
          const remote = await provider.read();
          const now = clock.now();
          let merged: SyncDoc | null = null;
          const result = await applier.apply(
            (current) => {
              const local = toSyncDoc(current, state.base, now);
              if (mode === 'upload-local' || !remote.doc) merged = local;
              else if (mode === 'replace-local') merged = pruneDoc(remote.doc, now);
              else merged = pruneDoc(mergeDocs(state.base, local, remote.doc), now);
              return fromSyncDoc(merged);
            },
            mode === 'replace-local' ? 'replace' : 'sync',
          );
          changedLocal ||= result.changed;
          const doc = merged as unknown as SyncDoc;
          if (remote.doc && sameDoc(doc, remote.doc)) {
            await this.writeState({
              base: doc,
              revision: remote.revision,
              lastSyncAt: now,
              lastError: null,
              lastErrorAt: null,
            });
            return { status: 'ok', changedLocal, pushed: false };
          }
          try {
            const { revision } = await provider.write(doc, remote.revision);
            await this.writeState({
              base: doc,
              revision,
              lastSyncAt: now,
              lastError: null,
              lastErrorAt: null,
            });
            return { status: 'ok', changedLocal, pushed: true };
          } catch (error) {
            if (!(error instanceof SyncConflictError)) throw error;
          }
        }
        throw new Error('The remote document keeps changing; try again later');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await this.writeState({ lastError: message, lastErrorAt: clock.now() });
        return { status: 'error', message };
      }
    });
  }
}
