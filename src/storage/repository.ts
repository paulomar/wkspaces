import type { IdGenerator } from '../shared/env';
import type { StorageArea } from '../ports/browser';
import { migrate, migrations as defaultMigrations, type Migration } from './migrations';
import { Mutex } from './mutex';
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  KEYS,
  emptyState,
  type AppState,
  type Meta,
} from './schema';

export type RepositoryStatus = 'ok' | 'future-version';

export class ReadOnlyError extends Error {
  constructor() {
    super('Stored data was written by a newer version of OpenWorkspaces; it is read-only here.');
    this.name = 'ReadOnlyError';
  }
}

export interface MutationResult<R> {
  state: AppState;
  result: R;
}

/**
 * Single owner of persisted application state. Every mutation runs inside one FIFO mutex:
 * read latest -> apply pure function -> write only the keys that changed.
 */
export class Repository {
  private readonly mutex = new Mutex();
  private status: RepositoryStatus | null = null;
  private initPromise: Promise<RepositoryStatus> | null = null;

  constructor(
    private readonly storage: StorageArea,
    private readonly ids: IdGenerator,
    private readonly targetVersion = CURRENT_SCHEMA_VERSION,
    private readonly migrationList: Readonly<Record<number, Migration>> = defaultMigrations,
  ) {}

  /** Initializes or migrates storage once. Safe to call repeatedly. */
  init(): Promise<RepositoryStatus> {
    this.initPromise ??= this.mutex.run(() => this.initialize());
    return this.initPromise;
  }

  get readOnly(): boolean {
    return this.status === 'future-version';
  }

  private async initialize(): Promise<RepositoryStatus> {
    const raw = await this.storage.get([KEYS.meta, KEYS.workspaces, KEYS.device]);
    const meta = raw[KEYS.meta] as Meta | undefined;
    if (!meta) {
      const fresh = emptyState(this.ids.next());
      fresh.meta.schemaVersion = this.targetVersion;
      await this.storage.set({
        [KEYS.meta]: fresh.meta,
        [KEYS.workspaces]: fresh.workspaces,
        [KEYS.device]: fresh.device,
      });
      return (this.status = 'ok');
    }
    if (meta.schemaVersion > this.targetVersion) {
      return (this.status = 'future-version');
    }
    if (meta.schemaVersion < this.targetVersion) {
      const migrated = migrate(raw, meta.schemaVersion, this.targetVersion, this.migrationList);
      const migratedMeta = migrated[KEYS.meta] as Meta;
      await this.storage.set({
        ...migrated,
        [KEYS.meta]: { ...migratedMeta, schemaVersion: this.targetVersion },
      });
    }
    return (this.status = 'ok');
  }

  private async load(): Promise<AppState> {
    const raw = await this.storage.get([KEYS.meta, KEYS.workspaces, KEYS.device]);
    const device = (raw[KEYS.device] as AppState['device'] | undefined) ?? {
      bindings: {},
      settings: { ...DEFAULT_SETTINGS },
    };
    return {
      meta: raw[KEYS.meta] as Meta,
      workspaces: (raw[KEYS.workspaces] as AppState['workspaces'] | undefined) ?? {},
      device: {
        bindings: device.bindings ?? {},
        settings: { ...DEFAULT_SETTINGS, ...device.settings },
      },
    };
  }

  /** Reads the latest state (waits for pending mutations to finish). */
  async read(): Promise<AppState> {
    await this.init();
    return this.mutex.run(() => this.load());
  }

  /**
   * Applies `fn` atomically with respect to other mutations. `fn` must be pure and return the
   * next state (returning the same object references means "no change").
   */
  async mutate<R = void>(fn: (state: AppState) => MutationResult<R> | AppState): Promise<R> {
    await this.init();
    return this.mutex.run(async () => {
      if (this.readOnly) throw new ReadOnlyError();
      const current = await this.load();
      const output = fn(current);
      const { state: next, result } =
        'result' in output && 'state' in output
          ? (output as MutationResult<R>)
          : { state: output as AppState, result: undefined as R };
      const changes: Record<string, unknown> = {};
      if (next.workspaces !== current.workspaces) changes[KEYS.workspaces] = next.workspaces;
      if (next.device !== current.device) changes[KEYS.device] = next.device;
      if (next.meta !== current.meta) changes[KEYS.meta] = next.meta;
      if (Object.keys(changes).length > 0) await this.storage.set(changes);
      return result;
    });
  }
}
