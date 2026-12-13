import { resolveIcon } from '../domain/icons';
import type { Workspace } from '../domain/types';
import type { BrowserPorts, BrowserWindow, CompanionConnection } from '../ports/browser';
import { COMPANION_PROTOCOL } from '../shared/companion';
import type { Clock } from '../shared/env';
import type { CompanionState, CompanionStatus } from '../shared/messages';
import { Mutex } from '../storage/mutex';
import { SESSION_KEYS } from '../storage/schema';
import type { Repository } from '../storage/repository';
import { Debouncer } from './debouncer';

export interface CompanionTimings {
  /** Groups bursts of browser events into one update. */
  debounceMs: number;
  /** Waits before starting the app again after it ended unexpectedly, one per attempt. */
  retryMs: number[];
  /** The app has to answer within this time. */
  helloMs: number;
  /** After the user quit the app, looks for it at most this often when the browser is used. */
  quitRetryMs: number;
  /** A connection that lasted this long makes earlier failures irrelevant. */
  stableMs: number;
}

const DEFAULT_TIMINGS: CompanionTimings = {
  debounceMs: 50,
  retryMs: [1000, 2000, 4000],
  helloMs: 5000,
  stableMs: 10_000,
  quitRetryMs: 10_000,
};

interface Deps {
  repo: Repository;
  ports: BrowserPorts;
  clock: Clock;
  version: string;
  /** The user asked for the settings page in the app. */
  onOpenSettings?: () => void;
  timings?: Partial<CompanionTimings>;
}

/** Browser message when no app is registered or its file is gone. */
const NOT_FOUND = /not found/i;

/**
 * Tells the companion app which window shows which workspace, so that it can put the name and icon
 * on the Windows taskbar. Does nothing while the setting is off. Never logs titles or names.
 */
export class TaskbarCompanion {
  private readonly timings: CompanionTimings;
  private readonly queue: Debouncer;
  private readonly mutex = new Mutex();
  private connection: CompanionConnection | null = null;
  private state: CompanionState = 'off';
  private version: string | null = null;
  private reason: string | null = null;
  private appError: string | null = null;
  private failures = 0;
  private userQuit = false;
  private connectedAt = 0;
  private endedAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly sentIcons = new Set<string>();

  constructor(private readonly deps: Deps) {
    this.timings = { ...DEFAULT_TIMINGS, ...deps.timings };
    this.queue = new Debouncer(this.timings.debounceMs);
  }

  scheduleUpdate(): void {
    this.queue.schedule('update', () => this.update());
  }

  /** Follows the setting and, when connected, sends the current windows. */
  update(): Promise<void> {
    return this.mutex.run(async () => {
      if (!(await this.isAllowed())) return;
      if (this.state === 'off' || this.state === 'permission') {
        this.failures = 0;
        this.connect('connecting');
      } else if (this.state === 'connected' || this.state === 'app-off') await this.sendWindows();
      else if (
        this.state === 'app-quit' &&
        !this.connection &&
        this.deps.clock.now() - this.endedAt >= this.timings.quitRetryMs
      )
        this.connect('app-quit');
    });
  }

  /** Current state. Looks for a missing app again; `retry` also starts over after failures. */
  check(retry: boolean): Promise<CompanionStatus> {
    return this.mutex.run(async () => {
      if (await this.isAllowed()) {
        if (retry) this.failures = 0;
        // Without `retry` the state shown to the user does not flicker while we look again.
        if (retry && this.state !== 'connected') this.connect('connecting');
        else if ((this.state === 'not-found' || this.state === 'app-quit') && !this.connection)
          this.connect(this.state);
      }
      return { state: this.state, version: this.version, reason: this.reason };
    });
  }

  /** Remembers the order in which the windows were used: it tells equal windows apart. */
  onFocusChanged(windowId: number): Promise<void> {
    if (windowId < 0) return Promise.resolve();
    return this.mutex.run(async () => {
      const { repo, ports } = this.deps;
      if (!(await repo.read()).device.settings.taskbarCompanion) return;
      const order = (await this.windowOrder()).filter((id) => id !== windowId);
      // Closed windows end up last; ids are not used again.
      await ports.session.set({ [SESSION_KEYS.windowOrder]: [windowId, ...order].slice(0, 100) });
    });
  }

  private async windowOrder(): Promise<number[]> {
    const raw = await this.deps.ports.session.get([SESSION_KEYS.windowOrder]);
    return (raw[SESSION_KEYS.windowOrder] as number[] | undefined) ?? [];
  }

  hasPendingWork(): boolean {
    return this.queue.hasPendingWork();
  }

  flush(): Promise<void> {
    return this.queue.flush();
  }

  private async isAllowed(): Promise<boolean> {
    const { repo, ports } = this.deps;
    const { settings } = (await repo.read()).device;
    if (!settings.taskbarCompanion) this.stop('off');
    else if (!(await ports.companion.permitted())) this.stop('permission');
    else return true;
    return false;
  }

  private stop(state: CompanionState): void {
    clearTimeout(this.timer);
    this.connection?.close();
    this.connection = null;
    this.version = null;
    this.state = state;
  }

  private connect(shown: CompanionState): void {
    this.stop(shown);
    this.sentIcons.clear();
    this.userQuit = false;
    let connection: CompanionConnection;
    try {
      connection = this.deps.ports.companion.connect();
    } catch (error) {
      this.onEnded(error instanceof Error ? error.message : String(error));
      return;
    }
    this.connection = connection;
    connection.onMessage((message) => {
      if (this.connection === connection) this.onMessage(message);
    });
    connection.onDisconnect((reason) => {
      if (this.connection === connection) this.onEnded(reason);
    });
    this.timer = setTimeout(() => {
      connection.close();
      this.onEnded('The app did not answer');
    }, this.timings.helloMs);
    connection.send({
      type: 'hello',
      protocol: COMPANION_PROTOCOL,
      extension: this.deps.version,
    });
  }

  private onMessage(message: unknown): void {
    const hello = message as {
      type?: unknown;
      protocols?: unknown;
      version?: unknown;
      code?: unknown;
      mode?: unknown;
    } | null;
    if (hello?.type === 'open-settings') this.deps.onOpenSettings?.();
    // The app ends right after an error; the browser's reason would only say that it has exited.
    if (hello?.type === 'error') this.appError = String(hello.code);
    if (hello?.type === 'mode') this.onMode(hello.mode);
    if (hello?.type !== 'hello' || !Array.isArray(hello.protocols)) return;
    clearTimeout(this.timer);
    this.version = typeof hello.version === 'string' ? hello.version : null;
    const protocols = hello.protocols as unknown[];
    if (protocols.includes(COMPANION_PROTOCOL)) {
      this.state = 'connected';
      this.reason = null;
      this.connectedAt = this.deps.clock.now();
      this.queue.schedule('update', () => this.update(), 0);
    } else {
      const newer = protocols.some((p) => typeof p === 'number' && p > COMPANION_PROTOCOL);
      this.state = newer ? 'update-extension' : 'update-app';
    }
  }

  /** The user turned the app off or on, or is quitting it. */
  private onMode(mode: unknown): void {
    if (mode === 'quit') this.userQuit = true;
    else if (mode === 'off' && this.state === 'connected') this.state = 'app-off';
    else if (mode === 'on' && this.state === 'app-off') {
      this.state = 'connected';
      this.scheduleUpdate();
    }
  }

  private onEnded(reason: string): void {
    const wasStable =
      this.state === 'connected' &&
      this.deps.clock.now() - this.connectedAt >= this.timings.stableMs;
    if (wasStable) this.failures = 0;
    clearTimeout(this.timer);
    this.connection = null;
    this.version = null;
    this.endedAt = this.deps.clock.now();
    if (this.userQuit) {
      this.state = 'app-quit';
      this.reason = null;
      return;
    }
    if (NOT_FOUND.test(reason)) {
      this.state = 'not-found';
      this.reason = null;
      return;
    }
    this.reason = this.appError ?? (reason || null);
    this.appError = null;
    console.warn('[OpenWorkspaces] companion app ended:', this.reason);
    const delay = this.timings.retryMs[this.failures++];
    if (delay === undefined) {
      this.state = 'failed';
      return;
    }
    this.state = 'connecting';
    this.timer = setTimeout(() => this.connect('connecting'), delay);
  }

  private async sendWindows(): Promise<void> {
    const { repo, ports } = this.deps;
    const [windows, state, order] = await Promise.all([
      ports.windows.getAll(true),
      repo.read(),
      this.windowOrder(),
    ]);
    const connection = this.connection;
    if (!connection) return;
    const entries = [];
    // Windows without a workspace are sent too: otherwise equal titles could not be told apart.
    for (const win of windows) {
      const ws = state.workspaces[state.device.bindings[String(win.id)] ?? ''];
      entries.push({
        id: win.id,
        title: activeTitle(win),
        bounds: win.bounds,
        state: win.state,
        focused: win.focused,
        ...(order.includes(win.id) ? { recent: order.indexOf(win.id) } : {}),
        name: ws?.name ?? null,
        iconKey: ws ? await this.sendIcon(connection, ws) : null,
      });
    }
    // The app may have ended while the icons were drawn.
    if (this.connection === connection) connection.send({ type: 'windows', windows: entries });
  }

  /** Sends an icon the app does not have yet. Returns null when it cannot be drawn. */
  private async sendIcon(connection: CompanionConnection, ws: Workspace): Promise<string | null> {
    const icon = resolveIcon(ws);
    const key = JSON.stringify([icon, ws.color]);
    if (this.sentIcons.has(key)) return key;
    try {
      const png = await this.deps.ports.companion.renderIcon(icon, ws.color);
      if (this.connection !== connection) return null;
      connection.send({ type: 'icon', key, png });
      this.sentIcons.add(key);
      return key;
    } catch (error) {
      console.error('[OpenWorkspaces] taskbar icon failed', error);
      return null;
    }
  }
}

function activeTitle(win: BrowserWindow): string {
  return win.tabs?.find((tab) => tab.active)?.title ?? '';
}
