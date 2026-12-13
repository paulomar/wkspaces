import { DomainError } from '../domain/types';
import type { BrowserPorts } from '../ports/browser';
import type { Clock } from '../shared/env';
import { t } from '../shared/i18n';
import type { FirstSyncMode, SyncStatus } from '../shared/messages';
import type { Repository } from '../storage/repository';
import { AUX_KEYS } from '../storage/schema';
import { GoogleAuth, StaticTokenSource } from '../sync/google/auth';
import {
  DRIVE_API,
  DriveClient,
  GoogleDriveProvider,
  type DriveLocation,
} from '../sync/google/drive';
import type { SyncEngine, SyncResult } from './sync-engine';

export const SYNC_ALARM = 'ow.sync';
/** Remote check period (the minimum Chrome allows for alarms). */
export const CHECK_PERIOD_MINUTES = 0.5;
/** Window focus triggers a remote check at most this often. */
export const FOCUS_CHECK_MS = 10_000;
/** A failed silent sign-in is tried again this often: at startup the network may not be ready. */
export const RENEW_RETRY_MS = 10 * 60 * 1000;

export interface SyncConfig {
  provider: 'google-drive' | null;
  /** Client ID entered by the user (overrides none; the build's is used when absent). */
  clientId: string | null;
  /** Loopback Drive endpoint for tests; null = Google. */
  endpoint: string | null;
  account: { email: string; name: string } | null;
  awaitingChoice: boolean;
  location: DriveLocation;
  liveApply: boolean;
}

const DEFAULT_CONFIG: SyncConfig = {
  provider: null,
  clientId: null,
  endpoint: null,
  account: null,
  awaitingChoice: false,
  location: {},
  liveApply: true,
};

/** Only loopback endpoints may replace Google (tests). */
export function isLoopbackEndpoint(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

export interface SyncControllerDeps {
  ports: BrowserPorts;
  repo: Repository;
  engine: SyncEngine;
  clock: Clock;
  /** OAuth client ID baked into the build, if any. */
  buildClientId?: string | null;
}

/** How long the "older version is syncing" warning stays after the last sighting. */
export const OLDER_DEVICE_WARNING_MS = 24 * 60 * 60 * 1000;

/** Connects the sync engine to Google Drive and schedules syncs. */
export class SyncController {
  readonly auth: GoogleAuth;
  private drive: GoogleDriveProvider | null = null;
  private lastFocusCheck = -Infinity;

  constructor(private readonly deps: SyncControllerDeps) {
    this.auth = new GoogleAuth({
      identity: deps.ports.identity,
      session: deps.ports.session,
      clock: deps.clock,
      clientId: async () => (await this.readConfig()).clientId ?? deps.buildClientId ?? null,
      account: async () => (await this.readConfig()).account?.email ?? null,
    });
  }

  async readConfig(): Promise<SyncConfig> {
    const raw = await this.deps.ports.local.get([AUX_KEYS.syncConfig]);
    return {
      ...DEFAULT_CONFIG,
      ...((raw[AUX_KEYS.syncConfig] as Partial<SyncConfig> | undefined) ?? {}),
    };
  }

  private async writeConfig(patch: Partial<SyncConfig>): Promise<SyncConfig> {
    const next = { ...(await this.readConfig()), ...patch };
    await this.deps.ports.local.set({ [AUX_KEYS.syncConfig]: next });
    return next;
  }

  private provider(config: SyncConfig): GoogleDriveProvider {
    const tokens = config.endpoint ? new StaticTokenSource() : this.auth;
    const client = new DriveClient(this.deps.ports.fetch, tokens, config.endpoint ?? DRIVE_API);
    return new GoogleDriveProvider(client, config.location, async (location) => {
      await this.writeConfig({ location });
    });
  }

  private activate(config: SyncConfig): void {
    this.drive = this.provider(config);
    this.deps.engine.setProvider(this.drive);
    this.deps.engine.setDeferOpen(!config.liveApply);
  }

  /** Restores the connection on service-worker start. */
  async start(): Promise<void> {
    const config = await this.readConfig();
    if (config.provider && !config.awaitingChoice) {
      this.activate(config);
      await this.deps.ports.alarms.create(SYNC_ALARM, CHECK_PERIOD_MINUTES);
    }
  }

  async status(): Promise<SyncStatus> {
    const [config, state] = await Promise.all([this.readConfig(), this.deps.engine.readState()]);
    const connected = config.provider !== null && !config.awaitingChoice;
    return {
      clientIdAvailable: Boolean(config.endpoint ?? config.clientId ?? this.deps.buildClientId),
      clientId: config.clientId,
      connected,
      awaitingChoice: config.awaitingChoice,
      account: config.account,
      lastSyncAt: connected ? state.lastSyncAt : null,
      lastError: connected ? state.lastError : null,
      authRequired: connected && state.lastErrorCode === 'AuthRequiredError',
      liveApply: config.liveApply,
      pending: connected ? state.pending : [],
      olderDeviceSeenAt:
        connected &&
        state.olderWriterSeenAt !== null &&
        this.deps.clock.now() - state.olderWriterSeenAt < OLDER_DEVICE_WARNING_MS
          ? state.olderWriterSeenAt
          : null,
    };
  }

  /** Shows on the toolbar button whether syncing waits for the user. */
  async updateNotice(): Promise<void> {
    const { authRequired } = await this.status();
    await this.deps.ports.toolbar.setNotice(authRequired ? t('syncPausedTitle') : null);
  }

  async configure(input: {
    clientId?: string | null;
    endpoint?: string | null;
    liveApply?: boolean;
  }): Promise<SyncStatus> {
    const patch: Partial<SyncConfig> = {};
    if (input.clientId !== undefined) patch.clientId = input.clientId?.trim() || null;
    if (input.endpoint !== undefined) {
      if (input.endpoint !== null && !isLoopbackEndpoint(input.endpoint)) {
        throw new DomainError('invalid-input', 'Only loopback test endpoints are allowed');
      }
      patch.endpoint = input.endpoint;
    }
    if (input.liveApply !== undefined) {
      patch.liveApply = input.liveApply;
      this.deps.engine.setDeferOpen(!input.liveApply);
    }
    await this.writeConfig(patch);
    if (input.liveApply === true) await this.deps.engine.sync(); // apply what was waiting
    return this.status();
  }

  /** Signs in and probes the Drive; asks for a choice when both sides hold workspaces. */
  async connect(): Promise<{ needsChoice: boolean }> {
    const config = await this.readConfig();
    if (!config.endpoint) await this.auth.signIn();
    const drive = this.provider({ ...config, location: {} });
    const account = await drive.client.account();
    await this.deps.engine.reset();
    await this.writeConfig({
      provider: 'google-drive',
      account,
      location: {},
      awaitingChoice: true,
    });
    const [remote, local] = await Promise.all([drive.read(), this.deps.repo.read()]);
    const remoteCount = remote.doc ? Object.keys(remote.doc.workspaces).length : 0;
    if (remoteCount > 0 && Object.keys(local.workspaces).length > 0) return { needsChoice: true };
    await this.completeConnect('merge');
    return { needsChoice: false };
  }

  async completeConnect(mode: FirstSyncMode): Promise<void> {
    const config = await this.writeConfig({ awaitingChoice: false });
    if (!config.provider) throw new DomainError('invalid-input', 'Connect an account first');
    this.activate(config);
    await this.deps.ports.alarms.create(SYNC_ALARM, CHECK_PERIOD_MINUTES);
    await this.throwOnError(await this.deps.engine.sync({ mode }));
  }

  async syncNow(): Promise<void> {
    await this.throwOnError(await this.deps.engine.sync());
  }

  async reauthorize(): Promise<void> {
    await this.auth.signIn();
    await this.syncNow();
  }

  async disconnect(): Promise<void> {
    this.deps.engine.setProvider(null);
    this.drive = null;
    await this.deps.engine.reset();
    await this.auth.clear();
    await this.deps.ports.alarms.clear(SYNC_ALARM);
    const { clientId, endpoint, liveApply } = await this.readConfig();
    await this.deps.ports.local.set({
      [AUX_KEYS.syncConfig]: { ...DEFAULT_CONFIG, clientId, endpoint, liveApply },
    });
  }

  async applyPending(id: string): Promise<void> {
    await this.throwOnError(await this.deps.engine.applyPending(id));
  }

  private async throwOnError(result: SyncResult): Promise<void> {
    if (result.status === 'error') throw new DomainError('sync-failed', result.message);
  }

  /** Cheap check: a full sync only runs when the remote file changed. */
  async checkRemote(): Promise<void> {
    const drive = this.drive;
    if (!drive || !this.deps.engine.connected) return;
    const state = await this.deps.engine.readState();
    if (
      state.lastErrorCode === 'AuthRequiredError' &&
      this.deps.clock.now() - (state.lastErrorAt ?? 0) < RENEW_RETRY_MS
    )
      return;
    try {
      const revision = await drive.revision();
      if (state.lastError !== null || revision !== state.revision) await this.deps.engine.sync();
    } catch (error) {
      await this.deps.engine.recordError(error);
    }
  }

  onAlarm(name: string): Promise<void> {
    return name === SYNC_ALARM ? this.checkRemote() : Promise.resolve();
  }

  onFocusChanged(windowId: number): Promise<void> {
    const now = this.deps.clock.now();
    if (windowId < 0 || now - this.lastFocusCheck < FOCUS_CHECK_MS) return Promise.resolve();
    this.lastFocusCheck = now;
    return this.checkRemote();
  }
}
