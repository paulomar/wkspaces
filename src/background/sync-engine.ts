import { fromSyncDoc, pruneDoc, sameDoc, toSyncDoc, type SyncDoc } from '../domain/sync/document';
import { mergeDocs } from '../domain/sync/merge';
import { sameSession } from '../domain/tabs';
import type { WorkspaceMap } from '../domain/types';
import type { StorageArea } from '../ports/browser';
import type { Clock } from '../shared/env';
import { Mutex } from '../storage/mutex';
import type { Repository } from '../storage/repository';
import { AUX_KEYS } from '../storage/schema';
import type { FirstSyncMode } from '../shared/messages';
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
  /** Workspace icons kept where versions before icons do not write: workspace id -> icon. */
  readIcons?(): Promise<Record<string, string>>;
  writeIcons?(icons: Record<string, string>): Promise<void>;
}

/** An older device that still writes is seen again within this time: the warning stays. */
export const OLDER_WRITER_GONE_MS = 10 * 60 * 1000;

/** First connection (no base): merge both sides, take the remote, or push the local data. */
export type { FirstSyncMode };

export interface SyncState {
  base: SyncDoc | null;
  revision: string | null;
  lastSyncAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
  /** Error class name of the last failure (e.g. AuthRequiredError). */
  lastErrorCode: string | null;
  /** Open workspaces whose remote changes wait for confirmation. */
  pending: string[];
  /** Last time a document written by another device with an older version (no writer) was read. */
  olderWriterSeenAt: number | null;
  /** Icons (as JSON) this device last found or wrote in the provider's icon copy. */
  savedIcons: string | null;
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
  lastErrorCode: null,
  pending: [],
  olderWriterSeenAt: null,
  savedIcons: null,
};

export interface SyncEngineDeps {
  local: StorageArea;
  repo: Repository;
  applier: StateApplier;
  clock: Clock;
  debounceMs?: number;
  /** Extension version recorded as the writer of the documents this device writes. */
  version?: string;
}

/** Synchronizes local workspaces with a provider through three-way merges. */
export class SyncEngine {
  private provider: SyncProvider | null = null;
  private deferOpen = false;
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

  /** When true, remote changes to open workspaces wait for `applyPending`. */
  setDeferOpen(defer: boolean): void {
    this.deferOpen = defer;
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
      if (state.base && sameDoc(local, state.base) && state.pending.length === 0) return;
      await this.sync();
    });
  }

  hasPendingWork(): boolean {
    return this.requests.hasPendingWork();
  }

  flush(): Promise<void> {
    return this.requests.flush();
  }

  /** Records a failure in the sync state (also used for failed remote checks). */
  async recordError(error: unknown): Promise<{ status: 'error'; message: string }> {
    const message = error instanceof Error ? error.message : String(error);
    const code = error instanceof Error ? error.name : 'Error';
    await this.writeState({
      lastError: message,
      lastErrorAt: this.deps.clock.now(),
      lastErrorCode: code,
    });
    return { status: 'error', message };
  }

  /** Applies the waiting remote changes of an open workspace. */
  applyPending(workspaceId: string): Promise<SyncResult> {
    return this.sync({ force: [workspaceId] });
  }

  /**
   * Adds icons that a version before icons removed from the document. An icon this device has seen
   * stays as it is there: the merge keeps it, and the copy could be older.
   */
  private async restoreIcons(
    provider: SyncProvider,
    doc: SyncDoc | null,
    base: SyncDoc | null,
  ): Promise<SyncDoc | null> {
    if (!doc || !provider.readIcons || (doc.writer && base)) return doc;
    const missing = Object.values(doc.workspaces).filter(
      (ws) => ws.icon === undefined && base?.workspaces[ws.id]?.icon === undefined,
    );
    if (missing.length === 0) return doc;
    try {
      const icons = await provider.readIcons();
      const workspaces = { ...doc.workspaces };
      for (const ws of missing) {
        const icon = icons[ws.id];
        if (icon !== undefined) workspaces[ws.id] = { ...ws, icon };
      }
      return { ...doc, workspaces };
    } catch (error) {
      console.warn('[OpenWorkspaces] icon copy could not be read', error);
      return doc;
    }
  }

  /** Updates the copy of the icons after a successful sync. A failure is tried again next time. */
  private async saveIcons(provider: SyncProvider, doc: SyncDoc): Promise<void> {
    if (!provider.readIcons || !provider.writeIcons) return;
    const mine = iconsOf(doc);
    if (Object.keys(mine).length === 0) return;
    const json = JSON.stringify(mine);
    if (json === (await this.readState()).savedIcons) return;
    try {
      const saved = await provider.readIcons();
      // Icons of workspaces whose icon this device does not know stay in the copy.
      const kept = Object.entries(saved).filter(([id]) => doc.workspaces[id]);
      const next = sorted({ ...Object.fromEntries(kept), ...mine });
      if (JSON.stringify(next) !== JSON.stringify(sorted(saved))) await provider.writeIcons(next);
      await this.writeState({ savedIcons: json });
    } catch (error) {
      console.warn('[OpenWorkspaces] icon copy could not be written', error);
    }
  }

  /** One full cycle: read, merge, apply locally, write back (retrying on conflicts). */
  sync(options: { mode?: FirstSyncMode; force?: string[] } = {}): Promise<SyncResult> {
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
          // A document changed by another device (revision differs from ours) without a writer
          // stamp was written by an older version; a stamped one by a current version.
          const foreign = remote.doc !== null && remote.revision !== state.revision;
          let { olderWriterSeenAt } = state;
          if (foreign && !remote.doc?.writer) olderWriterSeenAt = now;
          else if (foreign && now - (olderWriterSeenAt ?? 0) >= OLDER_WRITER_GONE_MS)
            olderWriterSeenAt = null;
          const remoteDoc = await this.restoreIcons(provider, remote.doc, state.base);
          let merged: SyncDoc | null = null;
          let base: SyncDoc | null = null;
          let pending: string[] = [];
          const result = await applier.apply(
            (current, open) => {
              const local = toSyncDoc(current, state.base, now);
              if (mode === 'upload-local' || !remoteDoc) merged = local;
              else if (mode === 'replace-local') merged = pruneDoc(remoteDoc, now);
              else merged = pruneDoc(mergeDocs(state.base, local, remoteDoc), now);
              const next: Record<string, WorkspaceMap[string]> = { ...fromSyncDoc(merged) };
              base = merged;
              pending = [];
              if (!this.deferOpen || mode !== 'merge') return next;
              // Open workspaces keep their tabs; the base records them as seen so the
              // unapplied remote edits are not mistaken for local reversions next time.
              const baseWorkspaces = { ...merged.workspaces };
              for (const id of open) {
                const mine = current[id];
                const theirs = next[id];
                const localEntry = local.workspaces[id];
                const mergedEntry = merged.workspaces[id];
                if (!mine || !theirs || !localEntry || !mergedEntry || options.force?.includes(id))
                  continue;
                if (sameSession(mine, theirs)) continue;
                next[id] = { ...theirs, tabs: mine.tabs, groups: mine.groups };
                baseWorkspaces[id] = {
                  ...mergedEntry,
                  tabs: localEntry.tabs,
                  groups: localEntry.groups,
                  removedTabs: localEntry.removedTabs,
                };
                pending.push(id);
              }
              base = { ...merged, workspaces: baseWorkspaces };
              return next;
            },
            mode === 'replace-local' ? 'replace' : 'sync',
          );
          changedLocal ||= result.changed;
          const doc = merged as unknown as SyncDoc;
          if (remote.doc && sameDoc(doc, remote.doc)) {
            await this.writeState({
              base,
              pending,
              olderWriterSeenAt,
              revision: remote.revision,
              lastSyncAt: now,
              lastError: null,
              lastErrorAt: null,
              lastErrorCode: null,
            });
            await this.saveIcons(provider, doc);
            return { status: 'ok', changedLocal, pushed: false };
          }
          try {
            const writer = { version: this.deps.version ?? 'unknown', at: now };
            const { revision } = await provider.write({ ...doc, writer }, remote.revision);
            await this.writeState({
              base,
              pending,
              olderWriterSeenAt,
              revision,
              lastSyncAt: now,
              lastError: null,
              lastErrorAt: null,
              lastErrorCode: null,
            });
            await this.saveIcons(provider, doc);
            return { status: 'ok', changedLocal, pushed: true };
          } catch (error) {
            if (!(error instanceof SyncConflictError)) throw error;
          }
        }
        throw new Error('The remote document keeps changing; try again later');
      } catch (error) {
        return this.recordError(error);
      }
    });
  }
}

const sorted = (icons: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(icons).sort(([a], [b]) => (a < b ? -1 : 1)));

function iconsOf(doc: SyncDoc): Record<string, string> {
  const icons: Record<string, string> = {};
  for (const ws of Object.values(doc.workspaces)) if (ws.icon !== undefined) icons[ws.id] = ws.icon;
  return sorted(icons);
}
